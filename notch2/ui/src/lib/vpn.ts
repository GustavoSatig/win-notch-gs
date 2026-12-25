// Conexões › VPNs (partes 2 e 3: tela com todas as conexões e liga/desliga do OpenVPN): o que o host manda na mensagem vpn e os textos da tela.
// Contrato: CONTRATOS.md §2.4. O host manda o nome e o estado de cada cliente (FortiClient, OpenVPN...) e de cada conexão salva dele: servidor, usuário e chave nunca.
// O nome só vai para a tela do PC: nunca para log, disco, celular nem espelho (e a tela troca por "Conexão N" enquanto o celular vê a tela).

export type VpnKind = 'wireguard' | 'openvpn' | 'cisco' | 'globalprotect' | 'fortinet' | 'networkmanager' | 'other'
export type VpnState = 'on' | 'off' | 'connecting' | 'disconnecting'
/** Estado de uma conexão: `unknown` = o cliente está ligado mas o notch não sabe qual das conexões é */
export type VpnConnState = VpnState | 'unknown'
/** Tipo de uma conexão: perfil do OpenVPN, SSL VPN ou IPsec do FortiClient, ou do NetworkManager (Linux, parte 6) */
export type VpnConnType = 'ovpn' | 'ssl' | 'ipsec' | 'nm'
/** Falha da última ação sobre a conexão (dura ~15 s) */
export type VpnConnError = 'timeout' | 'waitingApp' | 'failed' | 'appMissing' | 'pickFailed'
/** Por que o host não lê VPN: `noManager` = sem NetworkManager (Linux), `error` = a leitura falhou */
export type VpnReason = 'noManager' | 'error'

export interface VpnItem {
  /** id opaco (`v1`, `v2`...): o mesmo enquanto o host roda; só vale o da última lista */
  id: string
  /** nome mostrado (até 60 caracteres, sem controle): só para a tela */
  name: string
  kind: VpnKind
  state: VpnState
  /** `app` = o notch abre o app do cliente (FortiClient); `toggle` = o notch liga e desliga as conexões (OpenVPN, pelo OpenVPN GUI); `none` = só mostra */
  control: 'none' | 'app' | 'toggle'
  /** última falha do item: ainda não existe (sempre null) */
  error: null
  /** só no OpenVPN: quantos perfis distintos existem (nomes de .ovpn, como o OpenVPN GUI lista) */
  profiles?: number
  /** placas do cliente em Up (0 a 9) */
  active?: number
  /** só no OpenVPN: placas ligadas cujo perfil o notch não sabe qual é ("ligada fora do notch"); ausente = 0 */
  untracked?: number
}

/** Uma conexão salva de um cliente (perfil do OpenVPN, SSL VPN ou IPsec do FortiClient) */
export interface VpnConnection {
  /** id opaco (`c1`, `c2`...): o mesmo enquanto o host roda; só vale o da última lista */
  id: string
  /** id do cliente (`VpnItem.id`) a que ela pertence */
  client: string
  /** nome mostrado (até 60 caracteres, sem controle): só para a tela */
  name: string
  type: VpnConnType
  state: VpnConnState
  error: VpnConnError | null
  /** é a última conexão usada do cliente (ganha o selo "última" e vem primeiro entre as desligadas) */
  last?: true
}

export interface VpnInfo {
  /** o host consegue ler as VPNs aqui (false = falhou ou não há gerenciador) */
  available: boolean
  reason: VpnReason | null
  items: VpnItem[]
  connections: VpnConnection[]
}

export const EMPTY_VPN: VpnInfo = { available: false, reason: null, items: [], connections: [] }

const KINDS: readonly string[] = ['wireguard', 'openvpn', 'cisco', 'globalprotect', 'fortinet', 'networkmanager', 'other']
const STATES: readonly string[] = ['on', 'off', 'connecting', 'disconnecting']
const REASONS: readonly string[] = ['noManager', 'error']
const CONN_STATES: readonly string[] = ['on', 'off', 'connecting', 'disconnecting', 'unknown']
const CONN_TYPES: readonly string[] = ['ovpn', 'ssl', 'ipsec', 'nm']
const CONN_ERRORS: readonly string[] = ['timeout', 'waitingApp', 'failed', 'appMissing', 'pickFailed']
const ID_PATTERN = /^v\d{1,4}$/
const CONN_ID_PATTERN = /^c\d{1,4}$/
const NAME_MAX = 60
const MAX_ITEMS = 20
const MAX_CONN_CLIENT = 40
const MAX_CONN_TOTAL = 60
const PROFILES_MAX = 999
const ACTIVE_MAX = 9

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
/** Aviso da tela enquanto o celular vê a tela do PC (os nomes ficam escondidos) */
export const VPN_MASKED_TEXT = 'Nomes ocultos enquanto o celular vê a tela'
/** Cliente instalado sem nenhuma conexão salva */
export const VPN_NO_CONNECTIONS_TEXT = 'Nenhuma conexão salva.'
/** Dica dos botões de um cliente que já está atendendo um pedido (o host faz um por vez) */
export const VPN_BUSY_HINT = 'Espere a outra terminar'
/** Dica do botão que abre o app do FortiClient */
export const VPN_OPEN_APP_HINT = 'Abre o app do FortiClient para conectar'

