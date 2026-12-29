import type { StorageLike } from './panel-store'
import { CARD_TEXT, type PhoneStateData } from './phone-logic'

// Último estado visto de cada note (guardado só neste aparelho, no localStorage): é o que o card mostra quando o note está fora de alcance
// ("Fora de alcance · visto há 2 h: notch aberto, 1 esperando"). Só números e sim/não: nenhum texto de sessão, projeto, pedido, prompt nem token.
// Lógica pura: o armazenamento e o relógio entram por parâmetro (os testes usam falsos).

export const SEEN_KEY = 'notch.panel.seen.v1'
/** Consulta dos notes que respondem */
export const POLL_MS = 5000
/** Nova tentativa num note fora de alcance (cada tentativa sem resposta espera 4 s; tentar toda hora só gasta bateria) */
export const RETRY_MS = 15000
/** Folga do relógio: o temporizador de 5 s nunca cai exatamente em 15 000 ms depois da última tentativa */
const SLACK_MS = 500
/** O mesmo estado não é regravado antes disso (o "visto há" só precisa de precisão de segundos) */
const PERSIST_EVERY_MS = 30000
const MAX_COUNT = 99
const ID_RE = /^[a-z0-9]{6,16}$/
const MAX_NOTES = 8

export interface SeenState {
  /** Quando foi visto (ms desde 1970) */
  at: number
  notch: boolean
  gameMode: boolean
  /** Sessões do Claude esperando você */
  waiting: number
  /** Sessões do Claude trabalhando */
  working: number
}
export type SeenMap = Record<string, SeenState>

/** Resumo guardado de uma resposta boa de /api/state. Nada além de contagens e sim/não sai daqui */
export function seenFromState(data: PhoneStateData, now: number): SeenState {
  const total = (state: 'waiting' | 'working') => Math.min(MAX_COUNT, data.claude.sessions.filter((s) => s.state === state).length)
  return { at: now, notch: data.notch.alive, gameMode: data.gameMode, waiting: total('waiting'), working: total('working') }
}

const smallCount = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_COUNT ? value : null)

/** Lê o JSON do localStorage: o que não bate com o formato é descartado (JSON quebrado = vazio), até 8 notes, só os campos conhecidos */
export function parseSeen(raw: string | null): SeenMap {
  if (!raw) return {}
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return {}
  }
  const root = json as { v?: unknown; seen?: unknown } | null
  if (!root || root.v !== 1 || typeof root.seen !== 'object' || root.seen === null || Array.isArray(root.seen)) return {}
  const out: SeenMap = {}
  for (const [id, value] of Object.entries(root.seen as Record<string, unknown>)) {
    if (!ID_RE.test(id) || typeof value !== 'object' || value === null) continue
    const s = value as Record<string, unknown>
    const waiting = smallCount(s.waiting)
    const working = smallCount(s.working)
    if (typeof s.at !== 'number' || !Number.isFinite(s.at) || s.at <= 0 || typeof s.notch !== 'boolean' || typeof s.gameMode !== 'boolean' || waiting === null || working === null) continue
    out[id] = { at: s.at, notch: s.notch, gameMode: s.gameMode, waiting, working }
    if (Object.keys(out).length >= MAX_NOTES) break
  }
  return out
}

export function loadSeen(storage: StorageLike): SeenMap {
  try {
    return parseSeen(storage.getItem(SEEN_KEY))
  } catch {
    return {}
  }
}

/** Grava só os notes de `keep` (um note removido do painel leva o que foi visto dele). false = sem armazenamento */
export function saveSeen(storage: StorageLike, seen: SeenMap, keep: readonly string[]): boolean {
  const kept: SeenMap = {}
  for (const id of keep) if (seen[id]) kept[id] = seen[id]
  try {
    if (Object.keys(kept).length === 0) storage.removeItem(SEEN_KEY)
    else storage.setItem(SEEN_KEY, JSON.stringify({ v: 1, seen: kept }))
    return true
  } catch {
    return false
  }
}

/** Tira do armazenamento o que foi visto dos notes que saíram do painel (`notes` = os que ficaram) */
export function pruneSeen(storage: StorageLike, notes: readonly { id: string }[]): void {
  saveSeen(storage, loadSeen(storage), notes.map((n) => n.id))
  saveMirrorFlags(storage, loadMirrorFlags(storage), notes.map((n) => n.id))
}

// "Notch inteiro no celular" estava ligado? (só sim/não por note, numa chave à parte do "último estado visto"): ao abrir o note o app já começa o espelho junto com o
// resumo, em vez de esperar o resumo dizer que ele existe (uma ida e volta a menos). Nada de texto, nome nem token.

