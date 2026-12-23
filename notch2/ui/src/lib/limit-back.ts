import type { ClaudeLimit } from './claude'

// "O limite do Claude voltou": quando o limite de uso acaba, guarda a hora da volta e avisa uma vez depois dela.
// Funções puras (só import type): rodam também no node --test (tools/testes/limite-voltou.test.mjs).
// O aviso sai pelo relógio, não pelo sumiço do claude-limite.json (o hook apaga o arquivo em qualquer PostToolUse, mesmo com o limite valendo)

export interface PendingLimit {
  /** quando o limite foi visto (ms; o `since` do claude-limite.json) */
  since: number
  /** quando o limite volta (ms) */
  until: number
  /** limite de um modelo só ("Opus limit"): os outros modelos continuam funcionando */
  modelOnly?: boolean
  /** já tratado (avisou, ou cancelou calado): fica guardado para o mesmo limite não registrar de novo */
  done?: true
}

export interface LimitWindow {
  percent: number
  resetsAt: number | null
}

const MIN = 60_000
export const BACK_DELAY_MS = 1 * MIN // depois do horário de volta
export const BACK_FULL_WAIT_MS = 10 * MIN // o uso lido depois da volta ainda marca cheio: espera até aqui
export const WORKED_AFTER_MS = 2 * MIN // sessão que terminou bem mais de 2 min depois do limite: ele voltou antes
export const BACK_DISCARD_MS = 12 * 60 * MIN // passou mais que isso do horário (notch ficou desligado): descarta
export const BACK_SHOW_MS = 60_000 // tempo do cartão na tela
const FULL_PERCENT = 99 // janela de uso que conta como acabada

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

// "12:00am", "5pm", "17:30" (sem am/pm só vale com minutos); null se não achar hora
function parseClock(text: string): { h: number; min: number } | null {
  const m = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?![a-z\d])/i)
  if (!m) return null
  const ampm = (m[3] ?? '').toLowerCase()
  if (!ampm && m[2] === undefined) return null
  let h = Number(m[1])
  const min = Number(m[2] ?? 0)
  if (min > 59) return null
  if (ampm) {
    if (h < 1 || h > 12) return null
    if (ampm === 'pm' && h < 12) h += 12
    if (ampm === 'am' && h === 12) h = 0
  } else if (h > 23) return null
  return { h, min }
}

/**
 * Horário de volta escrito em inglês pelo aviso do Claude, que o hook não converte: "Mon 12:00am" (próximo dia da semana)
 * e "Aug 8, 5pm" (data). Sem hora no texto, ou formato desconhecido: null. Hora local.
 */
export function parseUntilText(text: string, now: number): number | null {
  const t = String(text ?? '').trim()
  if (!t) return null
  const base = new Date(now)
  const month = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i)
  if (month) {
    const clock = parseClock(t.replace(month[0], ' '))
    const day = Number(month[2])
    if (!clock || day < 1 || day > 31) return null
    const index = MONTHS.indexOf(month[1].toLowerCase())
    let d = new Date(base.getFullYear(), index, day, clock.h, clock.min, 0, 0)
    if (d.getTime() <= now) d = new Date(base.getFullYear() + 1, index, day, clock.h, clock.min, 0, 0)
    return d.getMonth() === index ? d.getTime() : null
  }
  const weekday = t.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i)
  if (weekday) {
    const clock = parseClock(t.replace(weekday[0], ' '))
    if (!clock) return null
    const ahead = (WEEKDAYS.indexOf(weekday[1].toLowerCase()) - base.getDay() + 7) % 7
    let d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + ahead, clock.h, clock.min, 0, 0)
    if (d.getTime() <= now) d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + ahead + 7, clock.h, clock.min, 0, 0)
    return d.getTime()
  }
  return null
}

/** O limite é de um modelo só? ("Opus limit", "Sonnet weekly limit") */
export function isModelLimit(limit: Pick<ClaudeLimit, 'detail' | 'untilText'>): boolean {
  return /\b(opus|sonnet|haiku|fable)\b/i.test(`${limit.detail} ${limit.untilText}`)
}

/**
 * Quando o limite volta (ms), ou null se não dá para saber (então não avisa: melhor calar que errar).
 * Ordem: o horário do aviso (`until`), o texto da semana ("Mon 12:00am"), a janela de uso em 99% ou mais.
 * Se outra janela também acabou e volta depois, vale a mais tarde.
 */
export function limitUntil(limit: ClaudeLimit, windows: LimitWindow[], now: number): number | null {
  let until: number | null = limit.until ?? parseUntilText(limit.untilText, now)
  for (const w of windows) {
    if (w.percent >= FULL_PERCENT && w.resetsAt !== null && w.resetsAt > now && (until === null || w.resetsAt > until)) until = w.resetsAt
  }
  return until
}

export interface LimitBackInput {
  /** limite valendo agora (parseLimit); null se não há */
  limit: ClaudeLimit | null
  /** limitUntil do limite de agora; null = sem horário */
  until: number | null
  /** fim da sessão mais recente que terminou sem erro (ms); null se não há */
  workedAt: number | null
  /** o uso, lido depois da hora de volta, ainda marca cheio */
  stillFull: boolean
  now: number
}

/**
 * Um passo do relógio. `pending` é o que está guardado (null = nada); devolve o novo estado e se o aviso sai agora.
 * Sai uma vez só: depois de avisar (ou cancelar) o estado fica `done` até aparecer outro limite ou passar 12 h.
 */
export function stepLimitBack(p: PendingLimit | null, i: LimitBackInput): { pending: PendingLimit | null; fire: boolean } {
  let cur = p
  // Limite visto agora: registra (se o horário é conhecido); o mesmo limite só atualiza o horário
  if (i.limit && i.until !== null) {
    if (!cur || cur.since !== i.limit.since) cur = { since: i.limit.since, until: i.until, ...(isModelLimit(i.limit) ? { modelOnly: true as const } : {}) }
    else if (!cur.done) cur = { ...cur, until: i.until }
  }
  if (!cur) return { pending: null, fire: false }
  if (i.now - cur.until > BACK_DISCARD_MS) return { pending: null, fire: false }
  if (cur.done) return { pending: cur, fire: false }
  // Uma sessão terminou bem bem depois do limite: ele já tinha voltado, avisar seria ruído (menos no limite de um modelo só)
  if (!cur.modelOnly && i.workedAt !== null && i.workedAt > cur.since + WORKED_AFTER_MS) return { pending: { ...cur, done: true }, fire: false }
  const wait = i.stillFull ? BACK_FULL_WAIT_MS : BACK_DELAY_MS
  if (i.now >= cur.until + wait) return { pending: { ...cur, done: true }, fire: true }
  return { pending: cur, fire: false }
}

/** O cartão ainda está na tela? Conta pelo relógio lento (sem timer): some no primeiro tick depois dos 60 s */
export const backCardVisible = (firedAt: number, tick: number): boolean => tick - firedAt < BACK_SHOW_MS

const KEY = 'notch.limitBack.v1'

/** Lê o que ficou guardado (sobrevive ao notch reiniciar); lixo vira null */
export function loadPending(raw: string | null): PendingLimit | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<PendingLimit> | null
    if (!v || typeof v.since !== 'number' || typeof v.until !== 'number' || !Number.isFinite(v.since) || !Number.isFinite(v.until)) return null
    return { since: v.since, until: v.until, ...(v.modelOnly ? { modelOnly: true as const } : {}), ...(v.done ? { done: true as const } : {}) }
  } catch {
    return null
  }
}

export const LIMIT_BACK_KEY = KEY