/** Nome seguro para a tela: texto, sem caractere de controle, sem espaço nas pontas, até 60 caracteres */
function cleanName(value: unknown): string {
  if (typeof value !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim()
  return text.length > NAME_MAX ? text.slice(0, NAME_MAX).trimEnd() : text
}

/** Mensagem do host -> estado limpo. O que vier fora do contrato é descartado (item ou conexão com id ou nome inválido some; tipo e estado desconhecidos viram `other` e `off`) */
export function parseVpnMessage(raw: { available?: unknown; reason?: unknown; items?: unknown; connections?: unknown }): VpnInfo {
  const reason = typeof raw.reason === 'string' && REASONS.includes(raw.reason) ? (raw.reason as VpnReason) : null
  if (raw.available !== true) return { available: false, reason, items: [], connections: [] }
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
    const item: VpnItem = { id: e.id, name, kind, state, control: e.control === 'app' ? 'app' : e.control === 'toggle' ? 'toggle' : 'none', error: null }
    if (kind === 'openvpn' && typeof e.profiles === 'number' && Number.isInteger(e.profiles) && e.profiles >= 0) item.profiles = Math.min(e.profiles, PROFILES_MAX)
    if (typeof e.active === 'number' && Number.isInteger(e.active) && e.active >= 0) item.active = Math.min(e.active, ACTIVE_MAX)
    if (kind === 'openvpn' && typeof e.untracked === 'number' && Number.isInteger(e.untracked) && e.untracked > 0) item.untracked = Math.min(e.untracked, ACTIVE_MAX)
    items.push(item)
  }
  const clients = new Set(items.map((i) => i.id))
  const perClient = new Map<string, number>()
  const connections: VpnConnection[] = []
  for (const entry of Array.isArray(raw.connections) ? raw.connections : []) {
    if (connections.length >= MAX_CONN_TOTAL) break
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const name = cleanName(e.name)
    if (typeof e.id !== 'string' || !CONN_ID_PATTERN.test(e.id) || !name) continue
    if (typeof e.client !== 'string' || !clients.has(e.client)) continue
    if (typeof e.type !== 'string' || !CONN_TYPES.includes(e.type)) continue
    const count = perClient.get(e.client) ?? 0
    if (count >= MAX_CONN_CLIENT) continue
    perClient.set(e.client, count + 1)
    const state: VpnConnState = typeof e.state === 'string' && CONN_STATES.includes(e.state) ? (e.state as VpnConnState) : 'off'
    const error: VpnConnError | null = typeof e.error === 'string' && CONN_ERRORS.includes(e.error) ? (e.error as VpnConnError) : null
    const conn: VpnConnection = { id: e.id, client: e.client, name, type: e.type as VpnConnType, state, error }
    if (e.last === true) conn.last = true
    connections.push(conn)
  }
  return { available: true, reason: null, items, connections }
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

/** Segunda palavra da pílula "VPN": `Desligada`, o nome da única ligada (o perfil, se o notch sabe qual é) ou `N ligadas` */
export function vpnPillDetail(items: VpnItem[], connections: VpnConnection[] = []): string {
  if (items.some((i) => i.state === 'connecting')) return 'Conectando…'
  const active = items.filter(isActive)
  if (active.length === 0) return 'Desligada'
  if (active.length === 1) {
    const on = connections.filter((c) => c.client === active[0].id && (c.state === 'on' || c.state === 'disconnecting'))
    return on.length === 1 ? on[0].name : active[0].name
  }
  return `${active.length} ligadas`
}

/** Texto da contagem de VPNs ligadas (cadeado do dock, aviso do Modo Jogo): "VPN ligada" ou "N VPNs ligadas"; vazio sem nenhuma */
export function vpnCountText(count: number): string {
  if (!Number.isInteger(count) || count < 1) return ''
  return count === 1 ? 'VPN ligada' : `${count} VPNs ligadas`
}

/** Por que o host avisou: o Modo Jogo ligou com VPN ligada (`game`, o aviso de sempre) ou uma VPN que estava ligada caiu sem a pessoa pedir (`dropped`) */
export type VpnNoticeReason = 'game' | 'dropped'

/** Aviso do host (mensagem `vpnNotice`): quantas VPNs e quais clientes (rótulos como FortiClient e OpenVPN; nunca perfil nem túnel). No Modo Jogo = ligadas; em `dropped` = as que caíram */
export interface VpnNotice {
  count: number
  names: string[]
  reason: VpnNoticeReason
}

/** Quantos rótulos de cliente o aviso leva */
export const VPN_NOTICE_NAMES_MAX = 3
/** Quanto tempo o cartão do Modo Jogo fica na tela */
export const VPN_NOTICE_CARD_MS = 6000
/** Primeira linha do aviso do Modo Jogo */
export const VPN_NOTICE_TITLE = 'VPN ligada: o ping pode subir'
/** Primeira linha do aviso de queda (cartão e sino) */
export const VPN_DROPPED_TITLE = 'A VPN caiu'
/** Título da linha no sino: o aviso do Modo Jogo e o de queda têm ids próprios, para um não apagar o outro */
export const VPN_BELL_GAME = { id: 'vpn-game', title: 'VPN ligada no Modo Jogo' } as const
export const VPN_BELL_DROPPED = { id: 'vpn-dropped', title: VPN_DROPPED_TITLE } as const

/** Primeira linha do cartão conforme o motivo */
export function vpnNoticeTitle(notice: VpnNotice): string {
  return notice.reason === 'dropped' ? VPN_DROPPED_TITLE : VPN_NOTICE_TITLE
}

/** Id e título da linha no sino conforme o motivo */
export function vpnNoticeBell(notice: VpnNotice): { id: string; title: string } {
  return notice.reason === 'dropped' ? VPN_BELL_DROPPED : VPN_BELL_GAME
}

/**
 * Mensagem `vpnNotice` do host -> aviso. Lixo vira null: contagem fora de 1 a 99 não avisa; rótulo só entra se for texto curto de uma linha
 * (sem controle, até 24 caracteres, no máximo 3), então nome comprido de perfil ou túnel nunca passa por engano
 */
export function parseVpnNotice(raw: { count?: unknown; names?: unknown; reason?: unknown }): VpnNotice | null {
  const count = raw.count
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 99) return null
  const names: string[] = []
  if (Array.isArray(raw.names)) {
    for (const name of raw.names) {
      if (names.length >= VPN_NOTICE_NAMES_MAX) break
      if (typeof name !== 'string') continue
      const clean = name.replace(/\p{Cc}/gu, '').trim()
      if (clean && clean.length <= 24 && !names.includes(clean)) names.push(clean)
    }
  }
  // `reason` ausente ou diferente de 'dropped' = o aviso do Modo Jogo, como sempre
  return { count, names, reason: raw.reason === 'dropped' ? 'dropped' : 'game' }
}

