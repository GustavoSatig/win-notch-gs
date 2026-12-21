// @ts-check
'use strict'
// VPNs pelo NetworkManager (D-Bus do sistema) e túneis fora dele (wg*, tun*, tap*, ppp*, ipsec*): lista, liga e desliga.
// Formato: ui/src/lib/vpn.ts (mensagem vpn). Contrato: CONTRATOS.md §2.4 e §8. Só lê com a tela de VPNs aberta (vpnWatch).
// Só nome e estado: de cada conexão guarda id, tipo, uuid, service-type e interface-name; `vpn.data`, `vpn.secrets` e o resto
// são descartados na hora e `GetSecrets` nunca é chamado. Senha e OTP quem pede é o agente de segredos do sistema (nm-applet).
// O nome da conexão e o nome do túnel só vão para a tela: nunca para log, disco, celular, espelho nem sino.

const os = require('node:os')

const NM = 'org.freedesktop.NetworkManager'
const NM_PATH = '/org/freedesktop/NetworkManager'
const SETTINGS = 'org.freedesktop.NetworkManager.Settings'
const SETTINGS_PATH = '/org/freedesktop/NetworkManager/Settings'
const CONNECTION = 'org.freedesktop.NetworkManager.Settings.Connection'
const ACTIVE = 'org.freedesktop.NetworkManager.Connection.Active'
const ACTIVE_NS = '/org/freedesktop/NetworkManager/ActiveConnection'
const PROPS = 'org.freedesktop.DBus.Properties'

// Estado de uma conexão ativa (NMActiveConnectionState)
const ACTIVE_CONNECTING = 1
const ACTIVE_ACTIVATED = 2
const ACTIVE_DEACTIVATING = 3
const ACTIVE_DEACTIVATED = 4

const DEFAULT_TIMING = {
  debounceMs: 250, // junta rajadas de sinais do NetworkManager
  pollMs: 10000, // reserva com a tela aberta (sinal perdido)
  pendingMs: 1000, // confere o pedido em andamento
  listMs: 60000, // relê as conexões salvas (também nos sinais NewConnection e ConnectionRemoved)
  connectMs: 45000, // prazo para ligar
  disconnectMs: 15000, // prazo para desligar
  errorMs: 15000, // quanto tempo a falha fica na conexão
  graceMs: 2500, // depois do pedido, quanto esperar a conexão aparecer entre as ativas
  summaryMs: 30000, // validade da contagem do dock
}

const MAX_ITEMS = 20
const MAX_CONN = 40
const NAME_MAX = 60
const LABEL_MAX = 24
const MAX_NOTICE_NAMES = 3
const ID_CONN = /^c\d{1,4}$/
const ID_ITEM = /^v\d{1,4}$/
const TUNNEL_NAME = /^(wg|tun|tap|ppp|ipsec)/
const GENERIC_TUNNEL = /^(tun|tap|ppp|ipsec)/

/** @typedef {{ path: string, name: string, uuid: string, type: 'vpn' | 'wireguard', service: string, iface: string }} NmConn */
/** @typedef {{ path: string, type: 'vpn' | 'wireguard', state: number, conn: string, uuid: string }} NmActive */
/** @typedef {'on' | 'off' | 'connecting' | 'disconnecting'} State */

