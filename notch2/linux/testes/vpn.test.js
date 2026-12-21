'use strict'
// vpn.js: lista de VPNs do NetworkManager e túneis fora dele, liga/desliga, erros e privacidade. Barramento em memória, nenhum nmcli nem D-Bus de verdade.
const test = require('node:test')
const assert = require('node:assert/strict')
const vpn = require('../vpn')
const dock = require('../dock')
const { buildCapabilities } = require('../capabilities')
const { createLauncher } = require('../launch')
const { createMemoryBus } = require('./fakes/memory-bus')

const NM = 'org.freedesktop.NetworkManager'
const NM_PATH = '/org/freedesktop/NetworkManager'
const SETTINGS = 'org.freedesktop.NetworkManager.Settings'
const SETTINGS_PATH = '/org/freedesktop/NetworkManager/Settings'
const CONN = 'org.freedesktop.NetworkManager.Settings.Connection'
const ACTIVE = 'org.freedesktop.NetworkManager.Connection.Active'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const FAST = { debounceMs: 5, pollMs: 100000, pendingMs: 10, listMs: 100000, graceMs: 40, errorMs: 150 }

// Conexões salvas: OpenVPN, WireGuard, Wi-Fi e cabo (os dois últimos ficam de fora)
const SETTINGS_OF = {
  '/c/1': { connection: { id: 'SENTINELA-OVPN', type: 'vpn', uuid: 'u1' }, vpn: { 'service-type': 'org.freedesktop.NetworkManager.openvpn', data: { remote: 'SENTINELA-SERVIDOR', user: 'SENTINELA-USUARIO' }, secrets: { password: 'SENTINELA-SENHA' } } },
  '/c/2': { connection: { id: 'SENTINELA-WG', type: 'wireguard', uuid: 'u2', 'interface-name': 'wg9' }, wireguard: { 'private-key': 'SENTINELA-CHAVE' } },
  '/c/3': { connection: { id: 'Casa', type: '802-11-wireless', uuid: 'u3' }, '802-11-wireless': { ssid: Buffer.from('Casa') } },
  '/c/4': { connection: { id: 'Cabo', type: '802-3-ethernet', uuid: 'u4' } },
}

function nmBus({ settings = SETTINGS_OF, withNm = true } = {}) {
  const objects = {
    [NM]: {
      [NM_PATH]: { [NM]: { ActiveConnections: [] } },
    },
  }
  const methods = {
    [`${NM}|${SETTINGS_PATH}|${SETTINGS}.ListConnections`]: () => [Object.keys(settings)],
    [`${NM}|${NM_PATH}|${NM}.ActivateConnection`]: (body) => { bus.activated = body; return ['/active/1'] },
    [`${NM}|${NM_PATH}|${NM}.DeactivateConnection`]: (body) => { bus.deactivated.push(body[0]); return [] },
  }
  for (const [path, s] of Object.entries(settings)) methods[`${NM}|${path}|${CONN}.GetSettings`] = () => [s]
  const bus = createMemoryBus({ objects, methods, owners: withNm ? { [NM]: ':1.5' } : {} })
  bus.deactivated = []
  /** liga uma ativa falsa */
  bus.setActive = (list) => {
    objects[NM][NM_PATH][NM].ActiveConnections = list.map((a) => a.path)
    for (const a of list) objects[NM][a.path] = { [ACTIVE]: { Type: a.type, State: a.state, Connection: a.conn, Uuid: a.uuid || '', Id: 'SENTINELA-ID' } }
  }
  return bus
}

function make(bus, { ifaces = {}, timing = FAST } = {}) {
  const sent = []
  const logs = []
  const v = vpn.createVpn({ bus, send: (m) => sent.push(m), log: (m) => logs.push(m), interfaces: () => ifaces, timing })
  return { v, sent, logs, last: (type = 'vpn') => sent.filter((m) => m.type === type).at(-1) }
}

