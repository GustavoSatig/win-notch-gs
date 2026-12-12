import { controlErrorKind, parsePc, type ActionBody, type ControlError, type PcData } from './control-logic'
import { parseApps, parseRunning, type AppsData, type RunningData } from './apps-logic'
import { parseShortcuts, type ShortcutsData } from './shortcuts-logic'
import { clipErrorKind, parseClipInfo, type ClipErrorKind, type ClipInfo } from './clipboard-logic'
import { answerErrorKind, errorKind, noteUrl, parseState, type AnswerBody, type ApiErrorKind, type PhoneStateData } from './phone-logic'

// Cliente da ponte de um note. Toda chamada HTTP da PWA passa por aqui: o endereço vem do note (noteUrl só aceita /api/... de um host
// de note) e o token do note só entra no cabeçalho da chamada ao endereço DELE. Sem cookie, sem seguir redirecionamento, sem Referer, 4 s.

/** O que uma chamada precisa saber do note: o endereço e o token dele */
export interface NoteTarget {
  host: string
  token: string
}

const TIMEOUT_MS = 4000

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiErrorKind }

async function call(host: string, path: string, init: RequestInit, timeoutMs = TIMEOUT_MS, query = ''): Promise<{ status: number; json: unknown }> {
  const url = noteUrl(host, path)
  if (!url) return { status: 0, json: null }
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), timeoutMs)
  if (init.signal) init.signal.addEventListener('abort', () => abort.abort(), { once: true })
  try {
    const res = await fetch(url + query, { ...init, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: abort.signal })
    let json: unknown = null
    try {
      json = await res.json()
    } catch {
      // corpo vazio ou não JSON
    }
    return { status: res.status, json }
  } catch {
    return { status: 0, json: null }
  } finally {
    window.clearTimeout(timer)
  }
}

const auth = (note: NoteTarget) => ({ Authorization: `Bearer ${note.token}` })
const jsonAuth = (note: NoteTarget) => ({ ...auth(note), 'Content-Type': 'application/json' })

