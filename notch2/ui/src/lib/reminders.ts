// Lembretes com Soneca: o que o launcher entende ("> lembrar 15m revisar o PR"), a lista guardada e as contas de vencimento e soneca.
// Funções puras (sem React, sem localStorage): rodam também no node --test (tools/testes/lembretes.test.mjs). A lista fica em lib/reminders-store.ts

export interface Reminder {
  id: string
  /** o que lembrar (texto do Gustavo, no máximo TEXT_MAX letras) */
  text: string
  /** quando dispara (ms) */
  at: number
  /** quando foi criado (ms) */
  createdAt: number
  /** já foi adiado ao menos uma vez (soneca) */
  snoozed: boolean
  /** é um timer ("> timer 10m macarrão"): mostra a contagem na pílula. `minutes` = a duração (a da soneca, se foi adiado) */
  timer?: { minutes: number }
  /** vem da lista de hoje (tarefa com horário): o texto é o da tarefa e quem responde é a lista, não o reminders-store */
  task?: true
  /** só da tarefa: a hora marcada ('HH:MM'), que o aviso mostra mesmo depois da soneca */
  taskTime?: string
}

/** Quem mais dá avisos ao cartão (a lista de hoje): o useReminders junta a lista dele com a dos lembretes e manda cada ação para a dona do id */
export interface ReminderSource {
  /** a mesma referência enquanto nada muda */
  get: () => readonly Reminder[]
  subscribe: (listener: () => void) => () => void
  owns: (id: string) => boolean
  snooze: (id: string, minutes: number) => void
  done: (id: string) => void
  /** sem resposta no cartão: o aviso sai da fila (o sino leva só o aviso, nunca o texto) */
  expire: (id: string) => void
}

/** As duas listas numa só, do mais cedo ao mais tarde (a dos lembretes volta como veio quando a outra está vazia) */
export function mergeReminders(a: readonly Reminder[], b: readonly Reminder[]): readonly Reminder[] {
  if (b.length === 0) return a
  return [...a, ...b].sort((x, y) => x.at - y.at)
}

export const REMINDERS_MAX = 30
/** Até onde um lembrete pode ficar à frente */
export const REMINDER_DAYS_MAX = 7
export const TEXT_MAX = 120
/** Sonecas do cartão, em minutos */
export const SNOOZE_MINUTES = [5, 15] as const
/** Quanto tempo o cartão fica na tela sem resposta; depois vai para o sino */
export const REMINDER_SHOW_MS = 60_000
export const REMINDER_STORAGE_KEY = 'notch.reminders.v1'

const MIN_MS = 60_000
const DAY_MS = 86_400_000

/** O exemplo que a linha do launcher mostra quando falta algo */
export const REMINDER_EXAMPLE = 'lembrar 15m revisar o PR'
export const TIMER_EXAMPLE = 'timer 10m macarrão'

export type ReminderIssue = 'empty' | 'when' | 'text' | 'far' | 'short'

export type ParsedReminder = { ok: true; at: number; text: string; timer?: { minutes: number } } | { ok: false; issue: ReminderIssue; hint: string }

const HINTS: Record<ReminderIssue, string> = {
  empty: `Diga quando e o quê. Ex.: ${REMINDER_EXAMPLE}`,
  when: `Não entendi quando. Use 15m, 1h, 1h30, 14:30 ou amanhã 9:00. Ex.: ${REMINDER_EXAMPLE}`,
  text: 'Falta o que lembrar. Ex.: lembrar 15m revisar o PR',
  far: `Só até ${REMINDER_DAYS_MAX} dias à frente`,
  short: 'O mínimo é 1 minuto',
}

const TIMER_HINTS: Partial<Record<ReminderIssue, string>> = {
  empty: `Diga por quanto tempo. Ex.: ${TIMER_EXAMPLE}`,
  when: `Não entendi o tempo. Use 10m, 1h ou 1h30. Ex.: ${TIMER_EXAMPLE}`,
}

