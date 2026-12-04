// Tela "Rede" da aba Note, como o host manda (só com a tela aberta)

export interface CableLink {
  connected: boolean
  ip: string | null
  /** velocidade do link em Mb/s */
  speed: number | null
  /** nome da placa (ex.: "Realtek Gaming 2.5GbE Family Controller") */
  name: string
}

export interface NetworkState {
  cable: CableLink | null
  wifi: {
    available: boolean
    on: boolean
    connected: boolean
    ssid: string | null
    /** 0–100 */
    signal: number | null
    /** "5 GHz" */
    band: string | null
    ip: string | null
    speed: number | null
  }
  tailscale: { installed: boolean; connected: boolean; ip: string | null }
  /** ms; -1 = sem resposta; null = sem alvo ainda */
  ping: { internet: number | null; router: number | null }
  /** redes por perto (melhor sinal primeiro) */
  nearby: NearbyNetwork[]
  /** redes salvas no Windows */
  saved: string[]
  /** 'location' = o Windows nega a busca porque a Localização está desligada */
  scanError: 'location' | null
  /** uma busca está em andamento */
  scanning: boolean
}

/** open = aberta; wpa2 e wpa3 = senha; enterprise = corporativa (só pela lista do Windows); other = WEP etc. */
export type WifiSecurity = 'open' | 'wpa2' | 'wpa3' | 'enterprise' | 'other'
/** segurança com que o notch sabe entrar numa rede nova */
export type JoinSecurity = 'open' | 'wpa2' | 'wpa3'

export interface NearbyNetwork {
  ssid: string
  signal: number
  saved: boolean
  security: WifiSecurity
  /** dá para entrar pelo formulário do notch (aberta, WPA2 ou WPA3) */
  connectable: boolean
}

export interface JoinRequest {
  ssid: string
  password?: string
  hidden?: boolean
  security: JoinSecurity
}

/** resposta do host a um pedido de entrada */
export interface JoinResult {
  ssid: string
  ok: boolean
  reason: string | null
}

export const SECURITY_LABEL: Record<WifiSecurity, string> = { open: 'Aberta', wpa2: 'WPA2', wpa3: 'WPA3', enterprise: 'Corporativa', other: 'Outra' }

// Texto do problema da senha (o host confere de novo); null = senha boa: 8 a 63 caracteres, ou 64 em hexadecimal (WPA2)
export function passwordProblem(security: JoinSecurity, password: string): string | null {
  if (security === 'open') return null
  for (const char of password) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f) return 'A senha tem um caractere inválido.'
  }
  if (security === 'wpa2' && /^[0-9a-fA-F]{64}$/.test(password)) return null
  const bytes = new TextEncoder().encode(password).length
  return bytes >= 8 && bytes <= 63 ? null : 'A senha tem de 8 a 63 caracteres.'
}

// Nome da rede: 1 a 32 bytes
export const ssidValid = (ssid: string) => {
  const bytes = new TextEncoder().encode(ssid).length
  return bytes >= 1 && bytes <= 32
}

const JOIN_ERRORS: Record<string, string> = {
  'wrong-password': 'Não entrou. A senha pode estar errada, ou a rede recusou a conexão.',
  timeout: 'A rede não respondeu a tempo.',
  'connect-failed': 'O Windows não conseguiu conectar.',
  'password-length': 'A senha tem de 8 a 63 caracteres.',
  'password-chars': 'A senha tem um caractere inválido.',
  ssid: 'O nome da rede é inválido (1 a 32 caracteres).',
  security: 'Essa rede precisa de outro método. Use a lista do Windows.',
  'not-found': 'A rede não apareceu na última busca. Busque de novo.',
  'profile-denied': 'O Windows (ou a empresa) não deixou salvar a rede. Use a lista do Windows.',
  'profile-invalid': 'O Windows recusou os dados da rede.',
  busy: 'Já tem uma conexão em andamento.',
  unavailable: 'O Wi-Fi não está disponível neste note.',
}

export const joinErrorText = (reason: string | null) => JOIN_ERRORS[reason ?? ''] ?? 'Não deu para entrar na rede.'

// "100 Mb/s", "2,5 Gb/s"
export function formatSpeed(mbps: number) {
  return mbps >= 1000 ? `${(mbps / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} Gb/s` : `${mbps} Mb/s`
}

// Velocidade máxima da placa pelo nome (2.5GbE, Gigabit); null se não dá para saber
export function cableMaxSpeed(name: string) {
  if (/2\.5\s?G/i.test(name)) return 2500
  if (/5\s?GbE/i.test(name)) return 5000
  if (/10\s?G(bE|igabit)/i.test(name)) return 10000
  if (/gigabit|GbE|\b1G\b/i.test(name)) return 1000
  return null
}

// Cor do ping: verde até 40 ms, amarelo até 100, vermelho acima ou sem resposta
export function pingColor(ms: number | null) {
  if (ms === null) return 'rgb(255 255 255 / 0.35)'
  if (ms < 0 || ms > 100) return '#F87171'
  return ms > 40 ? '#FBBF24' : '#34D399'
}