/** Troca o código do QR pelo token deste aparelho no note `host` (ainda sem token: o código vale uma vez) */
export async function pair(host: string, code: string, name: string): Promise<ApiResult<{ token: string; pcName: string; deviceId: string }>> {
  const { status, json } = await call(host, '/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name }) })
  const body = json as { token?: unknown; pcName?: unknown; deviceId?: unknown } | null
  if (status === 200 && body && typeof body.token === 'string') {
    return { ok: true, data: { token: body.token, pcName: typeof body.pcName === 'string' ? body.pcName : '', deviceId: typeof body.deviceId === 'string' ? body.deviceId : '' } }
  }
  return { ok: false, error: status === 200 ? 'server' : errorKind(status, 'pair') }
}

/** Estado do PC: notch, Modo Jogo, sessões e pedidos do Claude */
export async function fetchState(note: NoteTarget): Promise<ApiResult<PhoneStateData>> {
  const { status, json } = await call(note.host, '/api/state', { headers: auth(note) })
  if (status === 200) {
    const data = parseState(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Responde um pedido do Claude. 409 = já respondido, sumiu ou notch fechado/Modo Jogo */
export async function answerRequest(note: NoteTarget, body: AnswerBody): Promise<ApiResult<null>> {
  const { status, json } = await call(note.host, '/api/claude/answer', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify(body) })
  if (status === 200) return { ok: true, data: null }
  return { ok: false, error: answerErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Estado do PC (bateria, CPU, volume, energia...) e cota do Claude. Sempre 200 na ponte: o notch fechado vem em `problem` */
export async function fetchPc(note: NoteTarget): Promise<ApiResult<PcData>> {
  const { status, json } = await call(note.host, '/api/pc', { headers: auth(note) })
  if (status === 200) {
    const data = parsePc(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Pede UMA ação da lista da ponte (mídia, volume, mudo, Modo Jogo, energia, Avell, bloquear). Só devolve o motivo em palavras; nada do corpo de erro vai à tela */
export async function sendAction(note: NoteTarget, body: ActionBody): Promise<{ ok: true } | { ok: false; error: ControlError }> {
  const { status, json } = await call(note.host, '/api/action', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify(body) })
  if (status === 200) return { ok: true }
  return { ok: false, error: controlErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Apps do Menu Iniciar do PC e os fixados (ids opacos). Sempre 200 na ponte: o motivo da falta vem em `problem` */
export async function fetchApps(note: NoteTarget): Promise<ApiResult<AppsData>> {
  const { status, json } = await call(note.host, '/api/apps', { headers: auth(note) })
  if (status === 200) {
    const data = parseApps(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Apps abertos agora no PC (ids opacos, com o estado de "fechando") */
export async function fetchRunning(note: NoteTarget): Promise<ApiResult<RunningData>> {
  const { status, json } = await call(note.host, '/api/running', { headers: auth(note) })
  if (status === 200) {
    const data = parseRunning(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Atalhos configurados no PC (id, nome, ícone e se pedem confirmação). Sempre 200 na ponte: o motivo da falta vem em `problem` */
export async function fetchShortcuts(note: NoteTarget): Promise<ApiResult<ShortcutsData>> {
  const { status, json } = await call(note.host, '/api/shortcuts', { headers: auth(note) })
  if (status === 200) {
    const data = parseShortcuts(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** O texto que o PC deixou para este celular (GET /api/clipboard): 200 com { id, length, createdAt } ou 204 (nada esperando). Nunca traz o texto */
export async function fetchClip(note: NoteTarget): Promise<{ ok: true; data: ClipInfo | null } | { ok: false; error: ClipErrorKind }> {
  const { status, json } = await call(note.host, '/api/clipboard', { headers: auth(note) })
  if (status === 204) return { ok: true, data: null }
  if (status === 200) return { ok: true, data: parseClipInfo(json) }
  return { ok: false, error: clipErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Pega o texto (uso único): a ponte entrega uma vez e esquece. 410 = já foi copiado, venceu ou sumiu. O texto fica só na memória de quem chamou */
export async function takeClip(note: NoteTarget, id: string): Promise<{ ok: true; text: string } | { ok: false; error: ClipErrorKind }> {
  const { status, json } = await call(note.host, '/api/clipboard/take', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ id }) }, 6000)
  const text = (json as { text?: unknown } | null)?.text
  if (status === 200 && typeof text === 'string') return { ok: true, text }
  return { ok: false, error: status === 200 ? 'server' : clipErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Manda o texto do celular para a área de transferência do PC (POST /api/clipboard); o PC responde em até 3 s */
export async function sendClip(note: NoteTarget, text: string): Promise<{ ok: true } | { ok: false; error: ClipErrorKind }> {
  const { status, json } = await call(note.host, '/api/clipboard', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ text }) }, 8000)
  if (status === 200) return { ok: true }
  return { ok: false, error: clipErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Chave pública VAPID da ponte (para o navegador se inscrever no push) */
export async function fetchPushKey(note: NoteTarget): Promise<ApiResult<string>> {
  const { status, json } = await call(note.host, '/api/push/key', { headers: auth(note) })
  const key = (json as { key?: unknown } | null)?.key
  if (status === 200 && typeof key === 'string') return { ok: true, data: key }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : 'server' }
}

/** Entrega a inscrição de push deste aparelho à ponte */
export async function sendSubscription(note: NoteTarget, subscription: PushSubscriptionJSON): Promise<ApiResult<null>> {
  const { status } = await call(note.host, '/api/push/subscribe', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ endpoint: subscription.endpoint, keys: subscription.keys }) })
  if (status === 200) return { ok: true, data: null }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : status === 400 ? 'invalid' : 'server' }
}

/** Tira a inscrição de push deste aparelho da ponte */
export async function removeSubscription(note: NoteTarget): Promise<ApiResult<null>> {
  const { status } = await call(note.host, '/api/push/subscribe', { method: 'DELETE', headers: auth(note) })
  if (status === 200) return { ok: true, data: null }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : 'server' }
}

/** "Remover do painel": este aparelho se revoga na ponte do note (204). 401 = já estava revogado (vale como removido); sem resposta = erro de rede */
export async function removeDevice(note: NoteTarget): Promise<ApiResult<null>> {
  const { status } = await call(note.host, '/api/device', { method: 'DELETE', headers: auth(note) })
  if (status === 204 || status === 401) return { ok: true, data: null }
  return { ok: false, error: status === 0 ? 'network' : status === 403 ? 'owner' : 'server' }
}

const MIRROR_WAIT_MS = 35_000 // a ponte segura a consulta até 25 s

/** Long-poll do espelho (GET /api/mirror): devolve o corpo cru e o status; `epoch` só no formato da ponte */
export async function fetchMirror(note: NoteTarget, epoch: string, since: number, signal: AbortSignal): Promise<{ status: number; json: unknown }> {
  const query = `?epoch=${/^[0-9a-f]{16}$/.test(epoch) ? epoch : ''}&since=${Number.isInteger(since) && since >= 0 ? since : 0}`
  return call(note.host, '/api/mirror', { headers: auth(note), signal }, MIRROR_WAIT_MS, query)
}

/** O que o celular fez no notch espelhado (POST /api/ui). 202 = a ponte passou ao PC; o motivo da recusa vem em `error` */
export async function postUi(note: NoteTarget, body: unknown): Promise<{ status: number; error: string }> {
  const { status, json } = await call(note.host, '/api/ui', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify(body) })
  const error = (json as { error?: unknown } | null)?.error
  return { status, error: typeof error === 'string' ? error.slice(0, 20) : '' }
}