const fail = (issue: ReminderIssue, timer = false): ParsedReminder => ({ ok: false, issue, hint: (timer && TIMER_HINTS[issue]) || HINTS[issue] })

// Quando: minutos "15m", "15 min", "90 minutos"
const RE_MINUTES = /^(\d{1,4})\s*(?:m|min|mins|minuto|minutos)(?=\s|$)/
// Quando: horas "1h", "2 horas", "1h30", "1h30m", "1h 30 min" (o "30" solto depois do espaço é texto, não minutos)
const RE_HOURS = /^(\d{1,3})\s*(?:h|hr|hrs|hora|horas)(?:(\d{1,2})(?:m|min)?|\s+(\d{1,2})\s*(?:m|min|minutos?))?(?=\s|$)/
// Quando: relógio "14:30", "9:00", "14h30", "14h" (sem "amanhã", "h" com 1 dígito é duração)
const RE_CLOCK = /^(\d{1,2}):(\d{2})(?=\s|$)/
const RE_CLOCK_H = /^(\d{1,2})h(?:(\d{2}))?(?=\s|$)/
const RE_TOMORROW = /^amanh[aã](?=\s|$)\s*/i

/** Minúsculas e sem acento (só para reconhecer o "quando"; o texto do lembrete guarda o que foi digitado) */
const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Uma duração no começo do texto (já sem acento e em minúsculas): os minutos e quantas letras ela ocupa; null = não começa com duração */
function durationAt(body: string): { minutes: number; used: number } | null {
  const hours = RE_HOURS.exec(body)
  if (hours) return { minutes: Number(hours[1]) * 60 + Number(hours[2] ?? hours[3] ?? 0), used: hours[0].length }
  const minutes = RE_MINUTES.exec(body)
  return minutes ? { minutes: Number(minutes[1]), used: minutes[0].length } : null
}

/** Hoje às hh:mm; se já passou, amanhã. `tomorrow` força o dia seguinte */
function clockAt(now: number, hour: number, minute: number, tomorrow: boolean): number | null {
  if (hour > 23 || minute > 59) return null
  const date = new Date(now)
  date.setHours(hour, minute, 0, 0)
  if (tomorrow) date.setDate(date.getDate() + 1)
  else if (date.getTime() <= now) date.setDate(date.getDate() + 1)
  return date.getTime()
}

/**
 * Entende "15m revisar o PR", "1h30 ligar para o João", "14:30 reunião", "14h30 reunião" e "amanhã 9:00 dentista" (sem o "lembrar").
 * Duração: 1 a 9 + "h" (1h, 2h30). Relógio: "hh:mm", ou "hhh" com 2 dígitos ("14h", "09h30"). Duas casas com "h" e hora acima de 23 sem minutos é duração ("48h").
 * `now` em ms. O texto vira no máximo TEXT_MAX letras, com os espaços juntos
 */
export function parseReminder(input: string, now: number): ParsedReminder {
  const rest = input.trim().replace(/\s+/g, ' ')
  if (!rest) return fail('empty')
  const tomorrowMatch = RE_TOMORROW.exec(rest)
  const tomorrow = tomorrowMatch !== null
  const start = tomorrowMatch ? tomorrowMatch[0].length : 0
  const body = plain(rest.slice(start)) // minúsculas e sem acento mantêm o tamanho: o corte vale no original
  let at: number | null = null
  let used = 0
  let match: RegExpExecArray | null
  if ((match = RE_CLOCK.exec(body))) {
    at = clockAt(now, Number(match[1]), Number(match[2]), tomorrow)
    used = match[0].length
  } else if ((match = RE_CLOCK_H.exec(body)) && (tomorrow || match[1].length === 2) && (tomorrow || match[2] !== undefined || Number(match[1]) <= 23)) {
    at = clockAt(now, Number(match[1]), match[2] === undefined ? 0 : Number(match[2]), tomorrow)
    used = match[0].length
  } else if (!tomorrow) {
    const duration = durationAt(body)
    if (duration) {
      at = now + duration.minutes * MIN_MS
      used = duration.used
    }
  }
  if (at === null) return fail('when')
  const text = rest.slice(start + used).trim().slice(0, TEXT_MAX).trim()
  if (at - now < MIN_MS) return fail('short')
  if (at - now > REMINDER_DAYS_MAX * DAY_MS) return fail('far')
  if (!text) return fail('text')
  return { ok: true, at, text }
}

