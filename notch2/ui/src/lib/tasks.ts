// Lista de hoje: tarefas (partes puras: limites, dia local, virada do dia, poda, comando da busca e validação da lista). Plano: docs/planos/lista-hoje.md §2 a §4
// O texto de uma tarefa nunca vai para log, localStorage, Avisos nem celular: aqui não há nada disso. O store fica em tasks-store.ts
import { isNoteId, newNoteId } from './notes'
import { argsAfter, type Reminder } from './reminders'

/** Tarefas à vista (não feitas mais as feitas hoje) e hábitos no máximo, e letras por texto (o host usa os mesmos números: host/tasks.ps1) */
export const TASKS_SHOWN_MAX = 50
export const TASKS_FILE_MAX = 100
export const HABITS_MAX = 20
export const TASK_TEXT_MAX = 120
/** O campo de digitar aceita o texto mais a hora na frente ("14:30 "): o texto guardado continua com no máximo 120 letras */
export const TASK_INPUT_MAX = TASK_TEXT_MAX + 6

/** Uma tarefa como o host entrega */
export interface TaskItem {
  id: string
  /** 1 a 120, aparado, uma linha */
  text: string
  /** 'AAAA-MM-DD' local: o dia em que entrou na lista */
  day: string
  /** 'HH:MM' ou '' */
  time: string
  /** ms do próximo aviso; 0 = nenhum */
  alertAt: number
  /** 'AAAA-MM-DD' em que foi feita, ou '' = não feita */
  doneDay: string
}

/** Um hábito como o host entrega. A tela só o usa na parte 3; a parte 1 só o preserva */
export interface HabitItem {
  id: string
  text: string
  /** máscara 1 a 127; bit 0 = domingo (getDay) */
  days: number
  /** último dia marcado, ou '' */
  last: string
  /** sequência até `last` */
  streak: number
  /** só para desmarcar hoje */
  prevLast: string
  prevStreak: number
}

/** Por que o host recusou */
export type TasksFailure = 'invalid' | 'io'

/** Id novo: 16 hexadecimais minúsculos, o mesmo formato das notas */
export const newTaskId = newNoteId
export const isTaskId = isNoteId

const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

const isDay = (value: unknown): value is string => typeof value === 'string' && DAY.test(value)

const pad = (n: number): string => String(n).padStart(2, '0')

