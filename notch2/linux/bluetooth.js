// @ts-check
'use strict'
// Bluetooth pelo BlueZ (D-Bus do sistema): rádio (Adapter1.Powered), aparelhos pareados (Device1), bateria (Battery1),
// conectar e desconectar qualquer tipo (Device1.Connect/Disconnect). Formato: ui/src/lib/bluetooth.ts.
// Só lê com a tela "Bluetooth" aberta (btWatch): uma leitura ao abrir e depois só pelos sinais do BlueZ (sem timer).
// Rádio bloqueado pelo rfkill: liga com `rfkill unblock bluetooth` (a sessão ativa tem acesso ao /dev/rfkill) e tenta de novo.

const { execFile } = require('node:child_process')

const BLUEZ = 'org.bluez'
const ADAPTER = 'org.bluez.Adapter1'
const DEVICE = 'org.bluez.Device1'
const BATTERY = 'org.bluez.Battery1'
const SIGNAL_DEBOUNCE_MS = 250
const AFTER_ACTION_MS = 2500

/** @typedef {'mouse' | 'keyboard' | 'headset' | 'controller' | 'phone' | 'other'} BluetoothKind */

/** Tipo pelo ícone que o BlueZ dá (freedesktop: input-mouse, audio-headset...) @param {unknown} icon @returns {BluetoothKind} */
function kindFromIcon(icon) {
  const i = String(icon || '')
  if (i === 'input-mouse' || i === 'input-tablet') return 'mouse'
  if (i === 'input-keyboard') return 'keyboard'
  if (i.startsWith('audio-') || i === 'multimedia-player') return 'headset'
  if (i === 'input-gaming') return 'controller'
  if (i.startsWith('phone')) return 'phone'
  return 'other'
}

/**
 * GetManagedObjects do BlueZ -> rádio e aparelhos pareados (ordem: conectados, tipo, nome é da interface).
 * @param {Record<string, Record<string, Record<string, any>>>} objects
 * @param {Map<string, 'connect' | 'disconnect'>} busy
 */
function parseBluez(objects, busy) {
  /** @type {{ path: string, powered: boolean } | null} */
  let adapter = null
  const devices = []
  /** @type {Map<string, string>} id -> caminho do objeto */
  const paths = new Map()
  for (const [path, ifaces] of Object.entries(objects || {})) {
    const a = ifaces[ADAPTER]
    if (a && (!adapter || path < adapter.path)) adapter = { path, powered: Boolean(a.Powered) }
  }
  for (const [path, ifaces] of Object.entries(objects || {})) {
    const d = ifaces[DEVICE]
    if (!d || !d.Paired) continue
    if (adapter && d.Adapter && d.Adapter !== adapter.path) continue
    const id = `bt:${String(d.Address || path).toLowerCase()}`
    paths.set(id, path)
    const battery = ifaces[BATTERY]
    const connected = Boolean(d.Connected)
    devices.push({
      id,
      name: String(d.Alias || d.Name || d.Address || 'Aparelho'),
      kind: kindFromIcon(d.Icon),
      connected,
      level: connected && battery && Number.isFinite(Number(battery.Percentage)) ? Math.round(Number(battery.Percentage)) : null,
      le: d.AddressType === 'random',
      canConnect: true,
      busy: busy.get(id) || null,
    })
  }
  return { radio: { available: Boolean(adapter), on: Boolean(adapter && adapter.powered) }, adapterPath: adapter ? adapter.path : null, devices, paths }
}

/**
 * @param {{ bus: import('./dbus').Bus, send: (m: object) => void, log: (m: string) => void, onControlsChange?: () => void, rfkill?: () => Promise<boolean> }} deps
 */
