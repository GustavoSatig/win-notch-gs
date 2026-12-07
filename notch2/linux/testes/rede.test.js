'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const net = require('../network')
const bt = require('../bluetooth')
const { createMemoryBus } = require('./fakes/memory-bus')

const NM = 'org.freedesktop.NetworkManager'
const NM_PATH = '/org/freedesktop/NetworkManager'
const DEV = 'org.freedesktop.NetworkManager.Device'
const WIFI_DEV = '/org/freedesktop/NetworkManager/Devices/3'
const ETH_DEV = '/org/freedesktop/NetworkManager/Devices/2'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------- network.js (puro) ----------
test('segurança pelos bits do ponto de acesso', () => {
  assert.equal(net.apSecurity({ Flags: 0, WpaFlags: 0, RsnFlags: 0 }), 'open')
  assert.equal(net.apSecurity({ Flags: 1, WpaFlags: 0, RsnFlags: 0x188 }), 'wpa2')
  assert.equal(net.apSecurity({ Flags: 1, RsnFlags: 0x588 }), 'wpa2') // transição WPA2/WPA3
  assert.equal(net.apSecurity({ Flags: 1, RsnFlags: 0x488 }), 'wpa3')
  assert.equal(net.apSecurity({ Flags: 1, RsnFlags: 0x288 }), 'enterprise')
  assert.equal(net.apSecurity({ Flags: 1, WpaFlags: 0, RsnFlags: 0 }), 'other')
  assert.equal(net.bandOf(2437), '2,4 GHz')
  assert.equal(net.bandOf(5180), '5 GHz')
  assert.equal(net.bandOf(5955), '6 GHz')
})

test('redes por perto: uma por nome (melhor sinal), sem ocultas, salvas marcadas', () => {
  const list = net.nearbyList([
    { ssid: 'Casa', signal: 40, security: 'wpa2', path: '/a' },
    { ssid: 'Casa', signal: 80, security: 'wpa2', path: '/b' },
    { ssid: '', signal: 99, security: 'open', path: '/c' },
    { ssid: 'Empresa', signal: 60, security: 'enterprise', path: '/d' },
  ], ['Casa'])
  assert.deepEqual(list, [
    { ssid: 'Casa', signal: 80, saved: true, security: 'wpa2', connectable: true },
    { ssid: 'Empresa', signal: 60, saved: false, security: 'enterprise', connectable: false },
  ])
})

test('senha e nome da rede conferidos no host; ping', () => {
  assert.equal(net.passwordProblem('open', ''), null)
  assert.equal(net.passwordProblem('wpa2', 'curta'), 'password-length')
  assert.equal(net.passwordProblem('wpa2', 'g'.repeat(64)), 'password-length')
  assert.equal(net.passwordProblem('wpa2', 'ab'.repeat(32)), null) // 64 em hexadecimal
  assert.equal(net.passwordProblem('wpa3', 'boa senha\u0007x'), 'password-chars')
  assert.equal(net.ssidProblem(''), 'ssid')
  assert.equal(net.ssidProblem('x'.repeat(33)), 'ssid')
  assert.equal(net.parsePing('64 bytes from 1.1.1.1: icmp_seq=1 ttl=57 time=12.6 ms'), 13)
  assert.equal(net.parsePing('1 packets transmitted, 0 received'), -1)
})

test('conexão nova: wpa-psk / sae, oculta e aberta', () => {
  class V { constructor(signature, value) { this.signature = signature; this.value = value } }
  const s = net.joinSettings({ ssid: 'Café', security: 'wpa3', password: 'segredo123', hidden: true }, V)
  assert.equal(s.connection.type.value, '802-11-wireless')
  assert.deepEqual(s['802-11-wireless'].ssid.value, Buffer.from('Café', 'utf8'))
  assert.equal(s['802-11-wireless'].hidden.value, true)
  assert.equal(s['802-11-wireless-security']['key-mgmt'].value, 'sae')
  assert.equal(net.joinSettings({ ssid: 'x', security: 'wpa2', password: '12345678', hidden: false }, V)['802-11-wireless-security']['key-mgmt'].value, 'wpa-psk')
  assert.equal(net.joinSettings({ ssid: 'x', security: 'open', password: '', hidden: false }, V)['802-11-wireless-security'], undefined)
})