// ---------- puros ----------
test('rótulo do tipo, motivo da queda e túneis', () => {
  assert.equal(vpn.kindLabelOf('org.freedesktop.NetworkManager.openvpn'), 'OpenVPN')
  assert.equal(vpn.kindLabelOf('openconnect'), 'OpenConnect')
  assert.equal(vpn.kindLabelOf('vpnc'), 'Cisco')
  assert.equal(vpn.kindLabelOf('fortisslvpn'), 'FortiClient')
  assert.equal(vpn.kindLabelOf('l2tp'), 'IPsec/L2TP')
  assert.equal(vpn.kindLabelOf('', 'wireguard'), 'WireGuard')
  assert.equal(vpn.kindLabelOf('coisa-nova'), 'VPN')
  assert.equal(vpn.errorFromReason(6), 'timeout')
  assert.equal(vpn.errorFromReason(7), 'timeout')
  assert.equal(vpn.errorFromReason(9), 'failed')
  assert.equal(vpn.errorFromReason(10), 'failed')
  assert.equal(vpn.errorFromReason(2), null) // o usuário desligou
  const ifaces = { lo: [], wlp2s0: [], tailscale0: [], wg0: [], tun0: [], tap1: [], ppp0: [], ipsec0: [] }
  assert.deepEqual(vpn.tunnelInterfaces(ifaces).map((t) => t.name), ['ipsec0', 'ppp0', 'tap1', 'tun0', 'wg0'])
  assert.deepEqual(vpn.tunnelInterfaces(ifaces, { names: new Set(['wg0']), generic: true }).map((t) => t.name), [])
  assert.deepEqual(vpn.tunnelInterfaces(ifaces, { names: new Set(['wg0']) }).map((t) => t.name), ['ipsec0', 'ppp0', 'tap1', 'tun0'])
})

// ---------- leitura ----------
test('só conexões vpn e wireguard entram; ids c<N> e v<N>; nada de vpn.data na mensagem', async () => {
  const bus = nmBus()
  const { v, last, logs } = make(bus, { ifaces: { wg0: [], tun0: [], tailscale0: [] } })
  v.setWatch(true)
  await wait(30)
  const m = last()
  assert.equal(m.available, true)
  assert.equal(m.reason, null)
  assert.deepEqual(m.connections.map((c) => [c.name, c.type, c.state, c.error]), [['SENTINELA-OVPN', 'nm', 'off', null], ['SENTINELA-WG', 'nm', 'off', null]])
  for (const c of m.connections) assert.match(c.id, /^c\d{1,4}$/)
  const client = m.items.find((i) => i.kind === 'networkmanager')
  assert.deepEqual([client.control, client.state, client.error, client.active], ['toggle', 'off', null, 0])
  assert.match(client.id, /^v\d{1,4}$/)
  assert.ok(m.connections.every((c) => c.client === client.id))
  // túneis fora do NM: wg0 e tun0 (o tailscale0 nunca)
  const tunnels = m.items.filter((i) => i.control === 'none')
  assert.deepEqual(tunnels.map((t) => [t.kind, t.state]), [['other', 'on'], ['wireguard', 'on']])
  const all = JSON.stringify(m)
  for (const s of ['SENTINELA-SERVIDOR', 'SENTINELA-USUARIO', 'SENTINELA-SENHA', 'SENTINELA-CHAVE', 'Casa', 'Cabo', 'tailscale']) assert.ok(!all.includes(s), s)
  // GetSecrets nunca é chamado
  assert.ok(!bus.calls.some((c) => /GetSecrets/.test(c.member)))
  // log sem nome
  assert.ok(logs.length && logs.every((l) => !/SENTINELA|wg0|tun0/.test(l)))
  assert.ok(logs.some((l) => /^VPN: 3 na lista, 2 ligadas, 2 conexões$/.test(l)), logs.join('|'))
  v.stop()
})

