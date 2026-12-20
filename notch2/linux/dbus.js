// @ts-check
'use strict'
// D-Bus do host: barramento da sessão (MPRIS) e do sistema (NetworkManager, UPower, BlueZ, logind), pelo @particle/dbus-next (só JS).
// Endereços: DBUS_SESSION_BUS_ADDRESS e DBUS_SYSTEM_BUS_ADDRESS (os testes trocam pelo barramento falso).
// Conecta na primeira vez que alguém precisa; sem barramento, as chamadas devolvem null (uma linha no log) e o host segue.
// Chamadas por mensagem crua (sem introspecção): menos tráfego e nada de XML. Sinais por AddMatch + filtro aqui.

/** @typedef {import('@particle/dbus-next').MessageBus} MessageBus */
/** @typedef {{ sender?: string, path?: string, pathNamespace?: string, interface?: string, member?: string, arg0?: string, arg0namespace?: string }} SignalMatch */
/** @typedef {{ sender: string, path: string, interface: string, member: string, body: any[] }} SignalMessage */

const CALL_TIMEOUT_MS = 5000

/**
 * Tira os Variant do dbus-next (recursivo): { signature, value } vira só o valor; BigInt vira número; Buffer (ay) fica Buffer.
 * @param {any} v
 * @returns {any}
 */
function unwrap(v) {
  if (v === null || v === undefined) return v
  if (typeof v === 'bigint') return Number(v)
  if (Buffer.isBuffer(v)) return v
  if (Array.isArray(v)) return v.map(unwrap)
  if (typeof v === 'object') {
    if (typeof v.signature === 'string' && 'value' in v && Object.keys(v).length === 2) return unwrap(v.value)
    /** @type {Record<string, any>} */
    const out = {}
    for (const [k, val] of Object.entries(v)) out[k] = unwrap(val)
    return out
  }
  return v
}

/** Regra do AddMatch para um sinal @param {SignalMatch} m */
function matchRule(m) {
  const parts = ["type='signal'"]
  if (m.sender) parts.push(`sender='${m.sender}'`)
  if (m.path) parts.push(`path='${m.path}'`)
  if (m.pathNamespace) parts.push(`path_namespace='${m.pathNamespace}'`)
  if (m.interface) parts.push(`interface='${m.interface}'`)
  if (m.member) parts.push(`member='${m.member}'`)
  if (m.arg0) parts.push(`arg0='${m.arg0}'`)
  if (m.arg0namespace) parts.push(`arg0namespace='${m.arg0namespace}'`)
  return parts.join(',')
}

/**
 * A mensagem casa com o filtro? (sender só é comparado quando o filtro é um nome único ":1.x"; nome conhecido vira único no barramento)
 * @param {SignalMatch} m @param {SignalMessage} msg
 */
function signalMatches(m, msg) {
  if (m.sender && m.sender.startsWith(':') && msg.sender !== m.sender) return false
  if (m.path && msg.path !== m.path) return false
  if (m.pathNamespace && !(msg.path === m.pathNamespace || String(msg.path).startsWith(m.pathNamespace.replace(/\/$/, '') + '/'))) return false
  if (m.interface && msg.interface !== m.interface) return false
  if (m.member && msg.member !== m.member) return false
  const arg0 = Array.isArray(msg.body) ? msg.body[0] : undefined
  if (m.arg0 && arg0 !== m.arg0) return false
  if (m.arg0namespace && !(arg0 === m.arg0namespace || String(arg0).startsWith(m.arg0namespace + '.'))) return false
  return true
}

/**
 * Um barramento (sessão ou sistema), conectado sob demanda.
 * @param {'session' | 'system'} kind
 * @param {{ log: ((m: string) => void) & { once?: (key: string, m: string) => void }, connect?: () => MessageBus }} options
 */
