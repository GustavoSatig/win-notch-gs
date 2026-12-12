import { noteUrl } from './phone-logic'
import type { NoteTarget } from './phone-api'
import { touchErrorKind, type PadEvent, type TouchError } from './touchpad-logic'

// Cliente da ponte para "Touchpad e teclado": start, lote de eventos e stop. Mesmas regras do screen-api.ts: o endereço vem do note (noteUrl), o token só vai no
// cabeçalho da chamada a ele, sem cookie, sem seguir redirecionamento e sem Referer. Nada é guardado (nem o que se digita)

const START_TIMEOUT_MS = 8000
const SEND_TIMEOUT_MS = 4000
const INIT: RequestInit = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }
const auth = (note: NoteTarget) => ({ Authorization: `Bearer ${note.token}`, 'Content-Type': 'application/json' })

export type TouchStart = { ok: true; until: number } | { ok: false; error: TouchError }

/** Abre uma sessão de até 10 min. O PC mostra o aviso "Controle pelo celular" */
export async function touchStart(note: NoteTarget): Promise<TouchStart> {
  const url = noteUrl(note.host, '/api/input/start')
  if (!url) return { ok: false, error: 'network' }
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), START_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...INIT, method: 'POST', headers: auth(note), body: '{}', signal: abort.signal })
    let json: { until?: unknown; error?: unknown } | null = null
    try {
      json = (await res.json()) as { until?: unknown; error?: unknown } | null
    } catch {
      // corpo vazio ou não JSON
    }
    if (res.status === 200) {
      const until = typeof json?.until === 'number' && Number.isFinite(json.until) && json.until > 0 ? json.until : null
      return until ? { ok: true, until } : { ok: false, error: 'server' }
    }
    return { ok: false, error: touchErrorKind(res.status, json?.error) }
  } catch {
    return { ok: false, error: 'network' }
  } finally {
    window.clearTimeout(timer)
  }
}

export interface TouchSendResult {
  /** null = foi (204) */
  error: TouchError | null
}

/** Manda um lote de eventos (até 64). Sem resposta em 4 s = erro de rede */
export async function touchSend(note: NoteTarget, seq: number, events: readonly PadEvent[]): Promise<TouchSendResult> {
  const url = noteUrl(note.host, '/api/input')
  if (!url) return { error: 'network' }
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), SEND_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...INIT, method: 'POST', headers: auth(note), body: JSON.stringify({ seq, events }), signal: abort.signal })
    if (res.status === 204) return { error: null }
    let error: unknown = null
    try {
      error = ((await res.json()) as { error?: unknown } | null)?.error
    } catch {
      // corpo vazio ou não JSON
    }
    return { error: touchErrorKind(res.status, error) }
  } catch {
    return { error: 'network' }
  } finally {
    window.clearTimeout(timer)
  }
}

/** Encerra a sessão (parar é idempotente). Sem esperar resposta: `keepalive` deixa o pedido sair mesmo se a aba estiver fechando */
export function touchStop(note: NoteTarget): void {
  const url = noteUrl(note.host, '/api/input/stop')
  if (!url) return
  void fetch(url, { ...INIT, method: 'POST', headers: auth(note), body: '{}', keepalive: true }).catch(() => {})
}