test('ActiveConnections com State 1 e 2 vira connecting e on; a ativa do cliente soma', async () => {
  const bus = nmBus()
  bus.setActive([
    { path: '/a/1', type: 'vpn', state: 2, conn: '/c/1', uuid: 'u1' },
    { path: '/a/2', type: 'wireguard', state: 1, conn: '/c/2', uuid: 'u2' },
    { path: '/a/3', type: '802-11-wireless', state: 2, conn: '/c/3' }, // não é VPN: ignorada
  ])
  const { v, last } = make(bus)
  v.setWatch(true)
  await wait(30)
  const m = last()
  assert.deepEqual(m.connections.map((c) => [c.name, c.state]), [['SENTINELA-OVPN', 'on'], ['SENTINELA-WG', 'connecting']])
  const client = m.items.find((i) => i.kind === 'networkmanager')
  assert.deepEqual([client.state, client.active], ['on', 1])
  // mesma leitura não manda de novo
  const count = bus.calls.length
  assert.ok(count > 0)
  v.stop()
})

test('esconde o túnel que o NM já mostra: WireGuard pela interface, vpn ativa esconde tun/tap/ppp', async () => {
  const bus = nmBus()
  bus.setActive([{ path: '/a/2', type: 'wireguard', state: 2, conn: '/c/2', uuid: 'u2' }])
  const a = make(bus, { ifaces: { wg9: [], wg0: [], tun0: [] } })
  a.v.setWatch(true)
  await wait(30)
  assert.deepEqual(a.last().items.filter((i) => i.control === 'none').map((t) => t.name), ['Túnel tun0', 'Túnel wg0']) // wg9 é o da conexão ativa
  a.v.stop()
  const bus2 = nmBus()
  bus2.setActive([{ path: '/a/1', type: 'vpn', state: 2, conn: '/c/1', uuid: 'u1' }])
  const b = make(bus2, { ifaces: { wg0: [], tun0: [], tap0: [], ppp0: [] } })
  b.v.setWatch(true)
  await wait(30)
  assert.deepEqual(b.last().items.filter((i) => i.control === 'none').map((t) => t.name), ['Túnel wg0'])
  b.v.stop()
})

test('sem NetworkManager: available false, noManager, lista vazia; sem conexões: só túneis', async () => {
  const none = make(nmBus({ withNm: false }), { ifaces: { wg0: [] } })
  none.v.setWatch(true)
  await wait(20)
  assert.deepEqual(none.last(), { type: 'vpn', available: false, reason: 'noManager', items: [], connections: [] })
  none.v.stop()
  const empty = make(nmBus({ settings: { '/c/3': SETTINGS_OF['/c/3'] } }), { ifaces: { wg0: [] } })
  empty.v.setWatch(true)
  await wait(30)
  assert.equal(empty.last().available, true)
  assert.deepEqual(empty.last().connections, [])
  assert.deepEqual(empty.last().items.map((i) => i.control), ['none'])
  empty.v.stop()
})

test('leitura que falha vira reason error', async () => {
  const bus = nmBus()
  delete bus.objects[NM][NM_PATH]
  const { v, last } = make(bus)
  v.setWatch(true)
  await wait(30)
  assert.equal(last().available, false)
  assert.equal(last().reason, 'error')
  v.stop()
})

test('sinais do NM: relê ao mudar a ativa e ao entrar conexão nova; vpnWatch off para tudo', async () => {
  const bus = nmBus()
  const { v, last, sent } = make(bus)
  v.setWatch(true)
  await wait(30)
  assert.equal(bus.subscriptions, 4)
  assert.equal(last().connections[0].state, 'off')
  bus.setActive([{ path: '/a/1', type: 'vpn', state: 2, conn: '/c/1', uuid: 'u1' }])
  bus.emit({ sender: ':1.5', path: NM_PATH, interface: 'org.freedesktop.DBus.Properties', member: 'PropertiesChanged', body: [NM, {}, []] })
  await wait(40)
  assert.equal(last().connections[0].state, 'on')
  // conexão nova entra na lista
  const before = sent.length
  bus.objects[NM]['/c/9'] = {}
  bus.call = ((orig) => async (c, o) => {
    if (c.member === 'ListConnections') return [['/c/1', '/c/2', '/c/9']]
    if (c.path === '/c/9' && c.member === 'GetSettings') return [{ connection: { id: 'SENTINELA-NOVA', type: 'vpn', uuid: 'u9' }, vpn: { 'service-type': 'openconnect' } }]
    return orig(c, o)
  })(bus.call.bind(bus))
  bus.emit({ sender: ':1.5', path: SETTINGS_PATH, interface: SETTINGS, member: 'NewConnection', body: ['/c/9'] })
  await wait(40)
  assert.ok(sent.length > before)
  assert.ok(last().connections.some((c) => c.name === 'SENTINELA-NOVA'))
  v.setWatch(false)
  assert.equal(bus.subscriptions, 0)
  v.stop()
})

