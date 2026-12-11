import { errorKind, parseState, type ApiErrorKind, type PhoneStateData } from './phone-logic'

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

async function call(route: 'pair' | 'state', path: string, init: RequestInit): Promise<{ status: number; json: unknown }> {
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
    void route
    return { status: 0, json: null }
  }
}

/** Troca o código do QR pelo token deste aparelho */
export async function pair(code: string, name: string): Promise<ApiResult<{ token: string; pcName: string }>> {
  const { status, json } = await call('pair', './api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name }) })
  const body = json as { token?: unknown; pcName?: unknown } | null
  if (status === 200 && body && typeof body.token === 'string') return { ok: true, data: { token: body.token, pcName: typeof body.pcName === 'string' ? body.pcName : '' } }
  return { ok: false, error: status === 200 ? 'server' : errorKind(status, 'pair') }
}

/** Estado do PC (somente leitura) */
export async function fetchState(token: string): Promise<ApiResult<PhoneStateData>> {
  const { status, json } = await call('state', './api/state', { headers: { Authorization: `Bearer ${token}` } })
  if (status === 200) {
    const data = parseState(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}