/** O dia local de um instante, como texto 'AAAA-MM-DD' (não é hora: o dia fica gravado como texto, para o fuso não mexer nele) */
export function dayKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const partsUtc = (day: string): number => {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** Quantos dias de `a` até `b` (b depois de a = positivo). Conta pelas partes do texto, sem hora de verão no meio */
export function dayDiff(a: string, b: string): number {
  return Math.round((partsUtc(b) - partsUtc(a)) / 86_400_000)
}

/** O dia `days` dias depois (ou antes, se negativo) de `day` */
export function dayShift(day: string, days: number): string {
  const d = new Date(partsUtc(day) + days * 86_400_000)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** Junta espaços e tira quebras e tabs: a tarefa é uma linha só */
export const cleanTaskText = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** O texto limpo vale como tarefa (não vazio e até 120 letras)? */
export const isTaskTextOk = (clean: string): boolean => clean.length > 0 && clean.length <= TASK_TEXT_MAX

/**
 * O que aparece hoje: toda tarefa não feita (de qualquer dia) e a feita com `doneDay >= hoje`. A ordem é a da lista.
 * Relógio que voltou: `doneDay` maior que hoje conta como hoje, e nada some
 */
export const visibleTasks = (tasks: readonly TaskItem[], today: string): TaskItem[] => tasks.filter((t) => t.doneDay === '' || t.doneDay >= today)

/** O contador "2 de 7": feitas e total entre as que aparecem */
export function dayCount(tasks: readonly TaskItem[], today: string): { done: number; total: number } {
  const shown = visibleTasks(tasks, today)
  return { done: shown.filter((t) => t.doneDay !== '').length, total: shown.length }
}

/** "de ontem" ou "de 26/12" para a tarefa que veio de outro dia; '' para a de hoje (ou de dia que ainda vai chegar) */
export function carriedLabel(day: string, today: string): string {
  const diff = dayDiff(day, today)
  if (diff <= 0) return ''
  if (diff === 1) return 'de ontem'
  return `de ${day.slice(8, 10)}/${day.slice(5, 7)}`
}

const clockOf = (ms: number): string => {
  const d = new Date(ms)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * A próxima tarefa a fazer: com `now`, a que tem hora ainda à frente hoje (a mais cedo); sem ela, a primeira que aparece e não está feita; nada, null.
 * Tarefa que veio de outro dia não conta como "com hora": o horário velho não vale
 */
export function nextTask(tasks: readonly TaskItem[], today: string, now?: number): TaskItem | null {
  const pending = visibleTasks(tasks, today).filter((t) => t.doneDay === '')
  if (now !== undefined) {
    const clock = clockOf(now)
    let best: TaskItem | null = null
    for (const t of pending) if (t.time > clock && dayDiff(t.day, today) <= 0 && (!best || t.time < best.time)) best = t
    if (best) return best
  }
  return pending[0] ?? null
}

/** O texto da tarefa como aparece na edição: "14:30 ligar" (sem hora, só o texto) */
export const taskInputText = (t: Pick<TaskItem, 'text' | 'time'>): string => (t.time ? `${t.time} ${t.text}` : t.text)

/** O que o cartão "Hoje" mostra como a próxima tarefa ("14:30 ligar" ou só o texto); null = nada a fazer. A hora de uma tarefa de outro dia não aparece */
export function nextTaskLabel(tasks: readonly TaskItem[], today: string, now: number): string | null {
  const t = nextTask(tasks, today, now)
  if (!t) return null
  return t.time && dayDiff(t.day, today) <= 0 ? taskInputText(t) : t.text
}

/** O que cabe na lista à vista? Lista cheia recusa nova tarefa */
export const isListFull = (tasks: readonly TaskItem[], today: string): boolean => visibleTasks(tasks, today).length >= TASKS_SHOWN_MAX

/**
 * A poda que a interface faz a cada gravação: saem as feitas com `doneDay` anterior a ontem (a de ontem fica um dia a mais) e,
 * se ainda passar de 100, as feitas mais antigas. Tarefa não feita nunca sai
 */
export function pruneTasks(tasks: readonly TaskItem[], today: string): TaskItem[] {
  const yesterday = dayShift(today, -1)
  let kept = tasks.filter((t) => t.doneDay === '' || t.doneDay >= yesterday)
  if (kept.length > TASKS_FILE_MAX) {
    const done = kept.filter((t) => t.doneDay !== '').sort((a, b) => (a.doneDay < b.doneDay ? -1 : a.doneDay > b.doneDay ? 1 : 0))
    const drop = new Set(done.slice(0, kept.length - TASKS_FILE_MAX).map((t) => t.id))
    kept = kept.filter((t) => !drop.has(t.id))
  }
  return kept
}

// ---------- horário ----------
// No começo do texto: "14:30 ligar", "9:00 ligar", "14h30 ligar", "14h ligar". "2h estudar" e "9h30" (uma casa com "h") continuam texto
const RE_CLOCK = /^(\d{1,2}):(\d{2})(?=\s|$)/
const RE_CLOCK_H = /^(\d{2})h(?:(\d{2}))?(?=\s|$)/i

export type TaskIssue = 'empty' | 'text' | 'long'
export type ParsedTask = { ok: true; text: string; time: string } | { ok: false; issue: TaskIssue }

/**
 * Entende o que foi digitado numa tarefa: o texto (aparado, uma linha, até 120 letras) e a hora do começo, se houver ('HH:MM' ou '').
 * Só a hora, sem o que fazer: issue 'text'. Hora que não existe ("25:00") não é hora: fica no texto
 */
export function parseTask(input: string): ParsedTask {
  const clean = cleanTaskText(input)
  if (!clean) return { ok: false, issue: 'empty' }
  let time = ''
  let text = clean
  const match = RE_CLOCK.exec(clean) ?? RE_CLOCK_H.exec(clean)
  if (match) {
    const hour = Number(match[1])
    const minute = match[2] === undefined ? 0 : Number(match[2])
    if (hour <= 23 && minute <= 59) {
      time = `${pad(hour)}:${pad(minute)}`
      text = clean.slice(match[0].length).trim()
    }
  }
  if (!text) return { ok: false, issue: 'text' }
  if (text.length > TASK_TEXT_MAX) return { ok: false, issue: 'long' }
  return { ok: true, text, time }
}

/** O instante (ms) de hoje na hora marcada, se ainda for futuro; senão 0 (hora que já passou guarda a hora, sem aviso, e não pula para amanhã) */
export function alertAtFor(time: string, now: number): number {
  if (!TIME.test(time)) return 0
  const d = new Date(now)
  d.setHours(Number(time.slice(0, 2)), Number(time.slice(3, 5)), 0, 0)
  return d.getTime() > now ? d.getTime() : 0
}

/** A tarefa ainda vai avisar: não feita, com aviso marcado e do dia de hoje (a que veio de outro dia não avisa) */
export const willAlert = (t: TaskItem, today: string): boolean => t.doneDay === '' && t.alertAt > 0 && dayDiff(t.day, today) <= 0

/** O prefixo do id da tarefa quando ela entra na lista de avisos (junto dos lembretes, só dentro do useReminders) */
export const TASK_REMINDER_PREFIX = 'task:'
export const taskReminderId = (id: string): string => TASK_REMINDER_PREFIX + id
export const isTaskReminderId = (id: string): boolean => id.startsWith(TASK_REMINDER_PREFIX)
export const taskIdOfReminder = (id: string): string => id.slice(TASK_REMINDER_PREFIX.length)

/**
 * As tarefas que avisam hoje, no formato dos lembretes (do mais cedo ao mais tarde). Só entra a que ainda vai avisar e cujo aviso cai no dia de hoje:
 * a soneca que passa da meia-noite não avisa no dia seguinte (a tarefa vira "de ontem"). `taskTime` é a hora marcada, que o aviso mostra mesmo depois da soneca
 */
export function taskReminders(tasks: readonly TaskItem[], now: number): Reminder[] {
  const today = dayKey(now)
  return tasks
    .filter((t) => willAlert(t, today) && dayKey(t.alertAt) === today)
    .map((t): Reminder => ({ id: taskReminderId(t.id), text: t.text, at: t.alertAt, createdAt: t.alertAt, snoozed: false, task: true, taskTime: t.time }))
    .sort((a, b) => a.at - b.at)
}

const finite = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

function parseTaskEntry(entry: unknown): TaskItem | null {
  const t = entry as Partial<TaskItem> | null
  if (typeof t !== 'object' || t === null || !isTaskId(t.id) || typeof t.text !== 'string' || !isTaskTextOk(t.text) || !isDay(t.day)) return null
  const time = typeof t.time === 'string' && TIME.test(t.time) ? t.time : ''
  const doneDay = isDay(t.doneDay) ? t.doneDay : ''
  return { id: t.id, text: t.text, day: t.day, time, alertAt: Math.max(0, Math.trunc(finite(t.alertAt))), doneDay }
}

function parseHabit(entry: unknown): HabitItem | null {
  const h = entry as Partial<HabitItem> | null
  if (typeof h !== 'object' || h === null || !isTaskId(h.id) || typeof h.text !== 'string' || !isTaskTextOk(h.text)) return null
  const days = Math.trunc(finite(h.days))
  if (days < 1 || days > 127) return null
  const count = (value: unknown) => Math.max(0, Math.trunc(finite(value)))
  return { id: h.id, text: h.text, days, last: isDay(h.last) ? h.last : '', streak: count(h.streak), prevLast: isDay(h.prevLast) ? h.prevLast : '', prevStreak: count(h.prevStreak) }
}

/** Valida a lista que veio do host: item torto sai e id repetido (entre tarefas e hábitos) fica o primeiro. A ordem é a do host */
export function parseTasksMessage(rawTasks: unknown, rawHabits: unknown): { tasks: TaskItem[]; habits: HabitItem[] } {
  const seen = new Set<string>()
  const tasks: TaskItem[] = []
  const habits: HabitItem[] = []
  if (Array.isArray(rawTasks)) {
    for (const entry of rawTasks as unknown[]) {
      const item = parseTaskEntry(entry)
      if (!item || seen.has(item.id)) continue
      seen.add(item.id)
      tasks.push(item)
    }
  }
  if (Array.isArray(rawHabits)) {
    for (const entry of rawHabits as unknown[]) {
      const item = parseHabit(entry)
      if (!item || seen.has(item.id)) continue
      seen.add(item.id)
      habits.push(item)
    }
  }
  return { tasks, habits }
}

/**
 * Reconhece o começo "tarefa" ou "hoje" do que foi digitado depois do ">" e devolve o texto que vem depois; outro começo, ou nada depois, null.
 * Assim `>tarefa` sozinho ainda lista os comandos (inclusive "Gerenciador de tarefas"); "tarefas" e "hojeou" não casam
 */
export function taskArgs(commandText: string): string | null {
  const rest = argsAfter(commandText, /^\s*(tarefa|hoje)(?=\s|$)/)
  return rest ? rest : null
}

/**
 * O que a linha da busca mostra para o texto digitado depois de "tarefa": o texto limpo (com a hora na frente, se houver; é ele que vai ao store),
 * o texto sem a hora (`body`), a hora, se ela já passou (guarda a hora, sem aviso), se passou das 120 letras e se só tem a hora (falta o que fazer)
 */
export function taskRowText(args: string, now: number = Date.now()): { text: string; body: string; time: string; passed: boolean; tooLong: boolean; needsText: boolean } {
  const text = cleanTaskText(args)
  const parsed = parseTask(text)
  if (parsed.ok) return { text, body: parsed.text, time: parsed.time, passed: parsed.time !== '' && alertAtFor(parsed.time, now) === 0, tooLong: false, needsText: false }
  return { text, body: text, time: '', passed: false, tooLong: parsed.issue === 'long', needsText: parsed.issue === 'text' }
}

/** Texto do motivo, na linha da busca */
export function taskFailureText(reason: TasksFailure | 'long' | 'full' | 'noText' | ''): string {
  if (reason === 'noText') return 'Falta o que fazer'
  if (reason === 'full') return `Já são ${TASKS_SHOWN_MAX}: conclua ou apague alguma`
  if (reason === 'long') return `Passou de ${TASK_TEXT_MAX} letras`
  return 'Não deu para guardar. Tente de novo'
}

/** O que o topo da tela Hoje diz do estado da gravação; '' = nada */
export type TasksStatus = 'idle' | 'retrying' | 'failed'

export function tasksStatusText(status: TasksStatus): string {
  if (status === 'retrying') return 'Não salvou. Tentando de novo…'
  if (status === 'failed') return 'Não deu para salvar'
  return ''
}
