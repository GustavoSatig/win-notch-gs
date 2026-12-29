// Ciclo de foco: foco, pausa e fim. O que o launcher entende ("> foco 50/10"), o que fica guardado e a passagem de uma fase para a outra.
// Funções puras (sem React, sem localStorage): rodam também no node --test (tools/testes/foco-ciclo.test.mjs). O estado vivo fica em lib/focus-store.ts
//
// O foco acaba, a pausa começa sozinha. A pausa acaba e o próximo foco espera um clique (não roda sem ninguém na mesa).
import { isTaskId } from './tasks'

export interface FocusState {
  phase: 'work' | 'break'
  /** começo e fim da fase (ms) */
  start: number
  end: number
  /** duração escolhida do foco e da pausa: valem para o ciclo seguinte (o "+5 min" estica `end` e não mexe nelas) */
  minutes: number
  breakMinutes: number
  /** só o id da tarefa da lista de hoje em que se está focando (nunca o texto); ausente = foco solto */
  task?: string
}

export type FocusEvent = 'workDone' | 'breakDone' | 'workLate'

/** O que o cartão mostra: o evento e a fase que acabou */
export interface FocusDone {
  event: FocusEvent
  ended: FocusState
}

export const FOCUS_RANGE = { min: 5, max: 120, standard: 25 } as const
export const BREAK_RANGE = { min: 1, max: 30, standard: 5 } as const
/** Passou disto depois do fim (o PC dormiu ou o notch estava fechado): a pausa não começa */
export const FOCUS_LATE_MS = 2 * 60_000
export const FOCUS_STORAGE_KEY = 'notch.focus.v2'
/** De antes da pausa: `{ end, minutes }`. Lido uma vez e apagado */
export const FOCUS_OLD_KEY = 'notch.focus'

const MIN_MS = 60_000

const inRange = (value: unknown, range: { min: number; max: number }): value is number => typeof value === 'number' && Number.isInteger(value) && value >= range.min && value <= range.max

/** Minutos vindos de fora (host, ajuste antigo): inteiro dentro da faixa, senão o padrão dela */
export const minutesOr = (value: unknown, range: { min: number; max: number; standard: number }): number => (inRange(value, range) ? value : range.standard)

export function newFocus(minutes: number, breakMinutes: number, now: number, task?: string): FocusState {
  return { phase: 'work', start: now, end: now + minutes * MIN_MS, minutes, breakMinutes, ...(task ? { task } : {}) }
}

/** "+5 min de foco": volta ao foco por mais `extra` minutos, com as durações do mesmo ciclo */
export function extendFocus(state: FocusState, extra: number, now: number): FocusState {
  return { ...state, phase: 'work', start: now, end: now + extra * MIN_MS }
}

/** O passo do relógio: a mesma referência enquanto a fase não acaba */
export function stepFocus(state: FocusState | null, now: number): { state: FocusState | null; event: null | FocusEvent } {
  if (!state || now < state.end) return { state, event: null }
  if (state.phase === 'break') return { state: null, event: 'breakDone' }
  if (now - state.end > FOCUS_LATE_MS) return { state: null, event: 'workLate' }
  return { state: { ...state, phase: 'break', start: now, end: now + state.breakMinutes * MIN_MS }, event: 'workDone' }
}

