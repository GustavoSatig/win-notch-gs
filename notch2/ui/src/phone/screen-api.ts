import { noteUrl } from './phone-logic'
import { parseScreenSession, screenErrorKind, type InputBody, type ScreenError, type ScreenSession } from './screen-logic'
import type { NoteTarget } from './phone-api'

// Cliente da ponte para "Ver e controlar a tela do PC": start, switch, control, input, stop e o quadro (um JPEG por consulta). Mesmas regras do phone-api.ts: o endereço vem do note
// (noteUrl), o token só vai no cabeçalho da chamada a ele, sem cookie, sem seguir redirecionamento e sem Referer. Nada é guardado: o quadro vira um Blob
// que a tela mostra e solta

/** start, switch e control esperam o notch do PC responder; o quadro leva a captura (~60 ms) mais a transferência; um comando de mouse ou teclado leva uns 10 ms no PC */
const CONTROL_TIMEOUT_MS = 8000
const FRAME_TIMEOUT_MS = 8000
const INPUT_TIMEOUT_MS = 6000

const INIT: RequestInit = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }
const auth = (note: NoteTarget) => ({ Authorization: `Bearer ${note.token}` })

export type ScreenResult = { ok: true; session: ScreenSession } | { ok: false; error: ScreenError }

async function control(note: NoteTarget, part: 'start' | 'switch' | 'control', payload: { screen: number } | { on: boolean }): Promise<ScreenResult> {
  const url = noteUrl(note.host, `/api/screen/${part}`)
  if (!url) return { ok: false, error: 'network' }
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), CONTROL_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...INIT, method: 'POST', headers: { ...auth(note), 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: abort.signal })
    let json: unknown = null
    try {
      json = await res.json()
    } catch {
      // corpo vazio ou não JSON
    }
    if (res.status === 200) {
      const session = parseScreenSession(json)
      return session ? { ok: true, session } : { ok: false, error: 'server' }
    }
    return { ok: false, error: screenErrorKind(res.status, (json as { error?: unknown } | null)?.error) }
  } catch {
    return { ok: false, error: 'network' }
  } finally {
    window.clearTimeout(timer)
  }
}

/** Abre uma sessão de 5 min na tela `screen` (0 = principal). O PC mostra o aviso "Tela vista" */
export const screenStart = (note: NoteTarget, screen: number) => control(note, 'start', { screen })

/** Troca de tela na mesma sessão (o prazo continua o mesmo) */
export const screenSwitch = (note: NoteTarget, screen: number) => control(note, 'switch', { screen })

/** Liga (`on`) ou desliga o controle de mouse e teclado da sessão aberta. O PC confere o ajuste "Deixar o celular controlar a tela" e a sessão continua a mesma */
export const screenControl = (note: NoteTarget, on: boolean) => control(note, 'control', { on })

/** Resposta de POST /api/screen/input; o que fazer com ela é do inputStep (screen-logic.ts). `ms` = quanto falta da pausa por input local */
export interface InputResponse {
  status: number
  error: unknown
  ms?: unknown
}

/**
 * Manda UM comando de mouse ou teclado (move, click, scroll, text, key). Só funciona com o controle ligado. O texto vai só no corpo desta chamada:
 * nada é guardado aqui nem no celular depois da resposta. Sem resposta em 6 s = status 0
 */
export async function screenInput(note: NoteTarget, body: InputBody): Promise<InputResponse> {
  const url = noteUrl(note.host, '/api/screen/input')
  if (!url) return { status: 0, error: null }
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), INPUT_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...INIT, method: 'POST', headers: { ...auth(note), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: abort.signal })
    let json: { error?: unknown; ms?: unknown } | null = null
    try {
      json = (await res.json()) as { error?: unknown; ms?: unknown } | null
    } catch {
      // corpo vazio ou não JSON
    }
    return { status: res.status, error: json?.error, ms: json?.ms }
  } catch {
    return { status: 0, error: null }
  } finally {
    window.clearTimeout(timer)
  }
}

/** Encerra a sessão (parar é idempotente). Sem esperar resposta: `keepalive` deixa o pedido sair mesmo se a aba estiver fechando */
export function screenStop(note: NoteTarget): void {
  const url = noteUrl(note.host, '/api/screen/stop')
  if (!url) return
  void fetch(url, { ...INIT, method: 'POST', headers: { ...auth(note), 'Content-Type': 'application/json' }, body: '{}', keepalive: true }).catch(() => {})
}

/** Resposta crua de GET /api/screen/frame; o que fazer com ela é do frameStep (screen-logic.ts) */
export interface FrameResponse {
  status: number
  error: unknown
  contentType: string | null
  /** só no 200 com imagem */
  blob: Blob | null
}

/** Pede UM quadro. `signal` cancela (aba escondida, parar, desmontar); sem resposta em 8 s = status 0 */
export async function screenFrame(note: NoteTarget, signal: AbortSignal): Promise<FrameResponse> {
  const url = noteUrl(note.host, '/api/screen/frame')
  if (!url) return { status: 0, error: null, contentType: null, blob: null }
  const abort = new AbortController()
  const stopOuter = () => abort.abort()
  signal.addEventListener('abort', stopOuter)
  const timer = window.setTimeout(() => abort.abort(), FRAME_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...INIT, headers: auth(note), signal: abort.signal })
    const contentType = res.headers.get('Content-Type')
    if (res.status === 200 && /^image\/jpeg\b/i.test(contentType ?? '')) return { status: 200, error: null, contentType, blob: await res.blob() }
    if (res.status === 204) return { status: 204, error: null, contentType, blob: null }
    let error: unknown = null
    try {
      error = ((await res.json()) as { error?: unknown } | null)?.error
    } catch {
      // corpo vazio ou não JSON
    }
    return { status: res.status, error, contentType, blob: null }
  } catch {
    return { status: 0, error: null, contentType: null, blob: null }
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener('abort', stopOuter)
  }
}
