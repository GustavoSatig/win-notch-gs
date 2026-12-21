import { noteUrl } from './phone-logic'
import { parseScreenSession, screenErrorKind, type BatchBody, type InputBody, type ScreenError, type ScreenSession, type ViewBody } from './screen-logic'
import { FrameReader, type FrameRecord } from './screen-stream'
import type { NoteTarget } from './phone-api'

// Cliente da ponte para "Ver e controlar a tela do PC": start, switch, control, input, stop, a corrente de quadros (stream) e o quadro avulso (um JPEG por consulta, plano B). Mesmas regras do phone-api.ts: o endereço vem do note
// (noteUrl), o token só vai no cabeçalho da chamada a ele, sem cookie, sem seguir redirecionamento e sem Referer. Nada é guardado: o quadro vira um Blob
// que a tela mostra e solta

/** start, switch e control esperam o notch do PC responder; o quadro leva a captura (~60 ms) mais a transferência; um comando de mouse ou teclado leva uns 10 ms no PC */
const CONTROL_TIMEOUT_MS = 8000
const FRAME_TIMEOUT_MS = 8000
const INPUT_TIMEOUT_MS = 6000

const INIT: RequestInit = { cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }
const auth = (note: NoteTarget) => ({ Authorization: `Bearer ${note.token}` })

export type ScreenResult = { ok: true; session: ScreenSession } | { ok: false; error: ScreenError }

async function control(note: NoteTarget, part: 'start' | 'switch' | 'control' | 'renew', payload: { screen: number } | { on: boolean } | Record<string, never>): Promise<ScreenResult> {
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

/** Renova a sessão aberta (o "Continuar" dos últimos 30 s): mesma sessão e mesma imagem, prazo novo; o PC mostra o aviso de novo */
export const screenRenew = (note: NoteTarget) => control(note, 'renew', {})

/** Abre uma sessão (5, 15 ou 30 min, como o PC estiver ajustado) na tela `screen` (0 = principal). O PC mostra o aviso "Tela vista" */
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
  /** só no lote: quantos comandos a ponte já tinha feito quando respondeu (antes do erro, se houve) */
  done?: number
}

/**
 * Manda UM comando de mouse ou teclado (move, click, scroll, text, key) ou um lote ({ events: [...] }, 1 a 32). Só funciona com o controle ligado. O texto vai só
 * no corpo desta chamada: nada é guardado aqui nem no celular depois da resposta. Sem resposta em 6 s = status 0
 */
export async function screenInput(note: NoteTarget, body: InputBody | BatchBody): Promise<InputResponse> {
  const url = noteUrl(note.host, '/api/screen/input')
  if (!url) return { status: 0, error: null }
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), INPUT_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...INIT, method: 'POST', headers: { ...auth(note), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: abort.signal })
    let json: { error?: unknown; ms?: unknown; done?: unknown } | null = null
    try {
      json = (await res.json()) as { error?: unknown; ms?: unknown; done?: unknown } | null
    } catch {
      // corpo vazio ou não JSON
    }
    const done = typeof json?.done === 'number' && Number.isInteger(json.done) && json.done >= 0 ? json.done : undefined
    return done === undefined ? { status: res.status, error: json?.error, ms: json?.ms } : { status: res.status, error: json?.error, ms: json?.ms, done }
  } catch {
    return { status: 0, error: null }
  } finally {
    window.clearTimeout(timer)
  }
}

/**
 * Zoom nítido: diz à ponte qual pedaço da tela mandar em alta resolução (frações de 0 a 1) ou `{ full: true }` para voltar ao quadro inteiro. Devolve só o status
 * (204 feito · 400 valor · 409 parada/ocupada/jogo · 429 ritmo · 404/405 ponte antiga sem a rota · 0 sem resposta). Nada do corpo é guardado.
 */
export async function screenView(note: NoteTarget, body: ViewBody): Promise<number> {
  const url = noteUrl(note.host, '/api/screen/view')
  if (!url) return 0
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), INPUT_TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...INIT, method: 'POST', headers: { ...auth(note), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: abort.signal })
    return res.status
  } catch {
    return 0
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

/** Como a corrente de quadros acabou (o que fazer com cada caso é do Viewer, com o screen-stream.ts) */
export type StreamEnd =
  /** a ponte mandou STOP (já foi entregue por onRecord) */
  | { kind: 'stopped' }
  /** a conexão fechou sem STOP */
  | { kind: 'closed' }
  /** a ponte recusou antes de começar (409 parada, 429 ocupado...) */
  | { kind: 'status'; status: number; error: unknown }
  /** sem rede, sem endereço ou registro fora do contrato */
  | { kind: 'network' }
  /** este navegador não lê a resposta aos poucos, ou a ponte não respondeu como corrente: vai para o quadro a quadro */
  | { kind: 'unsupported' }
  /** o `signal` cancelou (aba escondida, parar, trocar a economia, desmontar) */
  | { kind: 'aborted' }

/**
 * Abre a corrente de quadros (GET /api/screen/stream) e entrega cada registro a `onRecord` assim que chega. Só retorna quando ela acaba. `save` liga a economia de dados
 * (a ponte limita a 960×45 e a no máximo 3 quadros por segundo). Nada é guardado: o quadro só passa por `onRecord`.
 */
export async function screenStream(note: NoteTarget, opts: { save: boolean; signal: AbortSignal; onRecord: (record: FrameRecord) => void }): Promise<StreamEnd> {
  const base = noteUrl(note.host, '/api/screen/stream')
  if (!base) return { kind: 'network' }
  const url = opts.save ? `${base}?save=1` : base
  try {
    const res = await fetch(url, { ...INIT, headers: auth(note), signal: opts.signal })
    if (res.status !== 200) {
      let error: unknown = null
      try {
        error = ((await res.json()) as { error?: unknown } | null)?.error
      } catch {
        // corpo vazio ou não JSON
      }
      return { kind: 'status', status: res.status, error }
    }
    if (!res.body || !/^application\/vnd\.notch\.frames\b/i.test(res.headers.get('Content-Type') ?? '')) return { kind: 'unsupported' }
    const reader = res.body.getReader()
    const parser = new FrameReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return { kind: 'closed' }
      for (const record of parser.push(value)) {
        opts.onRecord(record)
        if (record.tag === 'STOP') {
          void reader.cancel().catch(() => {})
          return { kind: 'stopped' }
        }
      }
    }
  } catch {
    return opts.signal.aborted ? { kind: 'aborted' } : { kind: 'network' }
  }
}
