// Conexões › VPNs (parte 1: só ver): o que o host manda na mensagem vpn e os textos da lista.
// Contrato: CONTRATOS.md §2.4. O host só manda nome e estado de cada VPN (e, no OpenVPN, quantos perfis existem): servidor, usuário e chave nunca.
// O nome só vai para a tela do PC: nunca para log, disco, celular nem espelho.

export type VpnKind = 'wireguard' | 'openvpn' | 'cisco' | 'globalprotect' | 'fortinet' | 'networkmanager' | 'other'
export type VpnState = 'on' | 'off' | 'connecting' | 'disconnecting'
/** Por que o host não lê VPN: `noManager` = sem NetworkManager (Linux), `error` = a leitura falhou */
export type VpnReason = 'noManager' | 'error'

export interface VpnItem {
  /** id opaco (`v1`, `v2`...): o mesmo enquanto o host roda; só vale o da última lista */
  id: string
  /** nome mostrado (até 60 caracteres, sem controle): só para a tela */
  name: string
  kind: VpnKind
  state: VpnState
  /** o notch só mostra: ligar e desligar é pelo app da VPN (a parte 2 do plano abre o liga/desliga do OpenVPN) */
  control: 'none'
  /** última falha do item: ainda não existe (sempre null) */
  error: null
  /** só no OpenVPN: quantos perfis existem nas pastas de configuração (contagem de subpastas, nunca nomes) */
  profiles?: number
}

export interface VpnInfo {
  /** o host consegue ler as VPNs aqui (false = falhou ou não há gerenciador) */
  available: boolean
  reason: VpnReason | null
  items: VpnItem[]
}

export const EMPTY_VPN: VpnInfo = { available: false, reason: null, items: [] }

const KINDS: readonly string[] = ['wireguard', 'openvpn', 'cisco', 'globalprotect', 'fortinet', 'networkmanager', 'other']
const STATES: readonly string[] = ['on', 'off', 'connecting', 'disconnecting']
const REASONS: readonly string[] = ['noManager', 'error']
const ID_PATTERN = /^v\d{1,4}$/
const NAME_MAX = 60
const MAX_ITEMS = 20
const PROFILES_MAX = 999

/** Rótulo do tipo de cliente (aparece no subtítulo quando é diferente do nome) */
export const VPN_KIND_LABEL: Record<VpnKind, string> = {
  wireguard: 'WireGuard',
  openvpn: 'OpenVPN',
  cisco: 'Cisco',
  globalprotect: 'GlobalProtect',
  fortinet: 'FortiClient',
  networkmanager: 'Sistema',
  other: 'Túnel',
}

/** Dica de toda linha só de leitura */
export const VPN_READ_ONLY_HINT = 'Controle pelo app da VPN'
/** Lista vazia */
export const VPN_EMPTY_TEXT = 'Nenhuma VPN neste computador.'

/** Nome seguro para a tela: texto, sem caractere de controle, sem espaço nas pontas, até 60 caracteres */
function cleanName(value: unknown): string {
  if (typeof value !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim()
  return text.length > NAME_MAX ? text.slice(0, NAME_MAX).trimEnd() : text
}

/** Mensagem do host -> estado limpo. O que vier fora do contrato é descartado (item com id ou nome inválido some; tipo e estado desconhecidos viram `other` e `off`) */
export function parseVpnMessage(raw: { available?: unknown; reason?: unknown; items?: unknown }): VpnInfo {
  const reason = typeof raw.reason === 'string' && REASONS.includes(raw.reason) ? (raw.reason as VpnReason) : null
  if (raw.available !== true) return { available: false, reason, items: [] }
  const list = Array.isArray(raw.items) ? raw.items : []
  const items: VpnItem[] = []
  for (const entry of list) {
    if (items.length >= MAX_ITEMS) break
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const name = cleanName(e.name)
    if (typeof e.id !== 'string' || !ID_PATTERN.test(e.id) || !name) continue
    const kind: VpnKind = typeof e.kind === 'string' && KINDS.includes(e.kind) ? (e.kind as VpnKind) : 'other'
    const state: VpnState = typeof e.state === 'string' && STATES.includes(e.state) ? (e.state as VpnState) : 'off'
    const item: VpnItem = { id: e.id, name, kind, state, control: 'none', error: null }
    if (kind === 'openvpn' && typeof e.profiles === 'number' && Number.isInteger(e.profiles) && e.profiles >= 0) item.profiles = Math.min(e.profiles, PROFILES_MAX)
    items.push(item)
  }
  return { available: true, reason: null, items }
}

const STATE_LABEL: Record<VpnState, string> = {
  on: 'Conectada',
  off: 'Desconectada',
  connecting: 'Conectando…',
  disconnecting: 'Desconectando…',
}

export interface VpnView {
  /** frase curta do estado ("Conectada") */
  label: string
  /** subtítulo da linha: `<tipo> · <N perfis> · <estado>` (o tipo só aparece se for diferente do nome) */
  subtitle: string
  /** dica da linha (a mesma de toda linha só de leitura) */
  hint: string
  on: boolean
  /** trocando de estado (conectando ou desconectando) */
  busy: boolean
}

/** "1 perfil" / "N perfis" */
export function profilesText(count: number): string {
  return count === 1 ? '1 perfil' : `${count} perfis`
}

/** Ligada (desconectando ainda conta como ligada até a placa cair) */
const isActive = (item: VpnItem): boolean => item.state === 'on' || item.state === 'disconnecting'

/** Item -> textos da linha */
export function describeVpn(item: VpnItem): VpnView {
  const label = STATE_LABEL[item.state]
  const kindLabel = VPN_KIND_LABEL[item.kind]
  const parts: string[] = []
  if (kindLabel.toLowerCase() !== item.name.toLowerCase()) parts.push(kindLabel)
  if (item.kind === 'openvpn' && item.profiles) parts.push(profilesText(item.profiles))
  parts.push(label)
  return { label, subtitle: parts.join(' · '), hint: VPN_READ_ONLY_HINT, on: isActive(item), busy: item.state === 'connecting' || item.state === 'disconnecting' }
}

/** Quantas VPNs estão ligadas */
export function activeVpnCount(items: VpnItem[]): number {
  return items.filter(isActive).length
}

/** Segunda palavra da pílula "VPN": `Desligada`, o nome da única ligada ou `N ligadas` */
export function vpnPillDetail(items: VpnItem[]): string {
  const active = items.filter(isActive)
  if (active.length === 0) return 'Desligada'
  if (active.length === 1) return active[0].name
  return `${active.length} ligadas`
}