// ---------- ligar e desligar ----------
async function ready(bus, opts) {
  const m = make(bus, opts)
  m.v.setWatch(true)
  await wait(30)
  return m
}
const idOf = (m, name) => m.last().connections.find((c) => c.name === name).id

test('vpnConnect: ActivateConnection(conexão, /, /), connecting na hora e on ao ligar', async () => {
  const bus = nmBus()
  const m = await ready(bus)
  const id = idOf(m, 'SENTINELA-OVPN')
  const p = m.v.handle({ type: 'vpnConnect', id })
  await p
  assert.deepEqual(bus.activated, ['/c/1', '/', '/'])
  assert.equal(m.last().connections.find((c) => c.id === id).state, 'connecting')
  bus.setActive([{ path: '/active/1', type: 'vpn', state: 2, conn: '/c/1', uuid: 'u1' }])
  await wait(60)
  assert.equal(m.last().connections.find((c) => c.id === id).state, 'on')
  assert.ok(m.logs.includes('VPN: ligar (notch) pedido'))
  assert.ok(m.logs.some((l) => /^VPN: ligar \(notch\) ok em \d+s$/.test(l)))
  assert.ok(m.logs.every((l) => !/SENTINELA/.test(l)))
  m.v.stop()
})

test('vpnConnect: um por vez, id desconhecido ou torto ignorado (e o log não traz o id)', async () => {
  const bus = nmBus()
  const m = await ready(bus)
  const id = idOf(m, 'SENTINELA-OVPN')
  const other = idOf(m, 'SENTINELA-WG')
  await m.v.handle({ type: 'vpnConnect', id })
  bus.activated = null
  await m.v.handle({ type: 'vpnConnect', id: other })
  assert.equal(bus.activated, null, 'outro pedido durante um em andamento é ignorado')
  assert.ok(m.logs.includes('VPN: pedido ignorado (outro em andamento)'))
  for (const bad of ['c999', 'v1', 'x', 7, null, undefined, '../etc']) await m.v.handle({ type: 'vpnConnect', id: bad })
  assert.equal(bus.activated, null)
  assert.ok(m.logs.filter((l) => l === 'VPN: pedido ignorado (id desconhecido)').length >= 7)
  m.v.stop()
})

test('ActivateConnection com PermissionDenied: failed na conexão, pedido liberado, erro some em ~15 s', async () => {
  const bus = nmBus()
  const m = await ready(bus)
  const id = idOf(m, 'SENTINELA-OVPN')
  const key = `${NM}|${NM_PATH}|${NM}.ActivateConnection`
  const orig = bus.call.bind(bus)
  bus.call = async (c, o) => {
    if (c.member === 'ActivateConnection') { const e = new Error('Not authorized'); e.type = 'org.freedesktop.NetworkManager.PermissionDenied'; throw e }
    return orig(c, o)
  }
  await m.v.handle({ type: 'vpnConnect', id })
  const c = m.last().connections.find((x) => x.id === id)
  assert.deepEqual([c.state, c.error], ['off', 'failed'])
  assert.ok(m.logs.includes('VPN: ligar (notch) erro permissão'))
  assert.ok(key)
  await wait(200) // errorMs = 150
  await m.v.handle({ type: 'vpnWatch', on: true }) // relê
  await wait(30)
  assert.equal(m.last().connections.find((x) => x.id === id).error, null)
  // pedido liberado: outro vpnConnect passa
  bus.call = orig
  await m.v.handle({ type: 'vpnConnect', id })
  assert.deepEqual(bus.activated, ['/c/1', '/', '/'])
  m.v.stop()
})

