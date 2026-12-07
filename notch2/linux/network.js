// @ts-check
'use strict'
// Rede pelo NetworkManager (D-Bus do sistema): cabo, Wi-Fi, redes por perto e salvas, entrar numa rede, esquecer, ligar o rádio.
// Formato: ui/src/lib/network.ts (mensagem network) e device.ts (wifi/cable da mensagem controls).
// Só lê com a tela "Rede" aberta (netWatch: a cada 3 s; redes por perto e salvas a cada 5 leituras) ou com a aba Note (controls).
// A senha digitada vai direto para o NetworkManager no AddAndActivateConnection: nunca para log, disco ou mensagem de volta.

const os = require('node:os')
const { execFile } = require('node:child_process')

const NM = 'org.freedesktop.NetworkManager'
const NM_PATH = '/org/freedesktop/NetworkManager'
const SETTINGS_PATH = '/org/freedesktop/NetworkManager/Settings'
const DEVICE = 'org.freedesktop.NetworkManager.Device'
const WIRED = 'org.freedesktop.NetworkManager.Device.Wired'
const WIRELESS = 'org.freedesktop.NetworkManager.Device.Wireless'
const AP = 'org.freedesktop.NetworkManager.AccessPoint'
const IP4 = 'org.freedesktop.NetworkManager.IP4Config'
const ACTIVE = 'org.freedesktop.NetworkManager.Connection.Active'
const CONNECTION = 'org.freedesktop.NetworkManager.Settings.Connection'
const TYPE_ETHERNET = 1
const TYPE_WIFI = 2
const STATE_ACTIVATED = 100
const ACTIVE_ACTIVATED = 2
const ACTIVE_DEACTIVATED = 4

const NET_MS = 3000
const LIST_EVERY = 5
const SCAN_TICK_MS = 2000
const SCAN_TICKS = 3
const SOON_MS = 900
const JOIN_MS = 15000
const JOIN_POLL_MS = 500
const PING_INTERNET = '1.1.1.1'

// Bits do NetworkManager (NM80211ApFlags / NM80211ApSecurityFlags)
const AP_PRIVACY = 0x1
const KEY_PSK = 0x100
const KEY_8021X = 0x200
const KEY_SAE = 0x400
const KEY_OWE = 0x800

/** @typedef {'open' | 'wpa2' | 'wpa3' | 'enterprise' | 'other'} WifiSecurity */

/** SSID em bytes (ay) -> texto @param {any} v */
function ssidText(v) {
  if (Buffer.isBuffer(v)) return v.toString('utf8')
  if (Array.isArray(v)) return Buffer.from(v).toString('utf8')
  return typeof v === 'string' ? v : ''
}

/**
 * Segurança de uma rede pelos bits do ponto de acesso. WPA2/WPA3 em modo de transição conta como WPA2 (entra com wpa-psk).
 * @param {{ Flags?: number, WpaFlags?: number, RsnFlags?: number }} ap
 * @returns {WifiSecurity}
 */
function apSecurity(ap) {
  const flags = Number(ap.Flags) || 0
  const sec = (Number(ap.WpaFlags) || 0) | (Number(ap.RsnFlags) || 0)
  if (sec & KEY_8021X) return 'enterprise'
  if (sec & KEY_PSK) return 'wpa2'
  if (sec & KEY_SAE) return 'wpa3'
  if (sec & KEY_OWE) return 'open'
  if (!sec && !(flags & AP_PRIVACY)) return 'open'
  return 'other' // WEP e afins
}

/** Faixa pela frequência (MHz) @param {number} mhz */
function bandOf(mhz) {
  const f = Number(mhz)
  if (!f) return null
  if (f < 3000) return '2,4 GHz'
  if (f < 5925) return '5 GHz'
  return '6 GHz'
}

/**
 * Redes por perto: uma por nome (o melhor sinal), sem as ocultas, melhor sinal primeiro.
 * @param {{ ssid: string, signal: number, security: WifiSecurity, path: string }[]} aps
 * @param {string[]} saved
 */