/** Nome seguro para a tela: sem controle, sem espaço nas pontas, até 60 caracteres @param {unknown} value */
function cleanName(value) {
  if (typeof value !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim()
  return text.length > NAME_MAX ? text.slice(0, NAME_MAX).trimEnd() : text
}

/** Rótulo do tipo de VPN (só rótulo, nunca nome de conexão): pelo service-type do NetworkManager ou pelo tipo `wireguard` @param {string} serviceType @param {string} [type] */
function kindLabelOf(serviceType, type = 'vpn') {
  if (type === 'wireguard') return 'WireGuard'
  const s = String(serviceType || '').toLowerCase().replace(/^org\.freedesktop\.networkmanager\./, '')
  if (s === 'openvpn') return 'OpenVPN'
  if (s === 'openconnect') return 'OpenConnect'
  if (s === 'vpnc') return 'Cisco'
  if (s === 'fortisslvpn') return 'FortiClient'
  if (s === 'wireguard') return 'WireGuard'
  if (['l2tp', 'strongswan', 'libreswan', 'pptp', 'sstp'].includes(s)) return 'IPsec/L2TP'
  return 'VPN'
}

/**
 * Motivo da queda (NMActiveConnectionStateReason) -> falha mostrada na conexão.
 * 6 (tempo esgotado) e 7 (serviço não subiu) = timeout; 5, 8, 9 (sem segredos) e 10 (login falhou) = failed; o resto (usuário desligou, serviço parou...) = nada.
 * @param {number} reason @returns {'timeout' | 'failed' | null}
 */
function errorFromReason(reason) {
  if (reason === 6 || reason === 7) return 'timeout'
  if (reason === 5 || reason === 8 || reason === 9 || reason === 10) return 'failed'
  return null
}

/** Reconhece o erro de permissão do NetworkManager @param {any} e */
function isPermissionDenied(e) {
  return /PermissionDenied/.test(String((e && (e.type || e.name)) || '') + ' ' + String((e && e.message) || ''))
}

/**
 * Túneis fora do NetworkManager: wg*, tun*, tap*, ppp*, ipsec* (o tailscale0 fica de fora).
 * `hidden.names` = interfaces que o NetworkManager já mostra (WireGuard ativa); `hidden.generic` = há VPN `vpn` ativa no NM, que esconde tun/tap/ppp/ipsec.
 * @param {Record<string, any>} ifaces os.networkInterfaces() @param {{ names?: Set<string>, generic?: boolean }} [hidden]
 * @returns {{ name: string, wireguard: boolean }[]}
 */
function tunnelInterfaces(ifaces, hidden = {}) {
  /** @type {{ name: string, wireguard: boolean }[]} */
  const out = []
  for (const name of Object.keys(ifaces || {}).sort()) {
    if (!TUNNEL_NAME.test(name)) continue
    if (hidden.names && hidden.names.has(name)) continue
    if (hidden.generic && GENERIC_TUNNEL.test(name)) continue
    out.push({ name, wireguard: name.startsWith('wg') })
  }
  return out
}

/** Estado de uma conexão pelas ativas dela (a mais "ligada" vence) @param {NmActive[]} list @returns {State} */
function stateOf(list) {
  let best = 'off'
  for (const a of list) {
    if (a.state === ACTIVE_ACTIVATED) return 'on'
    if (a.state === ACTIVE_CONNECTING) best = 'connecting'
    else if (a.state === ACTIVE_DEACTIVATING && best === 'off') best = 'disconnecting'
  }
  return /** @type {State} */ (best)
}

/**
 * Monta a lista da mensagem vpn: um cliente `networkmanager` (control toggle) com as conexões `vpn` e `wireguard` salvas, mais um item
 * sem controle por túnel fora do NetworkManager.
 * @param {NmConn[]} conns @param {NmActive[]} actives @param {Record<string, any>} ifaces
 * @param {{ itemId?: (key: string) => string, connId?: (key: string) => string, errors?: Map<string, string>, overrides?: Map<string, State> }} [ctx]
 */
function vpnItemsFrom(conns, actives, ifaces, ctx = {}) {
  let ni = 0
  let nc = 0
  /** @type {Map<string, string>} */ const itemKeys = new Map()
  /** @type {Map<string, string>} */ const connKeys = new Map()
  const itemId = ctx.itemId || ((/** @type {string} */ k) => { if (!itemKeys.has(k)) itemKeys.set(k, `v${++ni}`); return /** @type {string} */ (itemKeys.get(k)) })
  const connId = ctx.connId || ((/** @type {string} */ k) => { if (!connKeys.has(k)) connKeys.set(k, `c${++nc}`); return /** @type {string} */ (connKeys.get(k)) })
  const errors = ctx.errors || new Map()
  const overrides = ctx.overrides || new Map()

  /** @type {Map<string, NmActive[]>} */ const byPath = new Map()
  for (const a of actives) {
    const list = byPath.get(a.conn) || []
    list.push(a)
    byPath.set(a.conn, list)
  }
  const sorted = conns.slice().sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0).slice(0, MAX_CONN)

  /** @type {any[]} */ const items = []
  /** @type {any[]} */ const connections = []
  /** @type {string[]} */ const onLabels = []
  const hiddenNames = new Set()
  let hideGeneric = false
  let onCount = 0

  const clientId = sorted.length ? itemId('nm') : ''
  for (const c of sorted) {
    const mine = byPath.get(c.path) || actives.filter((a) => c.uuid && a.uuid === c.uuid)
    let state = stateOf(mine)
    const override = overrides.get(c.uuid || c.path)
    if (override && ((state === 'off' && override === 'connecting') || (state === 'on' && override === 'disconnecting'))) state = override
    if (state === 'on') { onCount++; onLabels.push(kindLabelOf(c.service, c.type)) }
    if (state !== 'off') {
      if (c.type === 'wireguard' && c.iface) hiddenNames.add(c.iface)
      if (c.type === 'vpn') hideGeneric = true
    }
    connections.push({ id: connId(c.uuid || c.path), client: clientId, name: c.name, type: 'nm', state, error: errors.get(c.uuid || c.path) || null })
  }
  if (sorted.length) {
    const anyConnecting = connections.some((c) => c.state === 'connecting')
    const anyDisconnecting = connections.some((c) => c.state === 'disconnecting')
    const state = onCount > 0 ? 'on' : anyConnecting ? 'connecting' : anyDisconnecting ? 'disconnecting' : 'off'
    items.push({ id: clientId, name: 'NetworkManager', kind: 'networkmanager', state, control: 'toggle', error: null, active: Math.min(onCount, 9) })
  }
  // O NetworkManager também mostra ativas que ainda não estão na lista lida: elas escondem o túnel igual
  for (const a of actives) {
    if (a.state === ACTIVE_DEACTIVATED) continue
    if (a.type === 'vpn') hideGeneric = true
  }
  let tunnels = 0
  for (const t of tunnelInterfaces(ifaces, { names: hiddenNames, generic: hideGeneric })) {
    items.push({ id: itemId(`if:${t.name}`), name: `Túnel ${cleanName(t.name)}`, kind: t.wireguard ? 'wireguard' : 'other', state: 'on', control: 'none', error: null })
    onLabels.push(t.wireguard ? 'WireGuard' : 'Túnel')
    tunnels++
  }
  items.sort((a, b) => (a.state === 'on' ? 0 : 1) - (b.state === 'on' ? 0 : 1) || a.name.localeCompare(b.name, 'pt-BR'))
  return { items: items.slice(0, MAX_ITEMS), connections, count: onCount + tunnels, labels: onLabels, shown: sorted }
}