function createBus(kind, { log, connect }) {
  /** @type {MessageBus | null} */
  let bus = null
  let failed = false
  /** @type {{ match: SignalMatch, rule: string, handler: (msg: SignalMessage) => void }[]} */
  let subscriptions = []

  function logOnce(message) {
    if (log.once) log.once(`dbus-${kind}`, message); else log(message)
  }

  /** @returns {MessageBus | null} */
  function get() {
    if (bus) return bus
    if (failed) return null
    try {
      const dbus = require('@particle/dbus-next')
      bus = connect ? connect() : kind === 'system' ? dbus.systemBus() : dbus.sessionBus()
      bus.on('error', (e) => { logOnce(`D-Bus (${kind}): ${e && e.message ? e.message : e}`); drop() })
      bus.on('message', onMessage)
      return bus
    } catch (e) {
      failed = true
      logOnce(`D-Bus (${kind}) indisponível: ${e instanceof Error ? e.message : e}`)
      return null
    }
  }

  /** Conexão caiu: as próximas chamadas tentam de novo (as inscrições se refazem) */
  function drop() {
    const old = bus
    bus = null
    if (old) { try { old.disconnect() } catch {} }
  }

  /** @param {any} msg */
  function onMessage(msg) {
    if (!msg || msg.type !== 4) return // 4 = SIGNAL
    /** @type {SignalMessage} */
    const signal = { sender: msg.sender, path: msg.path, interface: msg.interface, member: msg.member, body: unwrap(msg.body || []) }
    for (const s of subscriptions) {
      if (signalMatches(s.match, signal)) {
        try { s.handler(signal) } catch (e) { log(`D-Bus (${kind}) sinal ${signal.member}: ${e}`) }
      }
    }
  }

  /**
   * Chama um método. Devolve o corpo da resposta já sem Variant, ou null se falhar (com throwErrors, lança o erro do D-Bus).
   * @param {{ destination: string, path: string, interface: string, member: string, signature?: string, body?: any[] }} call
   * @param {{ throwErrors?: boolean, timeoutMs?: number }} [options]
   * @returns {Promise<any[] | null>}
   */
  async function call(call, { throwErrors = false, timeoutMs = CALL_TIMEOUT_MS } = {}) {
    const b = get()
    if (!b) { if (throwErrors) throw new Error('sem D-Bus'); return null }
    const { Message } = require('@particle/dbus-next')
    /** @type {NodeJS.Timeout | undefined} */
    let timer
    try {
      const reply = await Promise.race([
        b.call(new Message({ ...call, body: call.body || [], signature: call.signature || '' })),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`sem resposta em ${timeoutMs} ms`)), timeoutMs) }),
      ])
      return reply ? unwrap(/** @type {any} */ (reply).body || []) : []
    } catch (e) {
      if (throwErrors) throw e
      return null
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  /** Todas as propriedades de uma interface (objeto simples) ou null @param {string} destination @param {string} path @param {string} iface */
  async function getAll(destination, path, iface) {
    const r = await call({ destination, path, interface: 'org.freedesktop.DBus.Properties', member: 'GetAll', signature: 's', body: [iface] })
    return r && r[0] && typeof r[0] === 'object' ? /** @type {Record<string, any>} */ (r[0]) : null
  }

  /** Uma propriedade (undefined se falhar) @param {string} destination @param {string} path @param {string} iface @param {string} name */
  async function getProp(destination, path, iface, name) {
    const r = await call({ destination, path, interface: 'org.freedesktop.DBus.Properties', member: 'Get', signature: 'ss', body: [iface, name] })
    return r ? r[0] : undefined
  }

  /**
   * Grava uma propriedade (lança o erro do D-Bus, para quem chama decidir o que fazer)
   * @param {string} destination @param {string} path @param {string} iface @param {string} name @param {string} signature @param {any} value
   */
  async function setProp(destination, path, iface, name, signature, value) {
    const { Variant } = require('@particle/dbus-next')
    await call({ destination, path, interface: 'org.freedesktop.DBus.Properties', member: 'Set', signature: 'ssv', body: [iface, name, new Variant(signature, value)] }, { throwErrors: true })
  }

  /**
   * Escuta um sinal. Devolve a função que cancela (tira o AddMatch).
   * @param {SignalMatch} match @param {(msg: SignalMessage) => void} handler
   */
  function onSignal(match, handler) {
    const rule = matchRule(match)
    const sub = { match, rule, handler }
    subscriptions.push(sub)
    call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'AddMatch', signature: 's', body: [rule] })
    return () => {
      subscriptions = subscriptions.filter((s) => s !== sub)
      if (bus) call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'RemoveMatch', signature: 's', body: [rule] })
    }
  }

  /** Nomes no barramento (ListNames) */
  async function listNames() {
    const r = await call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'ListNames' })
    return r && Array.isArray(r[0]) ? /** @type {string[]} */ (r[0]) : []
  }

  /** Dono (nome único) de um nome conhecido, ou null @param {string} name */
  async function nameOwner(name) {
    const r = await call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'GetNameOwner', signature: 's', body: [name] })
    return r && typeof r[0] === 'string' ? r[0] : null
  }

  function close() {
    subscriptions = []
    drop()
  }

  return { get, call, getAll, getProp, setProp, onSignal, listNames, nameOwner, close, get connected() { return Boolean(bus) } }
}

/** @typedef {ReturnType<typeof createBus>} Bus */

const LOGIND_CAN_TIMEOUT_MS = 2000

/**
 * Pergunta ao logind se a ação é possível (CanHibernate, CanSuspend...): devolve o texto ("yes", "no", "na", "challenge")
 * ou null se o barramento falhar ou não responder em 2 s.
 * @param {{ call: Bus['call'] }} bus barramento do sistema
 * @param {'CanHibernate' | 'CanSuspend' | 'CanReboot' | 'CanPowerOff'} member
 * @returns {Promise<string | null>}
 */
async function logindCan(bus, member) {
  const r = await bus.call({ destination: 'org.freedesktop.login1', path: '/org/freedesktop/login1', interface: 'org.freedesktop.login1.Manager', member }, { timeoutMs: LOGIND_CAN_TIMEOUT_MS })
  return r && typeof r[0] === 'string' ? r[0] : null
}

module.exports = { createBus, unwrap, matchRule, signalMatches, logindCan }