const parse = (raw: string | null): Record<string, unknown> | null => {
  if (!raw) return null
  try {
    const data: unknown = JSON.parse(raw)
    return typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * Lê o que foi guardado: o formato de agora ou, sem ele, o antigo (`{ end, minutes }`, só foco). O que já acabou volta assim mesmo: quem decide é o stepFocus.
 * Estado torto = nada. Fim mais longe do que a maior fase cabe (relógio do PC voltou) também
 */
export function loadFocus(raw: string | null, oldRaw: string | null, now: number): FocusState | null {
  const o = parse(raw)
  if (o) {
    const { phase, start, end, minutes, breakMinutes } = o
    if ((phase !== 'work' && phase !== 'break') || !inRange(minutes, FOCUS_RANGE) || !inRange(breakMinutes, BREAK_RANGE)) return null
    if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null
    const task = typeof o.task === 'string' && isTaskId(o.task) ? { task: o.task } : {} // torto ou ausente = sem tarefa
    return end - now > FOCUS_RANGE.max * MIN_MS ? null : { phase, start, end, minutes, breakMinutes, ...task }
  }
  const old = parse(oldRaw)
  if (!old || !inRange(old.minutes, FOCUS_RANGE) || typeof old.end !== 'number' || !Number.isFinite(old.end)) return null
  if (old.end - now > FOCUS_RANGE.max * MIN_MS) return null
  return { phase: 'work', start: old.end - old.minutes * MIN_MS, end: old.end, minutes: old.minutes, breakMinutes: BREAK_RANGE.standard }
}

/** Quanto falta para conferir de novo, no máximo `cap` ms (depois do sono do PC o setTimeout pode atrasar) */
export const nextFocusCheck = (state: FocusState, now: number, cap: number): number => Math.min(Math.max(state.end - now + 20, 20), cap)

// ---------- texto ----------

const pad = (n: number) => String(n).padStart(2, '0')
const hm = (at: number) => {
  const d = new Date(at)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** A contagem da pílula: "24:59", "1:29:59" */
export function countdownText(leftMs: number): string {
  const left = Math.max(0, Math.round(leftMs / 1000))
  const minutes = Math.floor(left / 60)
  const tail = pad(left % 60)
  return minutes < 60 ? `${minutes}:${tail}` : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}:${tail}`
}

/** Quando acabou: "às 14:05", "ontem às 14:05" ou "em 22/12 às 14:05" */
function endedAt(at: number, now: number): string {
  const day = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)
  const days = Math.round((day(now) - day(at)) / 86_400_000)
  if (days <= 0) return `às ${hm(at)}`
  if (days === 1) return `ontem às ${hm(at)}`
  const d = new Date(at)
  return `em ${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${hm(at)}`
}

/** O texto do cartão (e do aviso no sino) */
export function focusDoneText({ event, ended }: FocusDone, now: number): string {
  if (event === 'workDone') return `Pausa de ${ended.breakMinutes} min começou`
  if (event === 'breakDone') return 'A pausa acabou'
  return `Foco de ${ended.minutes} min acabou ${endedAt(ended.end, now)}`
}

// ---------- launcher ----------

export const FOCUS_EXAMPLE = 'foco 50/10'

export type ParsedFocus = { ok: true; action: 'start'; minutes: number; breakMinutes: number } | { ok: true; action: 'stop' } | { ok: false; hint: string }

const RE_FOCUS = /^(\d{1,4})\s*(?:m|min|minutos?)?(?:\s*\/\s*(\d{1,4})\s*(?:m|min|minutos?)?)?$/

/** Reconhece o começo "foco" do que foi digitado depois do ">" e devolve o resto; outro começo, null */
export function focusArgs(commandText: string): string | null {
  const match = /^\s*foco(?=\s|$)/i.exec(commandText)
  return match ? commandText.slice(match[0].length).trim() : null
}

/** Entende "" (as durações dos Ajustes), "50", "50/10" e "parar". `standard`: as durações dos Ajustes; `running`: há foco ou pausa agora */
export function parseFocus(input: string, standard: { minutes: number; breakMinutes: number }, running: boolean): ParsedFocus {
  const text = input.trim().toLowerCase()
  if (!text) return { ok: true, action: 'start', ...standard }
  if (text === 'parar') return running ? { ok: true, action: 'stop' } : { ok: false, hint: 'Nenhum foco rodando' }
  const match = RE_FOCUS.exec(text)
  if (!match) return { ok: false, hint: `Use > foco, > ${FOCUS_EXAMPLE} (foco e pausa) ou > foco parar` }
  const minutes = Number(match[1])
  const breakMinutes = match[2] === undefined ? standard.breakMinutes : Number(match[2])
  if (!inRange(minutes, FOCUS_RANGE)) return { ok: false, hint: `O foco vai de ${FOCUS_RANGE.min} a ${FOCUS_RANGE.max} minutos` }
  if (!inRange(breakMinutes, BREAK_RANGE)) return { ok: false, hint: `A pausa vai de ${BREAK_RANGE.min} a ${BREAK_RANGE.max} minutos` }
  return { ok: true, action: 'start', minutes, breakMinutes }
}

/** A linha do launcher: "Foco de 50 min até 15:40, depois pausa de 10 min" */
export function focusPreview(parsed: Extract<ParsedFocus, { ok: true }>, now: number): string {
  if (parsed.action === 'stop') return 'Parar o foco'
  return `Foco de ${parsed.minutes} min até ${hm(now + parsed.minutes * MIN_MS)}, depois pausa de ${parsed.breakMinutes} min`
}