function nearbyList(aps, saved) {
  /** @type {Map<string, { ssid: string, signal: number, security: WifiSecurity, path: string }>} */
  const best = new Map()
  for (const ap of aps) {
    if (!ap.ssid) continue
    const cur = best.get(ap.ssid)
    if (!cur || ap.signal > cur.signal) best.set(ap.ssid, ap)
  }
  return [...best.values()]
    .sort((a, b) => b.signal - a.signal)
    .map((ap) => ({ ssid: ap.ssid, signal: ap.signal, saved: saved.includes(ap.ssid), security: ap.security, connectable: ['open', 'wpa2', 'wpa3'].includes(ap.security) }))
}

/** Tempo do ping na saída do comando (LC_ALL=C): "time=12.3 ms" -> 12; sem resposta -> -1 @param {string} out */
function parsePing(out) {
  const m = /time[=<]([\d.]+)\s*ms/.exec(String(out))
  return m ? Math.max(0, Math.round(Number(m[1]))) : -1
}

/** Problema da senha (o host confere de novo, como no Windows); null = boa @param {string} security @param {string} password */
function passwordProblem(security, password) {
  if (security === 'open') return null
  for (const ch of password) {
    const c = ch.codePointAt(0) || 0
    if (c < 0x20 || c === 0x7f) return 'password-chars'
  }
  if (security === 'wpa2' && /^[0-9a-fA-F]{64}$/.test(password)) return null
  const bytes = Buffer.byteLength(password, 'utf8')
  return bytes >= 8 && bytes <= 63 ? null : 'password-length'
}

/** @param {string} ssid */
function ssidProblem(ssid) {
  const bytes = Buffer.byteLength(String(ssid || ''), 'utf8')
  return bytes >= 1 && bytes <= 32 ? null : 'ssid'
}

/**
 * Configuração de conexão nova para o AddAndActivateConnection (a{sa{sv}}), com os Variant do dbus-next.
 * @param {{ ssid: string, security: 'open' | 'wpa2' | 'wpa3', password: string, hidden: boolean }} o
 * @param {typeof import('@particle/dbus-next').Variant} Variant
 */
function joinSettings({ ssid, security, password, hidden }, Variant) {
  /** @type {Record<string, Record<string, any>>} */
  const s = {
    connection: { id: new Variant('s', ssid), type: new Variant('s', '802-11-wireless') },
    '802-11-wireless': { ssid: new Variant('ay', Buffer.from(ssid, 'utf8')), mode: new Variant('s', 'infrastructure') },
  }
  if (hidden) s['802-11-wireless'].hidden = new Variant('b', true)
  if (security !== 'open') {
    s['802-11-wireless-security'] = { 'key-mgmt': new Variant('s', security === 'wpa3' ? 'sae' : 'wpa-psk'), psk: new Variant('s', password) }
  }
  return s
}

/** Primeiro IPv4 de um IP4Config (AddressData) @param {Record<string, any> | null} cfg */
function ipv4Of(cfg) {
  if (!cfg) return { ip: null, gateway: null }
  const list = Array.isArray(cfg.AddressData) ? cfg.AddressData : []
  const ip = list.length && list[0] && typeof list[0].address === 'string' ? list[0].address : null
  return { ip, gateway: typeof cfg.Gateway === 'string' && cfg.Gateway ? cfg.Gateway : null }
}

/** Tailscale pela interface tailscale0 (endereço 100.x) @param {ReturnType<typeof os.networkInterfaces>} ifaces */
function tailscaleFrom(ifaces) {
  const ts = ifaces.tailscale0
  if (!ts) return { installed: false, connected: false, ip: null }
  const v4 = ts.find((a) => a.family === 'IPv4' && a.address.startsWith('100.'))
  return { installed: true, connected: Boolean(v4), ip: v4 ? v4.address : null }
}

/**
 * @param {{ bus: import('./dbus').Bus, send: (m: object) => void, log: (m: string) => void, onControlsChange?: () => void,
 *           ping?: (target: string) => Promise<number>, interfaces?: () => ReturnType<typeof os.networkInterfaces> }} deps
 */
