// Conexões › Celular (Ajustes › Celular): tipos e funções puras do que o host manda na mensagem phone
// Contrato: CONTRATOS.md §2.11 (mensagens) e §9 (ponte HTTP)

export type PhoneReason = 'off' | 'node' | 'starting' | 'error'
export type TailscaleState = 'ok' | 'missing' | 'stopped' | 'error'
export type ServeState = 'ok' | 'missing'

/** Última leitura de bateria do celular (o app manda com ele aberto; `at` é a hora da ponte, em ISO) */
export interface PhoneBattery {
  level: number
  charging: boolean
  at: string
}

/** Aviso (push) do aparelho: on = inscrito · lost = o servidor de push encerrou a inscrição (abrir o app no celular refaz) · off = sem inscrição */
export type PhonePush = 'on' | 'lost' | 'off'

export interface PhoneDevice {
  id: string
  name: string
  createdAt: string
  seenAt: string
  /** Ausente = este aparelho nunca mandou a bateria (iPhone, Firefox, app antigo, ponte reiniciada) */
  battery?: PhoneBattery
  /** Ausente = ponte antiga, que não diz como está o aviso do aparelho */
  push?: PhonePush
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
const PUSH_STATES: PhonePush[] = ['on', 'lost', 'off']

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** Leitura de bateria do host -> { level, charging, at } ou null: só nível inteiro de 0 a 100, charging booleano e hora válida (o resto não entra) */
export function parseBattery(raw: unknown): PhoneBattery | null {
  if (typeof raw !== 'object' || raw === null) return null
  const b = raw as Record<string, unknown>
  if (typeof b.level !== 'number' || !Number.isInteger(b.level) || b.level < 0 || b.level > 100) return null
  if (typeof b.charging !== 'boolean') return null
  if (typeof b.at !== 'string' || !Number.isFinite(Date.parse(b.at))) return null
  return { level: b.level, charging: b.charging, at: b.at.slice(0, 40) }
}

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
    .map((d) => {
      const battery = parseBattery(d.battery)
      const device: PhoneDevice = { id: String(d.id), name: str(d.name, 40) || 'Celular', createdAt: str(d.createdAt, 40), seenAt: str(d.seenAt, 40) }
      if (battery) device.battery = battery
      if (PUSH_STATES.includes(d.push as PhonePush)) device.push = d.push as PhonePush
      return device
    })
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

// ---------- bateria do celular ----------

/** Até aqui a leitura vale como atual; depois disso aparece esmaecida (a leitura é de quando o app esteve aberto) */
export const BATTERY_FRESH_MS = 30 * 60_000
/** Depois disso a leitura some do notch (o número já não diz nada do celular de agora) */
export const BATTERY_HIDE_MS = 24 * 60 * 60_000
/** Relógio do PC e da ponte são o mesmo; uma hora no futuro além disto é leitura estragada e não aparece */
const BATTERY_FUTURE_MS = 5 * 60_000

export type BatteryAge = 'fresh' | 'old' | 'hidden'

/** Idade da leitura em ms (negativa = hora no futuro) ou null com a hora inválida */
function batteryAgeMs(battery: PhoneBattery, now: number): number | null {
  const t = Date.parse(battery.at)
  return Number.isFinite(t) ? now - t : null
}

/** Até 30 min: normal · de 30 min a 24 h: esmaecida · mais de 24 h (ou hora inválida ou do futuro): some */
export function batteryAge(battery: PhoneBattery, now: number): BatteryAge {
  const age = batteryAgeMs(battery, now)
  if (age === null || age < -BATTERY_FUTURE_MS || age > BATTERY_HIDE_MS) return 'hidden'
  return age > BATTERY_FRESH_MS ? 'old' : 'fresh'
}

/** "14:32" no relógio local */
export function batteryClock(at: string): string {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** "há 5 min", "há 3 h", "há 2 dias" */
function agoText(ageMs: number): string {
  const min = Math.max(0, Math.floor(ageMs / 60000))
  if (min < 2) return 'agora'
  if (min < 60) return `há ${min} min`
  if (min < 48 * 60) return `há ${Math.floor(min / 60)} h`
  return `há ${Math.floor(min / 1440)} dias`
}

/** Aparelho cuja leitura entra no notch: a de leitura mais nova entre os que têm uma que ainda aparece */
export function newestBattery(devices: readonly PhoneDevice[], now: number): { device: PhoneDevice; battery: PhoneBattery; age: 'fresh' | 'old' } | null {
  let best: { device: PhoneDevice; battery: PhoneBattery; age: 'fresh' | 'old'; at: number } | null = null
  for (const device of devices) {
    const battery = device.battery
    if (!battery) continue
    const age = batteryAge(battery, now)
    if (age === 'hidden') continue
    const at = Date.parse(battery.at)
    if (!best || at > best.at) best = { device, battery, age, at }
  }
  return best ? { device: best.device, battery: best.battery, age: best.age } : null
}

/** Valor da célula "Celular": "62% · 14:32" */
export function batteryValue(battery: PhoneBattery): string {
  return `${battery.level}% · ${batteryClock(battery.at)}`
}

/** Dica do mouse: "Celular: Pixel · 62% · lido às 14:32 · atualiza com o app aberto" */
export function batteryTip(device: PhoneDevice, battery: PhoneBattery): string {
  return `Celular: ${device.name} · ${battery.level}%${battery.charging ? ' · carregando' : ''} · lido às ${batteryClock(battery.at)} · atualiza com o app aberto`
}

/** Linha do aviso do aparelho em Ajustes › Celular: "avisos ligados" (verde), "avisos desligados" (apagado) ou, em âmbar, "avisos perdidos: abra o app no celular"; null = ponte antiga, sem texto */
export function devicePushLine(device: PhoneDevice): { text: string; tone: 'ok' | 'warn' | 'idle' } | null {
  if (device.push === 'on') return { text: 'avisos ligados', tone: 'ok' }
  if (device.push === 'off') return { text: 'avisos desligados', tone: 'idle' }
  if (device.push === 'lost') return { text: 'avisos perdidos: abra o app no celular', tone: 'warn' }
  return null
}

/** Linha do aparelho em Ajustes › Celular: "visto agora · 62% às 14:32" (+ " · carregando"); de outro dia "62% há 2 dias"; sem leitura, só o "visto" */
export function deviceSeenLine(device: PhoneDevice, now: number): string {
  const seen = seenText(device.seenAt, now)
  const battery = device.battery
  if (!battery) return seen
  const age = batteryAgeMs(battery, now)
  if (age === null || age < -BATTERY_FUTURE_MS) return seen
  const day = new Date(now).toDateString() === new Date(battery.at).toDateString()
  const level = day ? `${battery.level}% às ${batteryClock(battery.at)}` : `${battery.level}% ${agoText(age)}`
  const parts = [seen, level]
  if (battery.charging && age <= BATTERY_FRESH_MS) parts.push('carregando')
  return parts.filter(Boolean).join(' · ')
}