// ---------- network.js (com NetworkManager falso) ----------
function nmBus() {
  const objects = {
    [NM]: {
      [NM_PATH]: { [NM]: { WirelessEnabled: true } },
      [ETH_DEV]: { [DEV]: { DeviceType: 1, State: 100, Interface: 'enp3s0', Ip4Config: '/ip/2' }, [`${DEV}.Wired`]: { Speed: 1000 } },
      [WIFI_DEV]: { [DEV]: { DeviceType: 2, State: 100, Interface: 'wlp2s0', Ip4Config: '/ip/3' }, [`${DEV}.Wireless`]: { ActiveAccessPoint: '/ap/1', Bitrate: 866700 } },
      '/ip/2': { 'org.freedesktop.NetworkManager.IP4Config': { AddressData: [{ address: '192.168.0.10', prefix: 24 }], Gateway: '192.168.0.1' } },
      '/ip/3': { 'org.freedesktop.NetworkManager.IP4Config': { AddressData: [{ address: '192.168.0.11', prefix: 24 }], Gateway: '192.168.0.1' } },
      '/ap/1': { 'org.freedesktop.NetworkManager.AccessPoint': { Ssid: Buffer.from('Casa'), Strength: 77, Frequency: 5180, Flags: 1, WpaFlags: 0, RsnFlags: 0x188 } },
      '/ap/2': { 'org.freedesktop.NetworkManager.AccessPoint': { Ssid: Buffer.from('Vizinho'), Strength: 30, Frequency: 2437, Flags: 1, WpaFlags: 0, RsnFlags: 0x188 } },
      '/active/9': { 'org.freedesktop.NetworkManager.Connection.Active': { State: 1 } },
    },
  }
  const bus = createMemoryBus({
    objects,
    methods: {
      [`${NM}|${NM_PATH}|${NM}.GetDevices`]: () => [[ETH_DEV, WIFI_DEV]],
      [`${NM}|${WIFI_DEV}|${DEV}.Wireless.GetAllAccessPoints`]: () => [['/ap/1', '/ap/2']],
      [`${NM}|${WIFI_DEV}|${DEV}.Wireless.RequestScan`]: () => [],
      [`${NM}|/org/freedesktop/NetworkManager/Settings|org.freedesktop.NetworkManager.Settings.ListConnections`]: () => [['/c/1', '/c/2']],
      [`${NM}|/c/1|org.freedesktop.NetworkManager.Settings.Connection.GetSettings`]: () => [{ connection: { id: 'Casa', type: '802-11-wireless' }, '802-11-wireless': { ssid: Buffer.from('Casa') } }],
      [`${NM}|/c/2|org.freedesktop.NetworkManager.Settings.Connection.GetSettings`]: () => [{ connection: { id: 'Cabo', type: '802-3-ethernet' } }],
      [`${NM}|/c/1|org.freedesktop.NetworkManager.Settings.Connection.Delete`]: () => { bus.deleted = '/c/1'; return [] },
      [`${NM}|/c/new|org.freedesktop.NetworkManager.Settings.Connection.Delete`]: () => { bus.deleted = '/c/new'; return [] },
      [`${NM}|${NM_PATH}|${NM}.AddAndActivateConnection`]: (body) => { bus.added = body; return ['/c/new', '/active/9'] },
      [`${NM}|${NM_PATH}|${NM}.ActivateConnection`]: (body) => { bus.activated = body; return ['/active/9'] },
    },
  })
  return bus
}

