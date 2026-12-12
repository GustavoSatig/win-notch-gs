import { answerErrorKind, errorKind, parseState, type AnswerBody, type ApiErrorKind, type PhoneStateData } from './phone-logic'

// Cliente da ponte (mesma origem: o celular abriu a PWA pelo endereço do Tailscale). O token fica só no localStorage deste aparelho
const TOKEN_KEY = 'notch.phone.token'
const PC_KEY = 'notch.phone.pc'

export const loadToken = (): string | null => {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}
export const loadPcName = (): string => {
  try {
    return localStorage.getItem(PC_KEY) ?? ''
  } catch {
    return ''
  }
}
export function saveToken(token: string, pcName: string) {
  try {
    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(PC_KEY, pcName)
  } catch {
    // sem armazenamento: a conexão vale só até recarregar
  }
}
export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // nada a limpar
  }
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiErrorKind }

async function call(path: string, init: RequestInit): Promise<{ status: number; json: unknown }> {
  try {
    const res = await fetch(path, { ...init, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
    let json: unknown = null
    try {
      json = await res.json()
    } catch {
      // corpo vazio ou não JSON
    }
    return { status: res.status, json }
  } catch {
    return { status: 0, json: null }
  }
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
const jsonAuth = (token: string) => ({ ...auth(token), 'Content-Type': 'application/json' })

/** Troca o código do QR pelo token deste aparelho */
export async function pair(code: string, name: string): Promise<ApiResult<{ token: string; pcName: string }>> {
  const { status, json } = await call('./api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name }) })
  const body = json as { token?: unknown; pcName?: unknown } | null
  if (status === 200 && body && typeof body.token === 'string') return { ok: true, data: { token: body.token, pcName: typeof body.pcName === 'string' ? body.pcName : '' } }
  return { ok: false, error: status === 200 ? 'server' : errorKind(status, 'pair') }
}

/** Estado do PC: notch, Modo Jogo, sessões e pedidos do Claude */
export async function fetchState(token: string): Promise<ApiResult<PhoneStateData>> {
  const { status, json } = await call('./api/state', { headers: auth(token) })
  if (status === 200) {
    const data = parseState(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Responde um pedido do Claude. 409 = já respondido, sumiu ou notch fechado/Modo Jogo */
export async function answerRequest(token: string, body: AnswerBody): Promise<ApiResult<null>> {
  const { status, json } = await call('./api/claude/answer', { method: 'POST', headers: jsonAuth(token), body: JSON.stringify(body) })
  if (status === 200) return { ok: true, data: null }
  return { ok: false, error: answerErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Chave pública VAPID da ponte (para o navegador se inscrever no push) */
export async function fetchPushKey(token: string): Promise<ApiResult<string>> {
  const { status, json } = await call('./api/push/key', { headers: auth(token) })
  const key = (json as { key?: unknown } | null)?.key
  if (status === 200 && typeof key === 'string') return { ok: true, data: key }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : 'server' }
}

/** Entrega a inscrição de push deste aparelho à ponte */
export async function sendSubscription(token: string, subscription: PushSubscriptionJSON): Promise<ApiResult<null>> {
  const { status } = await call('./api/push/subscribe', { method: 'POST', headers: jsonAuth(token), body: JSON.stringify({ endpoint: subscription.endpoint, keys: subscription.keys }) })
  if (status === 200) return { ok: true, data: null }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : status === 400 ? 'invalid' : 'server' }
}

/** Tira a inscrição de push deste aparelho da ponte */
export async function removeSubscription(token: string): Promise<ApiResult<null>> {
  const { status } = await call('./api/push/subscribe', { method: 'DELETE', headers: auth(token) })
  if (status === 200) return { ok: true, data: null }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : 'server' }
}