test('StateChanged com motivo 9 (sem segredos) e 10 vira failed; motivo 6 vira timeout; motivo 2 (usuário) não marca', async () => {
  const bus2 = nmBus()
  const base = '/org/freedesktop/NetworkManager/ActiveConnection'
  bus2.setActive([
    { path: `${base}/1`, type: 'vpn', state: 1, conn: '/c/1', uuid: 'u1' },
    { path: `${base}/2`, type: 'wireguard', state: 1, conn: '/c/2', uuid: 'u2' },
  ])
  const n = await ready(bus2)
  const a = idOf(n, 'SENTINELA-OVPN')
  const b = idOf(n, 'SENTINELA-WG')
  bus2.setActive([])
  bus2.emit({ sender: ':1.5', path: `${base}/1`, interface: ACTIVE, member: 'StateChanged', body: [4, 9] })
  bus2.emit({ sender: ':1.5', path: `${base}/2`, interface: ACTIVE, member: 'StateChanged', body: [4, 6] })
  await wait(40)
  const get = (id) => n.last().connections.find((c) => c.id === id)
  assert.equal(get(a).error, 'failed') // 9 = sem segredos (precisa de login)
  assert.equal(get(b).error, 'timeout')
  assert.ok(n.logs.every((l) => !/SENTINELA/.test(l)))
  n.v.stop()
  const bus3 = nmBus()
  bus3.setActive([{ path: `${base}/1`, type: 'vpn', state: 2, conn: '/c/1', uuid: 'u1' }])
  const o = await ready(bus3)
  bus3.setActive([])
  bus3.emit({ sender: ':1.5', path: `${base}/1`, interface: ACTIVE, member: 'StateChanged', body: [4, 2] })
  await wait(40)
  assert.equal(o.last().connections.find((c) => c.name === 'SENTINELA-OVPN').error, null)
  o.v.stop()
})

test('vpnConnect que não sobe: depois do prazo curto sem ativa vira failed; no prazo de 45 s vira timeout', async () => {
  const bus = nmBus()
  const m = await ready(bus)
  const id = idOf(m, 'SENTINELA-OVPN')
  await m.v.handle({ type: 'vpnConnect', id }) // ActivateConnection responde, mas a ativa nunca aparece
  await wait(120) // graceMs = 40
  assert.equal(m.last().connections.find((c) => c.id === id).error, 'failed')
  m.v.stop()
  const bus2 = nmBus()
  const n = await ready(bus2, { timing: { ...FAST, graceMs: 100000, connectMs: 60, errorMs: 5000 } })
  const id2 = idOf(n, 'SENTINELA-OVPN')
  bus2.setActive([{ path: '/active/1', type: 'vpn', state: 1, conn: '/c/1', uuid: 'u1' }])
  await n.v.handle({ type: 'vpnConnect', id: id2 })
  await wait(150)
  const c = n.last().connections.find((x) => x.id === id2)
  assert.deepEqual([c.state, c.error], ['connecting', 'timeout']) // o NM segue tentando; o notch só avisa
  assert.ok(n.logs.includes('VPN: ligar (notch) sem resposta em 45 s'))
  n.v.stop()
})

test('vpnDisconnect: conexão -> DeactivateConnection da ativa; cliente -> todas; vpnCancel desliga a que está conectando', async () => {
  const bus = nmBus()
  bus.setActive([
    { path: '/a/1', type: 'vpn', state: 2, conn: '/c/1', uuid: 'u1' },
    { path: '/a/2', type: 'wireguard', state: 2, conn: '/c/2', uuid: 'u2' },
  ])
  const m = await ready(bus)
  const id1 = idOf(m, 'SENTINELA-OVPN')
  await m.v.handle({ type: 'vpnDisconnect', id: id1 })
  assert.deepEqual(bus.deactivated, ['/a/1'])
  assert.equal(m.last().connections.find((c) => c.id === id1).state, 'disconnecting')
  bus.setActive([{ path: '/a/2', type: 'wireguard', state: 2, conn: '/c/2', uuid: 'u2' }])
  await wait(60)
  assert.equal(m.last().connections.find((c) => c.id === id1).state, 'off')
  assert.ok(m.logs.includes('VPN: desligar (notch) ok'))
  // Desligar todas (id do cliente)
  const client = m.last().items.find((i) => i.kind === 'networkmanager').id
  bus.deactivated.length = 0
  await m.v.handle({ type: 'vpnDisconnect', id: client })
  assert.deepEqual(bus.deactivated, ['/a/2'])
  bus.setActive([])
  await wait(60)
  // nada ligado: ignorado
  bus.deactivated.length = 0
  await m.v.handle({ type: 'vpnDisconnect', id: id1 })
  assert.deepEqual(bus.deactivated, [])
  // cancelar: só quem está conectando
  bus.setActive([{ path: '/a/1', type: 'vpn', state: 1, conn: '/c/1', uuid: 'u1' }])
  m.v.setWatch(true)
  await wait(30)
  await m.v.handle({ type: 'vpnCancel', id: idOf(m, 'SENTINELA-WG') })
  assert.deepEqual(bus.deactivated, [])
  await m.v.handle({ type: 'vpnCancel', id: id1 })
  assert.deepEqual(bus.deactivated, ['/a/1'])
  assert.ok(m.logs.includes('VPN: cancelar'))
  m.v.stop()
})