function createBluetooth({ bus, send, log, onControlsChange, rfkill }) {
  const unblock = rfkill || (() => new Promise((resolve) => execFile('rfkill', ['unblock', 'bluetooth'], { timeout: 3000 }, (err) => resolve(!err))))
  let watching = false
  /** @type {Map<string, 'connect' | 'disconnect'>} */
  const busy = new Map()
  /** @type {Map<string, string>} */
  let paths = new Map()
  /** @type {(() => void)[]} */
  let unsubscribe = []
  /** @type {NodeJS.Timeout | null} */
  let debounce = null

  async function readAll() {
    const r = await bus.call({ destination: BLUEZ, path: '/', interface: 'org.freedesktop.DBus.ObjectManager', member: 'GetManagedObjects' })
    const parsed = parseBluez(r ? r[0] : {}, busy)
    paths = parsed.paths
    return parsed
  }

  /** Só o rádio (para a mensagem controls da aba Note) */
  async function radio() {
    return (await readAll()).radio
  }

  async function sendState() {
    try {
      const s = await readAll()
      send({ type: 'bluetooth', radio: s.radio, devices: s.devices })
    } catch (e) { log(`Bluetooth: ${e}`) }
  }

  function scheduleSend(ms = SIGNAL_DEBOUNCE_MS) {
    if (debounce) clearTimeout(debounce)
    debounce = setTimeout(() => { debounce = null; if (watching) sendState() }, ms)
  }

  /** Tela "Bluetooth" aberta/fechada @param {boolean} on */
  function setWatch(on) {
    if (on === watching) { if (on) sendState(); return }
    watching = on
    if (!on) {
      for (const u of unsubscribe) u()
      unsubscribe = []
      if (debounce) { clearTimeout(debounce); debounce = null }
      return
    }
    // Sinais do BlueZ: aparelho novo/removido e propriedades (conectou, bateria, rádio). RSSI muda muito na busca: o debounce junta
    unsubscribe = [
      bus.onSignal({ sender: BLUEZ, path: '/', interface: 'org.freedesktop.DBus.ObjectManager' }, () => scheduleSend()),
      bus.onSignal({ sender: BLUEZ, interface: 'org.freedesktop.DBus.Properties', member: 'PropertiesChanged', pathNamespace: '/org/bluez' }, (msg) => {
        const [iface, changed] = msg.body
        if (iface === DEVICE && changed && Object.keys(changed).every((k) => k === 'RSSI' || k === 'ManufacturerData')) return
        scheduleSend()
      }),
    ]
    sendState()
  }

  /** Liga/desliga o rádio @param {boolean} on */
  async function setRadio(on) {
    const s = await readAll()
    if (!s.adapterPath) return
    try {
      await bus.setProp(BLUEZ, s.adapterPath, ADAPTER, 'Powered', 'b', Boolean(on))
    } catch (e) {
      // org.bluez.Error.Blocked / Failed: o rfkill está bloqueando o rádio
      if (on && (await unblock())) {
        try { await bus.setProp(BLUEZ, s.adapterPath, ADAPTER, 'Powered', 'b', true) } catch (e2) { log(`Bluetooth (rádio): ${e2 instanceof Error ? e2.message : e2}`) }
      } else log(`Bluetooth (rádio): ${e instanceof Error ? e.message : e}`)
    }
    if (watching) scheduleSend(400)
    if (onControlsChange) setTimeout(onControlsChange, 700)
  }

  /** Conectar/desconectar um aparelho da última lista, com o rádio ligado @param {unknown} id @param {boolean} on */
  async function link(id, on) {
    if (typeof id !== 'string' || busy.has(id)) return false
    const s = await readAll()
    const path = paths.get(id)
    if (!path || !s.radio.on) return false
    busy.set(id, on ? 'connect' : 'disconnect')
    await sendState()
    // Connect pode levar vários segundos (o BlueZ só responde quando conectou ou desistiu)
    bus.call({ destination: BLUEZ, path, interface: DEVICE, member: on ? 'Connect' : 'Disconnect' }, { throwErrors: true, timeoutMs: 30000 })
      .catch((e) => log(`Bluetooth: ${on ? 'conectar' : 'desconectar'} falhou (${e instanceof Error ? e.message.split('\n')[0] : e})`))
      .finally(() => { busy.delete(id); scheduleSend(AFTER_ACTION_MS / 5); setTimeout(() => watching && sendState(), AFTER_ACTION_MS) })
    return true
  }

  /** Mensagens btWatch e btLink @param {any} msg */
  async function handle(msg) {
    if (msg.type === 'btWatch') setWatch(Boolean(msg.on))
    else if (msg.type === 'btLink') await link(msg.id, Boolean(msg.on))
  }

  function stop() { setWatch(false) }

  return { radio, setRadio, setWatch, handle, link, stop, get watching() { return watching } }
}

module.exports = { createBluetooth, parseBluez, kindFromIcon }