test('mensagem network no formato de lib/network.ts', async () => {
  const bus = nmBus()
  const n = net.createNetwork({ bus, send: () => {}, log: () => {}, ping: async () => 12, interfaces: () => ({ tailscale0: [{ family: 'IPv4', address: '100.64.1.2' }] }) })
  await n.readNetwork(true)
  await wait(5)
  const m = await n.readNetwork(false)
  assert.deepEqual(m.cable, { connected: true, ip: '192.168.0.10', speed: 1000, name: 'enp3s0' })
  assert.deepEqual(m.wifi, { available: true, on: true, connected: true, ssid: 'Casa', signal: 77, band: '5 GHz', ip: '192.168.0.11', speed: 867 })
  assert.deepEqual(m.tailscale, { installed: true, connected: true, ip: '100.64.1.2' })
  assert.deepEqual(m.ping, { internet: 12, router: 12 })
  assert.deepEqual(m.saved, ['Casa'])
  assert.deepEqual(m.nearby.map((x) => [x.ssid, x.saved, x.connectable]), [['Casa', true, true], ['Vizinho', false, true]])
  assert.equal(m.scanError, null)
  assert.deepEqual(await n.controls(), { wifi: { available: true, on: true, name: 'Casa' }, cable: { connected: true, speed: 1000 } })
})

test('wifiJoin: rede nova com senha (o NM entra), senha curta recusada, rede fora da busca recusada', async () => {
  const bus = nmBus()
  const sent = []
  const n = net.createNetwork({ bus, send: (m) => sent.push(m), log: () => {}, ping: async () => -1, interfaces: () => ({}) })
  await n.readNetwork(true)
  await n.handle({ type: 'wifiJoin', ssid: 'Vizinho', password: 'curta', security: 'wpa2' })
  assert.deepEqual(sent.at(-1), { type: 'wifiJoinResult', ssid: 'Vizinho', ok: false, reason: 'password-length' })
  await n.handle({ type: 'wifiJoin', ssid: 'Sumida', password: '12345678', security: 'wpa2' })
  assert.equal(sent.at(-1).reason, 'not-found')
  await n.handle({ type: 'wifiJoin', ssid: 'Vizinho', password: 'senha-boa-123', security: 'open' })
  assert.equal(bus.added[0]['802-11-wireless-security']['key-mgmt'].value, 'wpa-psk', 'vale a segurança lida pelo NM, não a da interface')
  assert.deepEqual(bus.added.slice(1), [WIFI_DEV, '/ap/2'])
  bus.objects[NM]['/active/9']['org.freedesktop.NetworkManager.Connection.Active'].State = 2
  await wait(700)
  assert.deepEqual(sent.filter((m) => m.type === 'wifiJoinResult').at(-1), { type: 'wifiJoinResult', ssid: 'Vizinho', ok: true, reason: null })
  // senha nunca vai em mensagem de volta
  assert.ok(!JSON.stringify(sent).includes('senha-boa-123'))
  n.stop()
})

test('wifiJoin que falha apaga só a conexão criada agora; wifiForget só salva', async () => {
  const bus = nmBus()
  const sent = []
  const n = net.createNetwork({ bus, send: (m) => sent.push(m), log: () => {}, ping: async () => -1, interfaces: () => ({}) })
  await n.readNetwork(true)
  await n.handle({ type: 'wifiJoin', ssid: 'Vizinho', password: 'errada123', security: 'wpa2' })
  bus.objects[NM]['/active/9']['org.freedesktop.NetworkManager.Connection.Active'].State = 4
  await wait(700)
  assert.equal(sent.filter((m) => m.type === 'wifiJoinResult').at(-1).reason, 'wrong-password')
  assert.equal(bus.deleted, '/c/new')
  bus.deleted = null
  await n.handle({ type: 'wifiForget', ssid: 'Desconhecida' })
  assert.equal(bus.deleted, null)
  await n.handle({ type: 'wifiForget', ssid: 'Casa' })
  assert.equal(bus.deleted, '/c/1')
  n.stop()
})

test('rádio do Wi-Fi pelo WirelessEnabled', async () => {
  const bus = nmBus()
  const n = net.createNetwork({ bus, send: () => {}, log: () => {}, ping: async () => -1, interfaces: () => ({}) })
  await n.setRadio(false)
  assert.deepEqual(bus.sets.at(-1), { dest: NM, path: NM_PATH, iface: NM, name: 'WirelessEnabled', value: false })
  n.stop()
})