/**
 * @param {{ bus: import('./dbus').Bus, send: (m: object) => void, log: (m: string) => void, interfaces?: () => Record<string, any>,
 *           now?: () => number, timing?: Partial<typeof DEFAULT_TIMING> }} deps
 */
function createVpn({ bus, send, log, interfaces = os.networkInterfaces, now = Date.now, timing = {} }) {
  const T = { ...DEFAULT_TIMING, ...timing }
  let watching = false
  /** @type {(() => void)[]} */ let unsubs = []
  /** @type {NodeJS.Timeout | null} */ let pollTimer = null
  /** @type {NodeJS.Timeout | null} */ let soonTimer = null
  /** @type {NodeJS.Timeout | null} */ let pendingTimer = null
  /** @type {NmConn[]} */ let conns = []
  /** @type {NmActive[]} */ let activeNow = []
  let listAt = 0
  let listDirty = true
  /** @type {string | null} */ let lastJson = null
  /** @type {string | null} */ let lastLog = null
  /** @type {Map<string, string>} */ const itemIds = new Map()
  /** @type {Map<string, string>} */ const connIds = new Map()
  /** última lista: id da conexão -> conexão, e id do cliente */
  /** @type {Map<string, NmConn>} */ let knownConns = new Map()
  let knownClient = ''
  /** @type {Map<string, string>} */ let activeKeys = new Map() // caminho da ativa -> chave (uuid) da conexão
  /** @type {Map<string, { error: string, until: number }>} */ const errors = new Map()
  /** pedido em andamento (um por vez) */
  /** @type {{ action: 'connect' | 'disconnect', key: string, all: boolean, startedAt: number } | null} */
  let pending = null
  let summary = { count: 0, labels: /** @type {string[]} */ ([]), at: 0 }

  /** @param {Map<string, string>} map @param {string} prefix @param {string} key */
  function idFor(map, prefix, key) {
    let id = map.get(key)
    if (!id) { id = `${prefix}${map.size + 1}`; map.set(key, id) }
    return id
  }

  async function readList() {
    const r = await bus.call({ destination: NM, path: SETTINGS_PATH, interface: SETTINGS, member: 'ListConnections' })
    if (!r || !Array.isArray(r[0])) throw new Error('ListConnections')
    /** @type {string[]} */ const paths = r[0].slice(0, 300)
    const all = await Promise.all(paths.map(async (path) => {
      const g = await bus.call({ destination: NM, path, interface: CONNECTION, member: 'GetSettings' })
      const s = g && g[0] && typeof g[0] === 'object' ? g[0] : null
      const c = s && s.connection
      if (!c || (c.type !== 'vpn' && c.type !== 'wireguard')) return null // o resto (Wi-Fi, cabo) e os segredos saem aqui
      const name = cleanName(c.id)
      if (!name) return null
      return /** @type {NmConn} */ ({
        path, name, uuid: typeof c.uuid === 'string' ? c.uuid : '', type: c.type,
        service: s.vpn && typeof s.vpn['service-type'] === 'string' ? s.vpn['service-type'] : '',
        iface: typeof c['interface-name'] === 'string' ? c['interface-name'] : '',
      })
    }))
    conns = /** @type {NmConn[]} */ (all.filter(Boolean))
    listAt = now()
    listDirty = false
  }

  /** @returns {Promise<NmActive[]>} */
  async function readActives() {
    const paths = await bus.getProp(NM, NM_PATH, NM, 'ActiveConnections')
    if (!Array.isArray(paths)) throw new Error('ActiveConnections')
    const all = await Promise.all(paths.slice(0, 100).map(async (path) => {
      const p = await bus.getAll(NM, path, ACTIVE)
      if (!p || (p.Type !== 'vpn' && p.Type !== 'wireguard')) return null
      return /** @type {NmActive} */ ({ path, type: p.Type, state: Number(p.State) || 0, conn: typeof p.Connection === 'string' ? p.Connection : '', uuid: typeof p.Uuid === 'string' ? p.Uuid : '' })
    }))
    return /** @type {NmActive[]} */ (all.filter(Boolean))
  }

  /** Lê tudo e monta a mensagem (sem mandar) */
  async function read() {
    const owner = await bus.nameOwner(NM)
    if (!owner) return { msg: { type: 'vpn', available: false, reason: 'noManager', items: [], connections: [] }, count: 0, labels: /** @type {string[]} */ ([]) }
    try {
      if (listDirty || now() - listAt > T.listMs) await readList()
      let actives = await readActives()
      // ativa de uma conexão que a lista ainda não conhece (acabou de ser criada): relê a lista uma vez
      if (actives.some((a) => !conns.some((c) => c.path === a.conn))) { await readList(); actives = await readActives() }
      activeKeys = new Map()
      for (const a of actives) {
        const c = conns.find((x) => x.path === a.conn)
        if (c) activeKeys.set(a.path, c.uuid || c.path)
      }
      for (const [k, e] of errors) if (e.until <= now()) errors.delete(k)
      /** @type {Map<string, string>} */ const errMap = new Map([...errors].map(([k, e]) => [k, e.error]))
      /** @type {Map<string, State>} */ const overrides = new Map()
      if (pending && !pending.all) overrides.set(pending.key, pending.action === 'connect' ? 'connecting' : 'disconnecting')
      const built = vpnItemsFrom(conns, actives, interfaces(), {
        itemId: (k) => idFor(itemIds, 'v', k),
        connId: (k) => idFor(connIds, 'c', k),
        errors: errMap,
        overrides,
      })
      knownConns = new Map(built.shown.map((c) => [idFor(connIds, 'c', c.uuid || c.path), c]))
      knownClient = built.items.find((i) => i.kind === 'networkmanager')?.id || ''
      activeNow = actives
      return { msg: { type: 'vpn', available: true, reason: null, items: built.items, connections: built.connections }, count: built.count, labels: built.labels }
    } catch (e) {
      return { msg: { type: 'vpn', available: false, reason: 'error', items: [], connections: [] }, count: 0, labels: /** @type {string[]} */ ([]) }
    }
  }
  /** Lê e manda se mudou (force manda mesmo igual) @param {boolean} [force] */
  async function readAndSend(force = false) {
    const r = await read()
    summary = { count: r.count, labels: r.labels, at: now() }
    const json = JSON.stringify(r.msg)
    const m = /** @type {any} */ (r.msg)
    const line = `VPN: ${m.items.length} na lista, ${r.count} ligadas, ${m.connections.length} conexões`
    if (line !== lastLog) { lastLog = line; log(line) }
    if (!force && json === lastJson) return r
    lastJson = json
    send(r.msg)
    return r
  }

  function soon() {
    if (soonTimer) return
    soonTimer = setTimeout(() => { soonTimer = null; if (watching || pending) readAndSend().catch(() => {}) }, T.debounceMs)
  }

  /** @param {boolean} on */
  function setWatch(on) {
    if (on === watching) { if (on) readAndSend(true).catch(() => {}); return }
    watching = on
    if (!on) {
      for (const u of unsubs) u()
      unsubs = []
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
      if (soonTimer) { clearTimeout(soonTimer); soonTimer = null }
      return
    }
    listDirty = true
    unsubs.push(bus.onSignal({ path: NM_PATH, interface: PROPS, member: 'PropertiesChanged', arg0: NM }, () => soon()))
    unsubs.push(bus.onSignal({ pathNamespace: ACTIVE_NS, interface: ACTIVE, member: 'StateChanged' }, onActiveState))
    unsubs.push(bus.onSignal({ path: SETTINGS_PATH, interface: SETTINGS, member: 'NewConnection' }, () => { listDirty = true; soon() }))
    unsubs.push(bus.onSignal({ path: SETTINGS_PATH, interface: SETTINGS, member: 'ConnectionRemoved' }, () => { listDirty = true; soon() }))
    pollTimer = setInterval(() => { readAndSend().catch(() => {}) }, T.pollMs)
    readAndSend(true).catch(() => {})
  }

  /** StateChanged de uma conexão ativa: queda por motivo de falha vira o erro da conexão (some em ~15 s) @param {{ path: string, body: any[] }} msg */
  function onActiveState(msg) {
    const state = Number(msg.body && msg.body[0])
    const reason = Number(msg.body && msg.body[1])
    if (state === ACTIVE_DEACTIVATED) {
      const key = activeKeys.get(msg.path)
      const error = errorFromReason(reason)
      if (key && error) {
        errors.set(key, { error, until: now() + T.errorMs })
        log(`VPN: queda da conexão (motivo ${reason})`)
      }
    }
    soon()
  }

  function startPendingTimer() {
    if (pendingTimer) return
    pendingTimer = setInterval(() => { tickPending().catch(() => {}) }, T.pendingMs)
  }

  function endPending() {
    pending = null
    if (pendingTimer) { clearInterval(pendingTimer); pendingTimer = null }
  }

  async function tickPending() {
    if (!pending) return
    const p = pending
    const r = await readAndSend()
    const elapsed = now() - p.startedAt
    const mine = activeNow.filter((a) => (p.all ? true : activeKeys.get(a.path) === p.key))
    const secs = Math.round(elapsed / 1000)
    if (p.action === 'connect') {
      if (mine.some((a) => a.state === ACTIVE_ACTIVATED)) { log(`VPN: ligar (notch) ok em ${secs}s`); endPending() }
      else if (!mine.some((a) => a.state === ACTIVE_CONNECTING) && elapsed > T.graceMs) {
        if (!errors.has(p.key)) errors.set(p.key, { error: 'failed', until: now() + T.errorMs })
        log('VPN: ligar (notch) erro falhou'); endPending()
      } else if (elapsed > T.connectMs) {
        errors.set(p.key, { error: 'timeout', until: now() + T.errorMs })
        log('VPN: ligar (notch) sem resposta em 45 s'); endPending()
      }
    } else {
      const still = mine.filter((a) => a.state !== ACTIVE_DEACTIVATED)
      if (!still.length) { log('VPN: desligar (notch) ok'); endPending() }
      else if (elapsed > T.disconnectMs) {
        errors.set(p.key, { error: 'timeout', until: now() + T.errorMs })
        log('VPN: desligar (notch) sem resposta'); endPending()
      }
    }
    if (!pending) await readAndSend(true)
    return r
  }

  /** @param {string} reason */
  function ignored(reason) { log(`VPN: pedido ignorado (${reason})`) }

  /** vpnConnect { id }: liga a conexão da última lista (ActivateConnection); quem pede a senha é o agente de segredos do sistema @param {unknown} id */
  async function connect(id) {
    const conn = typeof id === 'string' && ID_CONN.test(id) ? knownConns.get(id) : undefined
    if (!conn) return ignored('id desconhecido')
    if (pending) return ignored('outro em andamento')
    const key = conn.uuid || conn.path
    if (stateOf(activeNow.filter((a) => a.conn === conn.path)) !== 'off') return ignored('já ligada')
    errors.delete(key)
    pending = { action: 'connect', key, all: false, startedAt: now() }
    log('VPN: ligar (notch) pedido')
    await readAndSend(true)
    try {
      await bus.call({ destination: NM, path: NM_PATH, interface: NM, member: 'ActivateConnection', signature: 'ooo', body: [conn.path, '/', '/'] }, { throwErrors: true, timeoutMs: 10000 })
    } catch (e) {
      errors.set(key, { error: 'failed', until: now() + T.errorMs })
      log(`VPN: ligar (notch) erro ${isPermissionDenied(e) ? 'permissão' : 'falhou'}`)
      endPending()
      await readAndSend(true)
      return
    }
    startPendingTimer()
    soon()
  }

  /** Desliga uma ativa pelo caminho @param {string} path */
  async function deactivate(path) {
    await bus.call({ destination: NM, path: NM_PATH, interface: NM, member: 'DeactivateConnection', signature: 'o', body: [path] }, { throwErrors: true, timeoutMs: 10000 })
  }

  /** vpnDisconnect { id }: id de conexão = desliga ela; id do cliente (v<N>) = desliga todas as VPNs do NetworkManager @param {unknown} id */
  async function disconnect(id) {
    const all = typeof id === 'string' && ID_ITEM.test(id) && id === knownClient
    const conn = typeof id === 'string' && ID_CONN.test(id) ? knownConns.get(id) : undefined
    if (!all && !conn) return ignored('id desconhecido')
    if (pending) return ignored('outro em andamento')
    const targets = activeNow.filter((a) => a.state !== ACTIVE_DEACTIVATED && (all || (conn && a.conn === conn.path)))
    if (!targets.length) return ignored('nada ligado')
    const key = all ? '' : /** @type {NmConn} */ (conn).uuid || /** @type {NmConn} */ (conn).path
    pending = { action: 'disconnect', key, all, startedAt: now() }
    log('VPN: desligar (notch) pedido')
    await readAndSend(true)
    let failed = false
    for (const a of targets) {
      try { await deactivate(a.path) } catch (e) { failed = true; log(`VPN: desligar (notch) erro ${isPermissionDenied(e) ? 'permissão' : 'falhou'}`) }
    }
    if (failed) {
      if (key) errors.set(key, { error: 'failed', until: now() + T.errorMs })
      endPending()
      await readAndSend(true)
      return
    }
    startPendingTimer()
    soon()
  }

  /** vpnCancel { id }: conexão em `connecting` (a que o notch está ligando): desliga a ativa dela e encerra a espera @param {unknown} id */
  async function cancel(id) {
    const conn = typeof id === 'string' && ID_CONN.test(id) ? knownConns.get(id) : undefined
    if (!conn) return ignored('id desconhecido')
    const mine = activeNow.filter((a) => a.conn === conn.path && a.state === ACTIVE_CONNECTING)
    if (!mine.length) return ignored('não estava conectando')
    log('VPN: cancelar')
    for (const a of mine) { try { await deactivate(a.path) } catch { /* já caiu */ } }
    errors.delete(conn.uuid || conn.path)
    endPending()
    await readAndSend(true)
  }

  /** Mensagens da interface @param {any} msg */
  async function handle(msg) {
    switch (msg && msg.type) {
      case 'vpnWatch': setWatch(Boolean(msg.on)); break
      case 'vpnConnect': await connect(msg.id); break
      case 'vpnDisconnect': await disconnect(msg.id); break
      case 'vpnCancel': await cancel(msg.id); break
    }
  }

  /** Quantas VPNs estão ligadas (cadeado do dock), sem o Tailscale; relê só se a última leitura tem mais de 30 s */
  async function activeCount() {
    if (now() - summary.at > T.summaryMs) {
      const r = await read()
      summary = { count: r.count, labels: r.labels, at: now() }
    }
    return summary.count
  }

  /** O Modo Jogo acabou de ligar: com VPN ligada o ping pode subir. Só contagem e rótulos de tipo (nunca nome de conexão ou túnel) */
  async function sendGameNotice() {
    const r = await read()
    summary = { count: r.count, labels: r.labels, at: now() }
    if (r.count < 1) return
    /** @type {string[]} */ const names = []
    for (const l of r.labels) if (l && l.length <= LABEL_MAX && !names.includes(l) && names.length < MAX_NOTICE_NAMES) names.push(l)
    send({ type: 'vpnNotice', count: Math.min(r.count, 99), names })
    log(`VPN: aviso do Modo Jogo (${r.count} ligadas)`)
  }

  /** Recarga da interface (ready): para de vigiar e esquece o que mandou */
  function reset() {
    setWatch(false)
    lastJson = null
    lastLog = null
  }

  function stop() {
    setWatch(false)
    endPending()
  }

  return { handle, setWatch, activeCount, sendGameNotice, reset, stop }
}

module.exports = { createVpn, vpnItemsFrom, tunnelInterfaces, kindLabelOf, errorFromReason, cleanName }