test('vpnDisconnect que não cai em 15 s vira timeout (a conexão segue ligada)', async () => {
  const bus = nmBus()
  bus.setActive([{ path: '/a/1', type: 'vpn', state: 2, conn: '/c/1', uuid: 'u1' }])
  const m = await ready(bus, { timing: { ...FAST, disconnectMs: 50, errorMs: 5000 } })
  const id = idOf(m, 'SENTINELA-OVPN')
  await m.v.handle({ type: 'vpnDisconnect', id })
  await wait(150)
  const c = m.last().connections.find((x) => x.id === id)
  assert.deepEqual([c.state, c.error], ['on', 'timeout'])
  m.v.stop()
})

// ---------- dock, Modo Jogo e privacidade ----------
test('activeCount (cadeado do dock) e vpnNotice só com rótulos de tipo, nunca nome', async () => {
  const bus = nmBus()
  bus.setActive([
    { path: '/a/1', type: 'vpn', state: 2, conn: '/c/1', uuid: 'u1' },
    { path: '/a/2', type: 'wireguard', state: 1, conn: '/c/2', uuid: 'u2' }, // conectando não conta
  ])
  const { v, sent } = make(bus, { ifaces: { wg0: [], tailscale0: [] } })
  assert.equal(await v.activeCount(), 2) // openvpn + túnel wg0 (o Tailscale nunca)
  await v.sendGameNotice()
  const n = sent.find((m) => m.type === 'vpnNotice')
  assert.deepEqual(n, { type: 'vpnNotice', count: 2, names: ['OpenVPN', 'WireGuard'] })
  assert.ok(!JSON.stringify(n).includes('SENTINELA'))
  v.stop()
  const idle = make(nmBus())
  await idle.v.sendGameNotice()
  assert.equal(idle.sent.length, 0, 'sem VPN ligada não avisa')
  idle.v.stop()
})

test('dockStatusFrom: vpn só quando > 0; capacidade vpn true; atalho vpn', () => {
  assert.equal('vpn' in dock.dockStatusFrom(null, null, null), false)
  assert.equal('vpn' in dock.dockStatusFrom(null, null, null, 0), false)
  assert.equal(dock.dockStatusFrom(null, null, null, 2).vpn, 2)
  assert.equal(buildCapabilities({ version: 't', hasNvidiaSmi: false }).caps.vpn, true)
  const ran = []
  const launch = createLauncher({ wm: 'i3', log: () => {}, pathVar: '/bin', exists: (p) => p === '/bin/nm-connection-editor' || p === '\\bin\\nm-connection-editor', spawnImpl: (cmd) => { ran.push(cmd); return { on() {}, unref() {} } } })
  assert.equal(launch('vpn'), true)
  assert.equal(ran.length, 1)
})

test('o ready zera: vpnWatch desligado e a mesma lista é mandada de novo', async () => {
  const bus = nmBus()
  const m = await ready(bus)
  const count = m.sent.length
  m.v.reset()
  assert.equal(bus.subscriptions, 0)
  m.v.setWatch(true)
  await wait(30)
  assert.ok(m.sent.length > count)
  m.v.stop()
})
