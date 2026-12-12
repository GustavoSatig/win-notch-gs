// Conexões › Celular (Ajustes › Celular): tipos e funções puras do que o host manda na mensagem phone
// Contrato: CONTRATOS.md §2.11 (mensagens) e §9 (ponte HTTP)

export type PhoneReason = 'off' | 'node' | 'starting' | 'error'
export type TailscaleState = 'ok' | 'missing' | 'stopped' | 'error'
export type ServeState = 'ok' | 'missing'

export interface PhoneDevice {
  id: string
  name: string
  createdAt: string
  seenAt: string
}

export interface PhonePairing {
  /** https://<maquina>.<tailnet>.ts.net/#parear=<código>: o código fica no fragmento (fora de log e Referer) */
  url: string
  expiresAt: string
}

export interface PhoneBridgeState {
  tailscale: TailscaleState
  serve: ServeState
  url: string | null
  pairing: PhonePairing | null
  devices: PhoneDevice[]
  /** quantos celulares estão com o notch aberto (espelho): a ponte conta quem consultou nos últimos 30 s */
  mirrorViewers: number
}

export interface PhoneInfo {
  available: boolean
  reason: PhoneReason | null
  state: PhoneBridgeState | null
}

export const EMPTY_PHONE: PhoneInfo = { available: false, reason: 'off', state: null }

/** Comando que o Gustavo roda uma vez, como administrador, para publicar a ponte só na tailnet (nunca Funnel) */
export const SERVE_COMMAND = '& "C:\\Program Files\\Tailscale\\tailscale.exe" serve --bg --https=443 http://127.0.0.1:47630'

const REASONS: PhoneReason[] = ['off', 'node', 'starting', 'error']
const TAILSCALE: TailscaleState[] = ['ok', 'missing', 'stopped', 'error']

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** Mensagem do host -> estado limpo (o que vier fora do formato vira "sem estado") */
export function parsePhoneMessage(raw: { available?: unknown; reason?: unknown; state?: unknown }): PhoneInfo {
  const available = raw.available === true
  const reason = REASONS.includes(raw.reason as PhoneReason) ? (raw.reason as PhoneReason) : null
  const s = raw.state && typeof raw.state === 'object' ? (raw.state as Record<string, unknown>) : null
  if (!available || !s) return { available: false, reason: reason ?? 'starting', state: null }
  const pairingRaw = s.pairing && typeof s.pairing === 'object' ? (s.pairing as Record<string, unknown>) : null
  const pairing: PhonePairing | null =
    pairingRaw && typeof pairingRaw.url === 'string' && /^https:\/\//.test(pairingRaw.url) && typeof pairingRaw.expiresAt === 'string'
      ? { url: pairingRaw.url.slice(0, 400), expiresAt: pairingRaw.expiresAt }
      : null
  const devices = (Array.isArray(s.devices) ? s.devices : [])
    .filter((d): d is Record<string, unknown> => typeof d === 'object' && d !== null && /^[a-f0-9]{16}$/.test(String((d as Record<string, unknown>).id)))
    .slice(0, 5)
    .map((d) => ({ id: String(d.id), name: str(d.name, 40) || 'Celular', createdAt: str(d.createdAt, 40), seenAt: str(d.seenAt, 40) }))
  return {
    available: true,
    reason: null,
    state: {
      tailscale: TAILSCALE.includes(s.tailscale as TailscaleState) ? (s.tailscale as TailscaleState) : 'error',
      serve: s.serve === 'ok' ? 'ok' : 'missing',
      url: typeof s.url === 'string' && /^https:\/\//.test(s.url) ? s.url.slice(0, 200) : null,
      pairing,
      devices,
      mirrorViewers: typeof s.mirrorViewers === 'number' && Number.isInteger(s.mirrorViewers) ? Math.max(0, Math.min(5, s.mirrorViewers)) : 0,
    },
  }
}

/** Frase do estado geral para a página */
export function phoneStatusText(info: PhoneInfo, enabled: boolean): { text: string; tone: 'ok' | 'warn' | 'bad' | 'idle' } {
  if (!enabled) return { text: 'Desligado: nada roda e nenhuma porta é aberta', tone: 'idle' }
  if (!info.available || !info.state) {
    switch (info.reason) {
      case 'node':
        return { text: 'Sem Node.js ou interface do celular nesta máquina', tone: 'bad' }
      case 'error':
        return { text: 'A ponte não abriu (porta 47630 ocupada ou erro): veja o log', tone: 'bad' }
      case 'off':
        return { text: 'Ligando…', tone: 'idle' }
      default:
        return { text: 'Ligando a ponte…', tone: 'idle' }
    }
  }
  const s = info.state
  if (s.tailscale === 'missing') return { text: 'Tailscale não encontrado nesta máquina', tone: 'bad' }
  if (s.tailscale === 'stopped') return { text: 'Tailscale desligado ou sem login', tone: 'warn' }
  if (s.tailscale === 'error') return { text: 'Não consegui ler o Tailscale', tone: 'bad' }
  if (s.serve === 'missing') return { text: 'Falta publicar a ponte na tailnet (um comando, uma vez)', tone: 'warn' }
  return { text: 'Pronto: o celular chega pelo Tailscale', tone: 'ok' }
}

/** Texto da página Celular num PC sem Tailscale (o da empresa): no painel do celular ele aparece como "fora da rede" */
export const NO_TAILSCALE_HINT = 'No painel do celular este PC aparece como "fora da rede". Em PC da empresa, não instale o Tailscale.'

/** Dá para mostrar o QR agora? (ponte de pé, Tailscale e serve ok, endereço conhecido) */
export function canPair(info: PhoneInfo): boolean {
  const s = info.state
  return info.available && !!s && s.tailscale === 'ok' && s.serve === 'ok' && !!s.url
}

/** Segundos que faltam para o código vencer (0 se já venceu ou data inválida) */
export function pairingSecondsLeft(expiresAt: string, now: number): number {
  const t = Date.parse(expiresAt)
  return Number.isFinite(t) ? Math.max(0, Math.ceil((t - now) / 1000)) : 0
}

/** "4:07" */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "visto agora", "visto há 5 min", "visto há 2 h", "visto há 3 dias" */
export function seenText(seenAt: string, now: number): string {
  const t = Date.parse(seenAt)
  if (!Number.isFinite(t)) return ''
  const min = Math.floor((now - t) / 60000)
  if (min < 2) return 'visto agora'
  if (min < 60) return `visto há ${min} min`
  if (min < 48 * 60) return `visto há ${Math.floor(min / 60)} h`
  return `visto há ${Math.floor(min / 1440)} dias`
}
