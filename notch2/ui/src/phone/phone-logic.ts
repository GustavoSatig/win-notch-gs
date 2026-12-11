// Lógica pura da PWA do celular (testada em tools/testes/phone.test.mjs): fragmento de pareamento, textos de erro e rótulos

export type SessionState = 'working' | 'waiting' | 'done'
export interface PhoneSession {
  project: string
  state: SessionState
  title: string
}
export interface PhoneStateData {
  pc: { name: string }
  notch: { alive: boolean }
  gameMode: boolean
  claude: { sessions: PhoneSession[] }
}

/** Código do `#parear=<código>` (só o formato da ponte: base64url de 16 a 100 caracteres); outra coisa = null */
export function parsePairHash(hash: string): string | null {
  const match = /^#parear=([A-Za-z0-9_-]{16,100})$/.exec(hash)
  return match ? match[1] : null
}

/** Nome sugerido para o aparelho a partir do user agent (o Android manda o modelo: "Xiaomi 2201123G") */
export function guessDeviceName(userAgent: string): string {
  const android = /Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?\)/.exec(userAgent)
  const model = android?.[1]?.trim()
  if (model && model !== 'K' && model.length <= 40) return model
  if (/iPhone/.test(userAgent)) return 'iPhone'
  return 'Celular'
}

export type ApiErrorKind = 'code' | 'rate' | 'limit' | 'owner' | 'revoked' | 'network' | 'server'

/** Texto para a pessoa por tipo de erro */
export const ERROR_TEXT: Record<ApiErrorKind, string> = {
  code: 'Código vencido ou já usado. Gere outro QR no notch (Ajustes › Celular).',
  rate: 'Muitas tentativas. Espere um minuto e tente de novo.',
  limit: 'O notch já tem 5 aparelhos. Desconecte um nos Ajustes › Celular.',
  owner: 'Esta conta do Tailscale não é a dona deste PC.',
  revoked: 'Conecte de novo pelo QR do notch (Ajustes › Celular).',
  network: 'Sem conexão com o PC. Confira se o Tailscale está ligado no celular e o notch aberto no PC.',
  server: 'O notch respondeu com erro. Tente de novo.',
}

/** Status HTTP + rota -> tipo de erro */
export function errorKind(status: number, route: 'pair' | 'state'): ApiErrorKind {
  if (status === 0) return 'network'
  if (route === 'state' && status === 401) return 'revoked'
  if (status === 401) return 'code'
  if (status === 429) return 'rate'
  if (status === 409) return 'limit'
  if (status === 403) return 'owner'
  return 'server'
}

export const SESSION_LABEL: Record<SessionState, string> = { working: 'trabalhando', waiting: 'esperando você', done: 'pronto' }

/** Confere o corpo de /api/state (a ponte pode ser de outra versão): o que não bate vira null */
export function parseState(raw: unknown): PhoneStateData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const pc = r.pc as { name?: unknown } | undefined
  const notch = r.notch as { alive?: unknown } | undefined
  const claude = r.claude as { sessions?: unknown } | undefined
  if (!pc || typeof pc.name !== 'string' || !notch || !claude || !Array.isArray(claude.sessions)) return null
  const sessions = claude.sessions
    .filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null)
    .map((s) => ({
      project: typeof s.project === 'string' ? s.project.slice(0, 60) : '',
      state: (s.state === 'working' || s.state === 'waiting' ? s.state : 'done') as SessionState,
      title: typeof s.title === 'string' ? s.title.slice(0, 100) : '',
    }))
    .slice(0, 20)
  return { pc: { name: pc.name.slice(0, 60) }, notch: { alive: notch.alive === true }, gameMode: r.gameMode === true, claude: { sessions } }
}