/** Segunda linha do aviso: os clientes ("FortiClient, OpenVPN") ou, sem eles, só a contagem ("2 VPNs ligadas"; na queda, "2 VPNs") */
export function vpnNoticeDetail(notice: VpnNotice): string {
  if (notice.names.length > 0) return notice.names.join(', ')
  if (notice.reason === 'dropped') return notice.count === 1 ? '1 VPN' : `${notice.count} VPNs`
  return vpnCountText(notice.count)
}

/** Troca os nomes por "Conexão 1…N" (a tela e a pílula enquanto o celular vê a tela do PC). Clientes de nome fixo (FortiClient, OpenVPN, Cisco...) ficam; o nome de um túnel (WireGuard, Wintun) e o de cada conexão não */
export function maskNames(info: VpnInfo): VpnInfo {
  let n = 0
  const next = () => `Conexão ${++n}`
  const items = info.items.map((i) => (i.kind === 'wireguard' && i.name !== 'NordVPN') || i.kind === 'other' ? { ...i, name: next() } : i)
  const connections = info.connections.map((c) => ({ ...c, name: next() }))
  return { ...info, items, connections }
}

/** Texto sem maiúscula nem acento (para a busca) */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** A busca da tela: o texto digitado (sem diferença de maiúscula e acento) dentro do nome. Busca vazia = tudo */
export function filterConnections(connections: VpnConnection[], query: string): VpnConnection[] {
  const needle = foldText(query.trim())
  if (!needle) return connections
  return connections.filter((c) => foldText(c.name).includes(needle))
}

