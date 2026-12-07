'use strict'
// Serviço D-Bus falso de verdade (para os testes no WSL, num barramento privado): responde Properties (Get, GetAll, Set),
// ObjectManager.GetManagedObjects e os métodos que cada falso declara, e emite PropertiesChanged quando uma propriedade muda.
// objects: { [caminho]: { [interface]: { props: { Nome: [assinatura, valor] }, methods: { Membro: { out, fn(body) } } } } }

const { Message, Variant } = require('@particle/dbus-next')

/** @param {any} bus @param {Record<string, Record<string, any>>} objects */
function serve(bus, objects) {
  const reply = (msg, sig, body) => bus.send(Message.newMethodReturn(msg, sig, body))
  const fail = (msg, name, text) => bus.send(Message.newError(msg, name, text))
  const variants = (props) => Object.fromEntries(Object.entries(props || {}).map(([k, [sig, v]]) => [k, new Variant(sig, v)]))

  bus.addMethodHandler((msg) => {
    if (msg.type !== 1) return false
    const obj = objects[msg.path]
    if (msg.interface === 'org.freedesktop.DBus.Introspectable') { reply(msg, 's', ['<node/>']); return true }
    if (msg.interface === 'org.freedesktop.DBus.ObjectManager' && msg.member === 'GetManagedObjects') {
      const out = {}
      for (const [p, ifaces] of Object.entries(objects)) {
        if (p === '/') continue
        out[p] = Object.fromEntries(Object.entries(ifaces).map(([i, d]) => [i, variants(d.props)]))
      }
      reply(msg, 'a{oa{sa{sv}}}', [out])
      return true
    }
    if (msg.interface === 'org.freedesktop.DBus.Properties') {
      const [iface, name, value] = msg.body
      const d = obj && obj[iface]
      if (!d) { fail(msg, 'org.freedesktop.DBus.Error.UnknownInterface', iface); return true }
      if (msg.member === 'GetAll') { reply(msg, 'a{sv}', [variants(d.props)]); return true }
      const prop = d.props && d.props[name]
      if (!prop) { fail(msg, 'org.freedesktop.DBus.Error.UnknownProperty', name); return true }
      if (msg.member === 'Get') { reply(msg, 'v', [new Variant(prop[0], prop[1])]); return true }
      if (msg.member === 'Set') {
        Promise.resolve(d.onSet ? d.onSet(name, value.value) : undefined)
          .then(() => { set(msg.path, iface, name, value.value); reply(msg, '', []) })
          .catch((e) => fail(msg, e.dbusName || 'org.freedesktop.DBus.Error.Failed', e.message))
        return true
      }
    }
    const m = obj && obj[msg.interface] && obj[msg.interface].methods && obj[msg.interface].methods[msg.member]
    if (!m) return false
    Promise.resolve()
      .then(() => m.fn(msg.body || [], msg))
      .then((res) => reply(msg, m.out || '', res || []))
      .catch((e) => fail(msg, e.dbusName || 'org.freedesktop.DBus.Error.Failed', e.message))
    return true
  })

  /** Muda uma propriedade e emite PropertiesChanged @param {string} path @param {string} iface @param {string} name @param {any} value */
  function set(path, iface, name, value) {
    const prop = objects[path][iface].props[name]
    prop[1] = value
    bus.send(Message.newSignal(path, 'org.freedesktop.DBus.Properties', 'PropertiesChanged', 'sa{sv}as', [iface, { [name]: new Variant(prop[0], value) }, []]))
  }

  /** Emite um sinal qualquer @param {string} path @param {string} iface @param {string} member @param {string} sig @param {any[]} body */
  function signal(path, iface, member, sig, body) {
    bus.send(Message.newSignal(path, iface, member, sig, body))
  }

  return { set, signal, objects }
}

/** Erro com nome do D-Bus @param {string} name @param {string} text */
function dbusError(name, text) {
  const e = new Error(text)
  e.dbusName = name
  return e
}

module.exports = { serve, dbusError }
