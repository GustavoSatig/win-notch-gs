'use strict'
// Barramento falso em memória com a mesma cara do dbus.js (createBus): os testes no Windows usam no lugar do D-Bus.
// objects: { [destino]: { [caminho]: { [interface]: { propriedades } } } }; methods: { 'destino|caminho|interface.membro': (body) => resposta }
// emit(msg) entrega um sinal como o barramento real entregaria (com o mesmo filtro do dbus.js).

const { signalMatches } = require('../../dbus')

function createMemoryBus({ objects = {}, methods = {}, owners = {} } = {}) {
  const subs = []
  const calls = []
  const sets = []

  function props(dest, path, iface) {
    const o = objects[dest] && objects[dest][path]
    return o && o[iface] ? o[iface] : null
  }

  return {
    calls,
    sets,
    objects,
    get: () => ({}),
    async call(c, opts = {}) {
      calls.push(c)
      const key = `${c.destination}|${c.path}|${c.interface}.${c.member}`
      const fn = methods[key] || methods[`*|*|${c.interface}.${c.member}`]
      if (!fn) { if (opts.throwErrors) throw new Error(`sem método ${key}`); return null }
      try { return await fn(c.body || [], c) } catch (e) { if (opts.throwErrors) throw e; return null }
    },
    async getAll(dest, path, iface) {
      calls.push({ destination: dest, path, interface: 'org.freedesktop.DBus.Properties', member: 'GetAll', body: [iface] })
      const p = props(dest, path, iface)
      return p ? { ...p } : null
    },
    async getProp(dest, path, iface, name) {
      calls.push({ destination: dest, path, interface: 'org.freedesktop.DBus.Properties', member: 'Get', body: [iface, name] })
      const p = props(dest, path, iface)
      return p ? p[name] : undefined
    },
    async setProp(dest, path, iface, name, _sig, value) {
      sets.push({ dest, path, iface, name, value })
      const p = props(dest, path, iface)
      if (!p) throw new Error('sem objeto')
      if (methods[`set|${iface}.${name}`]) await methods[`set|${iface}.${name}`](value)
      p[name] = value
    },
    onSignal(match, handler) {
      const s = { match, handler }
      subs.push(s)
      return () => { const i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1) }
    },
    async listNames() { return Object.keys(objects) },
    async nameOwner(name) { return owners[name] || null },
    emit(msg) { for (const s of [...subs]) if (signalMatches(s.match, msg)) s.handler(msg) },
    close() {},
    get subscriptions() { return subs.length },
  }
}

module.exports = { createMemoryBus }