/** Ordem da tela: ligadas e trocando de estado primeiro, depois a última usada, depois por nome */
export function sortConnections(connections: VpnConnection[]): VpnConnection[] {
  const rank = (c: VpnConnection) => (c.state === 'on' || c.state === 'connecting' || c.state === 'disconnecting' || c.state === 'unknown' ? 0 : 1)
  return [...connections].sort((a, b) => rank(a) - rank(b) || Number(b.last === true) - Number(a.last === true) || a.name.localeCompare(b.name, 'pt-BR'))
}

const CONN_STATE_LABEL: Record<VpnConnState, string> = {
  on: 'Conectada',
  off: 'Desconectada',
  connecting: 'Conectando…',
  disconnecting: 'Desconectando…',
  unknown: 'Uma delas está ligada (veja no app)',
}

const CONN_TYPE_LABEL: Record<VpnConnType, string> = { ovpn: '', ssl: 'SSL', ipsec: 'IPsec', nm: 'Sistema' }

const CONN_ERROR_TEXT: Record<VpnConnError, string> = {
  timeout: 'Sem resposta; tente de novo.',
  waitingApp: 'Esperando a janela do app.',
  failed: 'Não deu certo; tente de novo.',
  appMissing: 'O app da VPN não foi encontrado.',
  pickFailed: 'Abri o FortiClient; escolha a conexão lá.',
}

export interface ConnectionView {
  /** frase curta do estado ("Conectada") */
  label: string
  /** subtítulo da linha: `<tipo> · <estado>` (o OpenVPN não tem tipo) */
  subtitle: string
  /** tipo mostrado (SSL, IPsec...) ou vazio */
  typeLabel: string
  on: boolean
  /** estado que o notch não sabe dizer qual conexão é */
  unknown: boolean
  /** trocando de estado */
  busy: boolean
  /** texto da falha, ou null */
  error: string | null
  /** é a última conexão usada do cliente (selo "última") */
  last: boolean
}

/** Conexão -> textos da linha */
export function describeConnection(conn: VpnConnection): ConnectionView {
  const label = CONN_STATE_LABEL[conn.state]
  const typeLabel = CONN_TYPE_LABEL[conn.type]
  return {
    label,
    subtitle: typeLabel ? `${typeLabel} · ${label}` : label,
    typeLabel,
    on: conn.state === 'on' || conn.state === 'disconnecting',
    unknown: conn.state === 'unknown',
    busy: conn.state === 'connecting' || conn.state === 'disconnecting',
    error: conn.error ? CONN_ERROR_TEXT[conn.error] : null,
    last: conn.last === true,
  }
}

/** Texto do resumo do cabeçalho da tela: "2 ligadas" / "Nenhuma ligada" */
export function vpnSummary(items: VpnItem[]): string {
  const count = activeVpnCount(items)
  return count === 0 ? 'Nenhuma ligada' : count === 1 ? '1 ligada' : `${count} ligadas`
}

/** Falha que pede "Tentar de novo" na linha (o pedido não chegou a ligar) */
export function canRetry(conn: VpnConnection): boolean {
  return conn.state === 'off' && conn.error !== null && conn.error !== 'appMissing'
}

/** Resumo do cliente com liga/desliga no cabeçalho do grupo: "1 ligada · 1 fora do notch" (vazio se nada está ligado) */
export function clientStatus(item: VpnItem, connections: VpnConnection[]): string {
  const on = connections.filter((c) => c.state === 'on' || c.state === 'disconnecting').length
  const loose = item.untracked ?? 0
  const parts: string[] = []
  if (on > 0) parts.push(on === 1 ? '1 ligada' : `${on} ligadas`)
  if (loose > 0) parts.push(`${loose} fora do notch`)
  return parts.join(' · ')
}

/** O cliente está atendendo um pedido (ligando ou desligando): o host faz um por vez, então os outros botões ficam desativados */
export function clientBusy(item: VpnItem, connections: VpnConnection[]): boolean {
  return item.state === 'connecting' || item.state === 'disconnecting' || connections.some((c) => c.state === 'connecting' || c.state === 'disconnecting')
}

/** Texto do estado "Conectando…" com os segundos desde o pedido ("Conectando… 12 s") */
export function connectingText(seconds: number): string {
  return seconds > 0 ? `Conectando… ${seconds} s` : 'Conectando…'
}