export const MIRROR_KEY = 'notch.panel.mirror.v1'

/** Os notes em que o espelho estava ligado na última vez que se viu; fora do formato = vazio, até 8 ids */
export function loadMirrorFlags(storage: StorageLike): Record<string, true> {
  let raw: string | null
  try {
    raw = storage.getItem(MIRROR_KEY)
  } catch {
    return {}
  }
  if (!raw) return {}
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return {}
  }
  const root = json as { v?: unknown; on?: unknown } | null
  if (!root || root.v !== 1 || !Array.isArray(root.on)) return {}
  const out: Record<string, true> = {}
  for (const id of root.on) {
    if (typeof id === 'string' && ID_RE.test(id)) out[id] = true
    if (Object.keys(out).length >= MAX_NOTES) break
  }
  return out
}

/** Grava só os notes de `keep`; sem nenhum ligado a chave some. false = sem armazenamento */
export function saveMirrorFlags(storage: StorageLike, flags: Record<string, true>, keep: readonly string[]): boolean {
  const on = keep.filter((id) => flags[id] === true)
  try {
    if (on.length === 0) storage.removeItem(MIRROR_KEY)
    else storage.setItem(MIRROR_KEY, JSON.stringify({ v: 1, on }))
    return true
  } catch {
    return false
  }
}

/** O espelho estava ligado neste note na última vez que se viu? */
export const mirrorWasOn = (storage: StorageLike, id: string): boolean => loadMirrorFlags(storage)[id] === true

/** Anota se o espelho está ligado neste note agora (só grava quando muda) */
export function rememberMirror(storage: StorageLike, id: string, on: boolean): void {
  if (!ID_RE.test(id)) return
  const flags = loadMirrorFlags(storage)
  if ((flags[id] === true) === on) return
  if (on) flags[id] = true
  else delete flags[id]
  saveMirrorFlags(storage, flags, Object.keys(flags))
}

/** Vale regravar? Estado novo ou diferente, ou o gravado já tem 30 s */
export function shouldPersistSeen(persisted: SeenState | undefined, next: SeenState): boolean {
  if (!persisted) return true
  if (persisted.notch !== next.notch || persisted.gameMode !== next.gameMode || persisted.waiting !== next.waiting || persisted.working !== next.working) return true
  return next.at - persisted.at >= PERSIST_EVERY_MS
}

/** "agora", "há 25 s", "há 3 min", "há 2 h", "há 3 d" (ms desde 1970; relógio atrasado = "agora") */
export function seenAgeText(at: number, now: number): string {
  const s = Math.max(0, Math.floor((now - at) / 1000))
  if (s < 10) return 'agora'
  if (s < 60) return `há ${s} s`
  if (s < 3600) return `há ${Math.floor(s / 60)} min`
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`
  return `há ${Math.floor(s / 86400)} d`
}

/** "notch aberto, Modo Jogo, 1 esperando, 2 trabalhando" */
export function seenSummary(seen: SeenState): string {
  const parts = [seen.notch ? 'notch aberto' : 'notch fechado']
  if (seen.gameMode) parts.push('Modo Jogo')
  if (seen.waiting > 0) parts.push(`${seen.waiting} esperando`)
  if (seen.working > 0) parts.push(`${seen.working} trabalhando`)
  return parts.join(', ')
}

/** "visto há 2 h: notch aberto, 1 esperando" */
export function seenText(seen: SeenState, now: number): string {
  return `visto ${seenAgeText(seen.at, now)}: ${seenSummary(seen)}`
}

/**
 * Linha do card de um note sem resposta (`network`) ou ainda sendo consultado (`null`).
 * Sem nada visto antes: o texto de sempre. Com: "Fora de alcance · visto há 2 h: notch aberto, 1 esperando".
 */
export function unreachableCardText(state: 'network' | null, seen: SeenState | null, now: number): string {
  const base = state === null ? 'Consultando…' : seen ? 'Fora de alcance' : CARD_TEXT.network
  return seen ? `${base} · ${seenText(seen, now)}` : base
}

/**
 * Vale consultar o note agora? Os que respondem a cada 5 s; o que está fora de alcance, a cada 15 s; sem tentativa anterior, sempre.
 * `retryMs` (link-health.ts: 2 s, 5 s, depois 15 s) vale no lugar disso enquanto o note está falhando.
 */
export function pollDue(state: string | null, lastTry: number | undefined, now: number, retryMs?: number): boolean {
  if (lastTry === undefined) return true
  return now - lastTry >= (retryMs && retryMs > 0 ? retryMs : state === 'network' ? RETRY_MS : POLL_MS) - SLACK_MS
}