// ---------- bluetooth.js ----------
function bluezObjects() {
  return {
    '/org/bluez/hci0': { 'org.bluez.Adapter1': { Powered: true, Address: 'AA' } },
    '/org/bluez/hci0/dev_11': { 'org.bluez.Device1': { Address: '11:22:33:44:55:66', Alias: 'WH-1000XM4', Icon: 'audio-headset', Paired: true, Connected: true, Adapter: '/org/bluez/hci0', AddressType: 'public' }, 'org.bluez.Battery1': { Percentage: 70 } },
    '/org/bluez/hci0/dev_22': { 'org.bluez.Device1': { Address: 'AA:BB:CC:DD:EE:FF', Name: 'MX Keys', Icon: 'input-keyboard', Paired: true, Connected: false, Adapter: '/org/bluez/hci0', AddressType: 'random' }, 'org.bluez.Battery1': { Percentage: 40 } },
    '/org/bluez/hci0/dev_33': { 'org.bluez.Device1': { Address: '00:00:00:00:00:01', Name: 'TV da sala', Paired: false, Connected: false, Adapter: '/org/bluez/hci0' } },
  }
}

test('BlueZ -> lista da interface: só pareados, bateria só conectado, tipo pelo ícone', () => {
  const r = bt.parseBluez(bluezObjects(), new Map())
  assert.deepEqual(r.radio, { available: true, on: true })
  assert.deepEqual(r.devices, [
    { id: 'bt:11:22:33:44:55:66', name: 'WH-1000XM4', kind: 'headset', connected: true, level: 70, le: false, canConnect: true, busy: null },
    { id: 'bt:aa:bb:cc:dd:ee:ff', name: 'MX Keys', kind: 'keyboard', connected: false, level: null, le: true, canConnect: true, busy: null },
  ])
  assert.deepEqual(bt.parseBluez({}, new Map()).radio, { available: false, on: false })
  assert.equal(bt.kindFromIcon('input-gaming'), 'controller')
  assert.equal(bt.kindFromIcon('phone'), 'phone')
})

test('btLink: conecta qualquer tipo, marca busy e só id da lista', async () => {
  const objects = { 'org.bluez': { '/': {} } }
  let connected = null
  const bus = createMemoryBus({
    objects,
    methods: {
      'org.bluez|/|org.freedesktop.DBus.ObjectManager.GetManagedObjects': () => [bluezObjects()],
      'org.bluez|/org/bluez/hci0/dev_22|org.bluez.Device1.Connect': async () => { await wait(50); connected = 'dev_22'; return [] },
    },
  })
  const sent = []
  const b = bt.createBluetooth({ bus, send: (m) => sent.push(m), log: () => {} })
  b.setWatch(true)
  await wait(10)
  assert.equal(sent.at(-1).type, 'bluetooth')
  assert.equal(await b.link('bt:aa:bb:cc:dd:ee:ff', true), true)
  assert.equal(sent.at(-1).devices.find((d) => d.id === 'bt:aa:bb:cc:dd:ee:ff').busy, 'connect')
  assert.equal(await b.link('bt:aa:bb:cc:dd:ee:ff', true), false, 'já em andamento')
  assert.equal(await b.link('bt:00:00:00:00:00:01', true), false, 'não pareado')
  await wait(100)
  assert.equal(connected, 'dev_22')
  b.stop()
  assert.equal(bus.subscriptions, 0)
})

test('rádio do Bluetooth: Powered; bloqueado pelo rfkill -> unblock e tenta de novo', async () => {
  const objects = { 'org.bluez': { '/org/bluez/hci0': { 'org.bluez.Adapter1': { Powered: false } } } }
  let blocked = true
  const bus = createMemoryBus({
    objects,
    methods: {
      'org.bluez|/|org.freedesktop.DBus.ObjectManager.GetManagedObjects': () => [{ '/org/bluez/hci0': { 'org.bluez.Adapter1': { Powered: objects['org.bluez']['/org/bluez/hci0']['org.bluez.Adapter1'].Powered } } }],
      'set|org.bluez.Adapter1.Powered': () => { if (blocked) throw new Error('org.bluez.Error.Blocked') },
    },
  })
  let unblocked = false
  const b = bt.createBluetooth({ bus, send: () => {}, log: () => {}, rfkill: async () => { unblocked = true; blocked = false; return true } })
  await b.setRadio(true)
  assert.equal(unblocked, true)
  assert.equal(objects['org.bluez']['/org/bluez/hci0']['org.bluez.Adapter1'].Powered, true)
})