function createNetwork({ bus, send, log, onControlsChange, ping, interfaces = os.networkInterfaces }) {
  const pingImpl = ping || ((/** @type {string} */ target) => new Promise((resolve) => {
    execFile('ping', ['-c', '1', '-W', '1', '-n', target], { timeout: 3000, env: { ...process.env, LC_ALL: 'C' } }, (_err, out) => resolve(parsePing(String(out))))
  }))
  let watching = false
  let tick = 0
  /** @type {NodeJS.Timeout | null} */ let timer = null
  /** @type {NodeJS.Timeout | null} */ let soonTimer = null
  /** @type {NodeJS.Timeout | null} */ let scanTimer = null
  let scanning = false
  let scanTick = 0
  /** @type {{ internet: number | null, router: number | null }} */
  const pings = { internet: null, router: null }
  const pinging = { internet: false, router: false }
  /** @type {{ ssid: string, signal: number, security: WifiSecurity, path: string }[]} */
  let aps = []
  /** @type {{ path: string, ssid: string, id: string }[]} */
  let savedConns = []
  /** @type {{ ssid: string, active: string, created: string | null, secured: boolean, start: number, timer: NodeJS.Timeout } | null} */
  let join = null

  /** Placas do NetworkManager: a primeira de cabo e a primeira de Wi-Fi */
  async function devices() {
    const r = await bus.call({ destination: NM, path: NM_PATH, interface: NM, member: 'GetDevices' })
    const paths = r && Array.isArray(r[0]) ? /** @type {string[]} */ (r[0]) : []
    /** @type {{ path: string, props: Record<string, any> } | null} */ let wired = null
    /** @type {{ path: string, props: Record<string, any> } | null} */ let wifi = null
    for (const p of paths) {
      const props = await bus.getAll(NM, p, DEVICE)
      if (!props) continue
      if (props.DeviceType === TYPE_ETHERNET && (!wired || (props.State === STATE_ACTIVATED && wired.props.State !== STATE_ACTIVATED))) wired = { path: p, props }
      if (props.DeviceType === TYPE_WIFI && !wifi) wifi = { path: p, props }
    }
    return { wired, wifi }
  }

  /** IP e roteador de uma placa ativa @param {{ path: string, props: Record<string, any> } | null} dev */
  async function addressOf(dev) {
    if (!dev || dev.props.State !== STATE_ACTIVATED || !dev.props.Ip4Config || dev.props.Ip4Config === '/') return { ip: null, gateway: null }
    return ipv4Of(await bus.getAll(NM, dev.props.Ip4Config, IP4))
  }

  /** Ponto de acesso -> forma simples @param {string} p */
  async function readAp(p) {
    const a = await bus.getAll(NM, p, AP)
    if (!a) return null
    return { path: p, ssid: ssidText(a.Ssid), signal: Number(a.Strength) || 0, security: apSecurity(a), frequency: Number(a.Frequency) || 0 }
  }

  /** Redes por perto e conexões Wi-Fi salvas @param {string | null} wifiPath */
  async function readLists(wifiPath) {
    if (wifiPath) {
      const r = await bus.call({ destination: NM, path: wifiPath, interface: WIRELESS, member: 'GetAllAccessPoints' })
      const list = r && Array.isArray(r[0]) ? /** @type {string[]} */ (r[0]) : []
      const read = await Promise.all(list.map(readAp))
      aps = /** @type {any[]} */ (read.filter(Boolean))
    } else aps = []
    const c = await bus.call({ destination: NM, path: SETTINGS_PATH, interface: 'org.freedesktop.NetworkManager.Settings', member: 'ListConnections' })
    const conns = c && Array.isArray(c[0]) ? /** @type {string[]} */ (c[0]) : []
    const saved = []
    for (const p of conns) {
      const s = await bus.call({ destination: NM, path: p, interface: CONNECTION, member: 'GetSettings' })
      const settings = s && s[0]
      if (!settings || !settings.connection || settings.connection.type !== '802-11-wireless') continue
      const ssid = ssidText(settings['802-11-wireless'] && settings['802-11-wireless'].ssid)
      if (ssid) saved.push({ path: p, ssid, id: String(settings.connection.id || ssid) })
    }
    savedConns = saved
  }

  /** Estado resumido para a mensagem controls (aba Note) */
  async function controls() {
    const [{ wired, wifi }, enabled] = await Promise.all([devices(), bus.getProp(NM, NM_PATH, NM, 'WirelessEnabled')])
    let name = null
    if (wifi && enabled) {
      const apPath = await bus.getProp(NM, wifi.path, WIRELESS, 'ActiveAccessPoint')
      if (typeof apPath === 'string' && apPath !== '/') { const a = await readAp(apPath); name = a ? a.ssid || null : null }
    }
    const cableOn = Boolean(wired && wired.props.State === STATE_ACTIVATED)
    const speed = cableOn && wired ? await bus.getProp(NM, wired.path, WIRED, 'Speed') : null
    return {
      wifi: { available: Boolean(wifi), on: Boolean(wifi && enabled), name },
      cable: { connected: cableOn, speed: cableOn && typeof speed === 'number' && speed > 0 ? speed : null },
    }
  }

  /** Ping sem travar: dispara se não houver um rodando; o resultado vale na próxima mensagem @param {'internet' | 'router'} kind @param {string | null} target */
  function updatePing(kind, target) {
    if (!target) { pings[kind] = null; return }
    if (pinging[kind]) return
    pinging[kind] = true
    pingImpl(target).then((ms) => { pings[kind] = ms }).catch(() => { pings[kind] = -1 }).finally(() => { pinging[kind] = false })
  }

  /** Mensagem network @param {boolean} [lists] relê redes por perto e salvas */
  async function readNetwork(lists = false) {
    const [{ wired, wifi }, enabled] = await Promise.all([devices(), bus.getProp(NM, NM_PATH, NM, 'WirelessEnabled')])
    if (lists) await readLists(wifi ? wifi.path : null)
    const [cableAddr, wifiAddr] = await Promise.all([addressOf(wired), addressOf(wifi)])
    const cableOn = Boolean(wired && wired.props.State === STATE_ACTIVATED)
    const cableSpeed = wired ? await bus.getProp(NM, wired.path, WIRED, 'Speed') : null
    let active = null
    let bitrate = null
    if (wifi && wifi.props.State === STATE_ACTIVATED) {
      const w = await bus.getAll(NM, wifi.path, WIRELESS)
      if (w && typeof w.ActiveAccessPoint === 'string' && w.ActiveAccessPoint !== '/') active = await readAp(w.ActiveAccessPoint)
      bitrate = w && Number(w.Bitrate) > 0 ? Math.round(Number(w.Bitrate) / 1000) : null
    }
    updatePing('internet', PING_INTERNET)
    updatePing('router', cableAddr.gateway || wifiAddr.gateway)
    const savedNames = savedConns.map((c) => c.ssid)
    return {
      type: 'network',
      cable: wired ? { connected: cableOn, ip: cableAddr.ip, speed: cableOn && typeof cableSpeed === 'number' && cableSpeed > 0 ? cableSpeed : null, name: String(wired.props.Interface || 'Cabo') } : null,
      wifi: {
        available: Boolean(wifi),
        on: Boolean(wifi && enabled),
        connected: Boolean(active),
        ssid: active ? active.ssid : null,
        signal: active ? active.signal : null,
        band: active ? bandOf(active.frequency) : null,
        ip: wifiAddr.ip,
        speed: bitrate,
      },
      tailscale: tailscaleFrom(interfaces()),
      ping: { internet: pings.internet, router: pings.router },
      nearby: nearbyList(aps, savedNames),
      saved: [...new Set(savedNames)],
      scanError: null,
      scanning,
    }
  }

  async function sendNetwork(lists = false) {
    try { send(await readNetwork(lists)) } catch (e) { log(`Rede: ${e}`) }
  }

  function soon(ms = SOON_MS) {
    if (soonTimer) clearTimeout(soonTimer)
    soonTimer = setTimeout(() => { soonTimer = null; if (watching) sendNetwork(true) }, ms)
  }

  /** Tela "Rede" aberta/fechada @param {boolean} on */
  function setWatch(on) {
    watching = on
    if (!on) {
      if (timer) { clearInterval(timer); timer = null }
      if (soonTimer) { clearTimeout(soonTimer); soonTimer = null }
      return
    }
    tick = 0
    sendNetwork(true)
    soon() // o ping chega em menos de 1 s
    if (!timer) timer = setInterval(() => { tick++; sendNetwork(tick % LIST_EVERY === 0) }, NET_MS)
  }

  /** Liga/desliga o Wi-Fi (WirelessEnabled; o polkit libera para a sessão ativa) @param {boolean} on */
  async function setRadio(on) {
    try { await bus.setProp(NM, NM_PATH, NM, 'WirelessEnabled', 'b', Boolean(on)) } catch (e) { log(`Wi-Fi (rádio): ${e instanceof Error ? e.message : e}`) }
    if (onControlsChange) setTimeout(onControlsChange, 700)
    if (watching) soon()
  }

  async function wifiDevicePath() {
    const { wifi } = await devices()
    return wifi ? wifi.path : null
  }

  /** Busca agora (RequestScan); relê 3 vezes a cada 2 s */
  async function scan() {
    if (scanning) return
    const dev = await wifiDevicePath()
    if (!dev) return
    const r = await bus.call({ destination: NM, path: dev, interface: WIRELESS, member: 'RequestScan', signature: 'a{sv}', body: [{}] })
    if (!r) { await sendNetwork(true); return } // o NM limita as buscas: mostra o que tem
    scanning = true
    scanTick = 0
    await sendNetwork(false)
    if (scanTimer) clearInterval(scanTimer)
    scanTimer = setInterval(() => {
      scanTick++
      if (scanTick >= SCAN_TICKS) { scanning = false; if (scanTimer) clearInterval(scanTimer); scanTimer = null }
      sendNetwork(true)
    }, SCAN_TICK_MS)
  }

  /** Conectar numa rede salva (o nome tem que estar entre as salvas) @param {unknown} name */
  async function connectSaved(name) {
    const conn = savedConns.find((c) => c.ssid === name || c.id === name)
    const dev = await wifiDevicePath()
    if (!conn || !dev) return
    await bus.call({ destination: NM, path: NM_PATH, interface: NM, member: 'ActivateConnection', signature: 'ooo', body: [conn.path, dev, '/'] })
    if (watching) soon(3000)
  }

  /** Esquecer: só conexão salva @param {unknown} name */
  async function forget(name) {
    const list = savedConns.filter((c) => c.ssid === name || c.id === name)
    for (const c of list) {
      const r = await bus.call({ destination: NM, path: c.path, interface: CONNECTION, member: 'Delete' })
      if (!r) log('Wi-Fi: o NetworkManager não esqueceu a rede')
    }
    await sendNetwork(true)
  }

  /** @param {string} ssid @param {boolean} ok @param {string | null} reason */
  function joinResult(ssid, ok, reason) {
    send({ type: 'wifiJoinResult', ssid, ok, reason: ok ? null : reason })
  }

  /** @param {boolean} ok @param {string | null} reason */
  async function finishJoin(ok, reason) {
    const j = join
    join = null
    if (!j) return
    clearInterval(j.timer)
    if (!ok && j.created) await bus.call({ destination: NM, path: j.created, interface: CONNECTION, member: 'Delete' }) // só a conexão criada agora
    joinResult(j.ssid, ok, reason)
    await sendNetwork(true)
    if (onControlsChange) onControlsChange()
  }

  /**
   * wifiJoin: rede da última busca (ou oculta), senha conferida; quem entra na rede é o NetworkManager.
   * @param {{ ssid?: unknown, password?: unknown, hidden?: unknown, security?: unknown }} msg
   */
  async function joinNetwork(msg) {
    const ssid = String(msg.ssid ?? '')
    const hidden = Boolean(msg.hidden)
    let security = String(msg.security ?? '')
    let password = typeof msg.password === 'string' ? msg.password : ''
    try {
      const dev = await wifiDevicePath()
      if (!dev) return joinResult(ssid, false, 'unavailable')
      if (join) return joinResult(ssid, false, 'busy')
      const bad = ssidProblem(ssid)
      if (bad) return joinResult(ssid, false, bad)
      if (!['open', 'wpa2', 'wpa3'].includes(security)) return joinResult(ssid, false, 'security')
      const { Variant } = require('@particle/dbus-next')
      let activePath = null
      let created = null
      const saved = savedConns.find((c) => c.ssid === ssid)
      if (saved) {
        // já existe: só conecta, sem mexer nela
        const r = await bus.call({ destination: NM, path: NM_PATH, interface: NM, member: 'ActivateConnection', signature: 'ooo', body: [saved.path, dev, '/'] })
        activePath = r ? r[0] : null
      } else {
        let apPath = '/'
        if (!hidden) {
          // vale o que o NetworkManager leu da rede, não o que a interface mandou
          const near = aps.filter((a) => a.ssid === ssid).sort((a, b) => b.signal - a.signal)[0]
          if (!near) return joinResult(ssid, false, 'not-found')
          if (!['open', 'wpa2', 'wpa3'].includes(near.security)) return joinResult(ssid, false, 'security')
          security = near.security
          apPath = near.path
        }
        const problem = passwordProblem(security, password)
        if (problem) return joinResult(ssid, false, problem)
        const settings = joinSettings({ ssid, security: /** @type {'open' | 'wpa2' | 'wpa3'} */ (security), password, hidden }, Variant)
        const r = await bus.call({ destination: NM, path: NM_PATH, interface: NM, member: 'AddAndActivateConnection', signature: 'a{sa{sv}}oo', body: [settings, dev, apPath] })
        if (r) { created = r[0]; activePath = r[1] }
      }
      if (!activePath) return joinResult(ssid, false, 'connect-failed')
      const start = Date.now()
      join = {
        ssid, active: activePath, created, secured: security !== 'open', start,
        timer: setInterval(async () => {
          const j = join
          if (!j) return
          const state = await bus.getProp(NM, j.active, ACTIVE, 'State')
          if (state === ACTIVE_ACTIVATED) await finishJoin(true, null)
          else if (state === ACTIVE_DEACTIVATED || state === undefined) await finishJoin(false, j.secured ? 'wrong-password' : 'connect-failed')
          else if (Date.now() - j.start > JOIN_MS) await finishJoin(false, 'timeout')
        }, JOIN_POLL_MS),
      }
    } catch (e) {
      log(`Wi-Fi (entrar): ${e instanceof Error ? e.name : 'erro'}`) // só o tipo: nada que possa carregar a senha
      joinResult(ssid, false, 'connect-failed')
    } finally {
      password = ''
    }
  }

  /** Mensagens wifiScan, wifiJoin, wifiForget, wifiConnect @param {any} msg */
  async function handle(msg) {
    switch (msg.type) {
      case 'wifiScan': return scan()
      case 'wifiJoin': return joinNetwork(msg)
      case 'wifiForget': return forget(msg.ssid)
      case 'wifiConnect': return connectSaved(msg.name)
    }
  }

  function stop() {
    setWatch(false)
    if (scanTimer) { clearInterval(scanTimer); scanTimer = null }
    if (join) { clearInterval(join.timer); join = null }
  }

  return { controls, readNetwork, setWatch, setRadio, handle, stop }
}

module.exports = { createNetwork, apSecurity, bandOf, nearbyList, parsePing, passwordProblem, ssidProblem, joinSettings, ipv4Of, tailscaleFrom, ssidText }