/** "10 min", "2 h", "1 h 30 min" */
const durationLabel = (minutes: number): string => [minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '', minutes % 60 || minutes < 60 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ')
/** O texto de um timer sem texto: "Timer de 10 min" */
export const timerLabel = (minutes: number): string => `Timer de ${durationLabel(minutes)}`

/** Entende "10m macarrão", "1h30" e "10 min" (sem o "timer"): só duração, nunca hora do relógio. Sem texto vale "Timer de 10 min" */
export function parseTimer(input: string, now: number): ParsedReminder {
  const rest = input.trim().replace(/\s+/g, ' ')
  if (!rest) return fail('empty', true)
  const duration = durationAt(plain(rest))
  if (!duration) return fail('when', true)
  const { minutes, used } = duration
  if (minutes < 1) return fail('short', true)
  if (minutes * MIN_MS > REMINDER_DAYS_MAX * DAY_MS) return fail('far', true)
  return { ok: true, at: now + minutes * MIN_MS, text: rest.slice(used).trim().slice(0, TEXT_MAX).trim() || timerLabel(minutes), timer: { minutes } }
}

// O resto do que foi digitado depois do ">" quando começa com uma das palavras; outro começo, null
export function argsAfter(commandText: string, words: RegExp): string | null {
  const match = words.exec(plain(commandText))
  if (!match) return null
  return commandText.slice(commandText.search(/\S/) + match[1].length).trim()
}

/** Reconhece o começo "lembrar", "lembrete" ou "lembra" do que foi digitado depois do ">" e devolve o resto; outro começo, null */
export const reminderArgs = (commandText: string): string | null => argsAfter(commandText, /^\s*(lembrar|lembrete|lembra)(?=\s|$)/)

/** O mesmo para o começo "timer" */
export const timerArgs = (commandText: string): string | null => argsAfter(commandText, /^\s*(timer)(?=\s|$)/)

const hm = (at: number) => new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const WEEKDAY = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const startOfDay = (ms: number) => {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d
}

/** O dia (null = hoje) e a hora: "amanhã" + "09:00", "qui 25/12" + "09:00" */
function whenParts(at: number, now: number): { day: string | null; time: string } {
  const days = Math.round((startOfDay(at).getTime() - startOfDay(now).getTime()) / DAY_MS)
  if (days <= 0) return { day: null, time: hm(at) }
  if (days === 1) return { day: 'amanhã', time: hm(at) }
  const d = new Date(at)
  return { day: `${WEEKDAY[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, time: hm(at) }
}

/** "15:40", "amanhã 09:00" ou "qui 25/12 09:00" */
export function whenLabel(at: number, now: number): string {
  const { day, time } = whenParts(at, now)
  return day ? `${day} ${time}` : time
}

/** A linha do launcher: "Lembrar às 15:40: revisar o PR" ou "Timer de 10 min até 15:40: macarrão" */
export function previewLabel(parsed: { at: number; text: string; timer?: { minutes: number } }, now: number): string {
  if (parsed.timer) {
    const name = timerLabel(parsed.timer.minutes)
    return `${name} até ${whenLabel(parsed.at, now)}${parsed.text === name ? '' : `: ${parsed.text}`}`
  }
  const { day, time } = whenParts(parsed.at, now)
  return `Lembrar ${day ? day + ' ' : ''}às ${time}: ${parsed.text}`
}

const isReminder = (value: unknown): value is Reminder => {
  const r = value as Partial<Reminder> | null
  return (
    typeof r === 'object' &&
    r !== null &&
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    typeof r.text === 'string' &&
    r.text.trim().length > 0 &&
    typeof r.at === 'number' &&
    Number.isFinite(r.at) &&
    typeof r.createdAt === 'number' &&
    Number.isFinite(r.createdAt)
  )
}

/** O campo `timer` guardado; o que não é duração válida sai e o item vira lembrete comum */
function timerOf(value: unknown): { timer?: { minutes: number } } {
  const minutes = (value as { minutes?: unknown } | null | undefined)?.minutes
  return typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 1 && minutes <= REMINDER_DAYS_MAX * 1440 ? { timer: { minutes } } : {}
}

/** Lê a lista guardada. JSON estragado ou item torto não derruba nada: o que não serve sai. Do mais cedo ao mais tarde, no máximo REMINDERS_MAX */
export function loadReminders(raw: string | null, now: number): Reminder[] {
  let data: unknown
  try {
    data = JSON.parse(raw ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  const seen = new Set<string>()
  const list: Reminder[] = []
  for (const item of data) {
    if (!isReminder(item) || seen.has(item.id)) continue
    if (item.at - now > (REMINDER_DAYS_MAX + 1) * DAY_MS) continue // data absurda: descarta
    seen.add(item.id)
    list.push({ id: item.id, text: item.text.trim().slice(0, TEXT_MAX), at: item.at, createdAt: item.createdAt, snoozed: item.snoozed === true, ...timerOf(item.timer) })
  }
  return list.sort((a, b) => a.at - b.at).slice(0, REMINDERS_MAX)
}

/** Põe um lembrete na lista (do mais cedo ao mais tarde). Lista cheia: 'full', e nada muda */
export function addToList(list: readonly Reminder[], reminder: Reminder): { ok: true; list: Reminder[] } | { ok: false; issue: 'full' } {
  if (list.length >= REMINDERS_MAX) return { ok: false, issue: 'full' }
  return { ok: true, list: [...list, reminder].sort((a, b) => a.at - b.at) }
}

export const removeFromList = (list: readonly Reminder[], id: string): Reminder[] => list.filter((r) => r.id !== id)

/** Soneca: dispara de novo daqui a `minutes` a partir de agora (não do horário original) */
export function snoozeInList(list: readonly Reminder[], id: string, minutes: number, now: number): Reminder[] {
  return list.map((r) => (r.id === id ? { ...r, at: now + minutes * MIN_MS, snoozed: true, ...(r.timer ? { timer: { minutes } } : {}) } : r)).sort((a, b) => a.at - b.at)
}

/** Os que já venceram, do mais antigo ao mais novo (inclui os que venceram durante o sono do computador) */
export const dueReminders = (list: readonly Reminder[], now: number): Reminder[] => list.filter((r) => r.at <= now).sort((a, b) => a.at - b.at)

/** O próximo horário ainda no futuro (null = nenhum), para o único timer */
export function nextReminderAt(list: readonly Reminder[], now: number): number | null {
  let next: number | null = null
  for (const r of list) if (r.at > now && (next === null || r.at < next)) next = r.at
  return next
}

/** O timer que acaba primeiro entre os que ainda contam (a lista vem do mais cedo ao mais tarde) */
export const nearestTimer = (list: readonly Reminder[], now: number): Reminder | null => list.find((r) => r.timer && r.at > now) ?? null

/** O que o cartão mostra: em chamada a tela pode estar compartilhada, então só a palavra "Lembrete" (ou "Timer", ou "Tarefa"), nunca o texto */
export const cardText = (reminder: Pick<Reminder, 'text' | 'timer' | 'task'>, discreet: boolean): string => (discreet ? (reminder.task ? 'Tarefa' : reminder.timer ? 'Timer' : 'Lembrete') : reminder.text)
