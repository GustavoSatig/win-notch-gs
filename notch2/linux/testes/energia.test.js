'use strict'
// Energia pelo notch no Linux (power.js, launch.js, capabilities.js, dbus.js). Relógio, timer, lançador e barramento falsos:
// nada aqui reinicia, desliga, suspende ou hiberna de verdade.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createPowerCountdown, hibernateAllowed } = require('../power')
const { buildCapabilities } = require('../capabilities')
const { launchTable, resolveLaunch, createLauncher } = require('../launch')
const { createBus, logindCan } = require('../dbus')
const { createMemoryBus } = require('./fakes/memory-bus')

/** Relógio e timer falsos: o tempo só anda quando o teste manda */
function fakeClock() {
  let t = 1_000_000
  let nextId = 1
  /** @type {Map<number, { at: number, fn: () => void }>} */ const timers = new Map()
  return {
    now: () => t,
    setTimer: (fn, ms) => { const id = nextId++; timers.set(id, { at: t + ms, fn }); return id },
    clearTimer: (id) => { timers.delete(id) },
    /** anda o relógio e dispara os timers vencidos, na ordem */
    advance(ms) {
      t += ms
      for (const [id, x] of [...timers.entries()].sort((a, b) => a[1].at - b[1].at)) {
        if (x.at <= t) { timers.delete(id); x.fn() }
      }
    },
    /** relógio anda sem disparar timer (notebook dormiu) */
    jump(ms) { t += ms },
    fire() { for (const [id, x] of [...timers.entries()]) { timers.delete(id); x.fn() } },
    get pending() { return timers.size },
  }
}

function setup(over = {}) {
  const clock = fakeClock()
  const sent = []
  const launched = []
  const lines = []
  const power = createPowerCountdown({
    send: (m) => sent.push(m),
    launch: (t) => { launched.push(t); return true },
    log: (m) => lines.push(m),
    now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer,
    ...over,
  })
  return { clock, sent, launched, lines, power }
}

test('powerAsk: manda remotePower com origin notch e until em 10 s, e executa no fim', () => {
  const { clock, sent, launched, lines, power } = setup()
  const t0 = clock.now()
  assert.equal(power.ask('shutdown'), true)
  assert.deepEqual(sent, [{ type: 'remotePower', action: 'shutdown', until: t0 + 10_000, origin: 'notch' }])
  assert.equal(power.active, 'shutdown')
  clock.advance(9_999)
  assert.deepEqual(launched, [])
  clock.advance(1)
  assert.deepEqual(launched, ['shutdown'])
  assert.deepEqual(sent[1], { type: 'remotePower', action: null })
  assert.equal(power.active, null)
  assert.equal(clock.pending, 0)
  assert.ok(lines.includes('Energia: shutdown em 10 s (notch)'))
  assert.ok(lines.includes('Energia: shutdown (notch)'))
})

test('reiniciar e sair também têm contagem; suspender, hibernar, bloquear e ação torta não', () => {
  for (const a of ['restart', 'signout']) {
    const { clock, launched, power } = setup()
    assert.equal(power.ask(a), true)
    clock.advance(10_000)
    assert.deepEqual(launched, [a])
  }
  const { sent, launched, power, lines } = setup()
  for (const a of ['sleep', 'hibernate', 'lock', 'notchQuit', '', undefined, null, 42, {}, 'rm -rf']) assert.equal(power.ask(a), false)
  assert.deepEqual(sent, [])
  assert.deepEqual(launched, [])
  assert.equal(lines.length, 10)
})

test('Agora: executa já, uma vez só, e o timer não executa de novo', () => {
  const { clock, sent, launched, lines, power } = setup()
  power.ask('restart')
  clock.advance(3_000)
  assert.equal(power.now(), true)
  assert.deepEqual(launched, ['restart'])
  assert.deepEqual(sent[1], { type: 'remotePower', action: null })
  assert.ok(lines.includes('Energia: restart agora (notch)'))
  assert.equal(power.now(), false) // sem contagem: ignorado
  clock.advance(20_000)
  assert.deepEqual(launched, ['restart'])
})

test('Cancelar: some o cartão, não executa e o timer sai', () => {
  const { clock, sent, launched, lines, power } = setup()
  power.ask('shutdown')
  clock.advance(4_000)
  assert.equal(power.cancel(), true)
  assert.deepEqual(sent.at(-1), { type: 'remotePower', action: null })
  assert.equal(clock.pending, 0)
  clock.advance(60_000)
  assert.deepEqual(launched, [])
  assert.ok(lines.some((l) => l.startsWith('Energia: shutdown cancelada (')))
  assert.equal(power.cancel(), false) // sem contagem: nada
  assert.equal(sent.length, 2)
})

test('uma contagem por vez: segundo pedido é ignorado e logado', () => {
  const { clock, sent, launched, lines, power } = setup()
  power.ask('restart')
  assert.equal(power.ask('shutdown'), false)
  assert.equal(sent.length, 1)
  assert.ok(lines.some((l) => l.includes('já há uma contagem')))
  clock.advance(10_000)
  assert.deepEqual(launched, ['restart'])
  // depois de acabar, aceita outra
  assert.equal(power.ask('shutdown'), true)
})

test('recusa sem interface aberta e em tela cheia; depois de liberar, aceita', () => {
  let ui = false
  let fs_ = true
  const { sent, power, lines } = setup({ uiReady: () => ui, fullscreen: () => fs_ })
  assert.equal(power.ask('shutdown'), false)
  ui = true
  assert.equal(power.ask('shutdown'), false)
  assert.deepEqual(sent, [])
  assert.ok(lines.some((l) => l.includes('interface fechada')))
  assert.ok(lines.some((l) => l.includes('tela cheia')))
  fs_ = false
  assert.equal(power.ask('shutdown'), true)
})

test('tela cheia na tela do notch cancela a contagem; sair da tela cheia não mexe', () => {
  const { sent, launched, clock, power } = setup()
  power.onFullscreen(false) // sem contagem: nada
  assert.deepEqual(sent, [])
  power.ask('restart')
  power.onFullscreen(false)
  assert.equal(power.active, 'restart')
  power.onFullscreen(true)
  assert.equal(power.active, null)
  assert.deepEqual(sent.at(-1), { type: 'remotePower', action: null })
  clock.advance(30_000)
  assert.deepEqual(launched, [])
})

test('fechar o notch cancela a contagem (e é seguro chamar duas vezes)', () => {
  const { sent, launched, clock, power, lines } = setup()
  power.ask('shutdown')
  power.stop()
  power.stop()
  assert.equal(power.active, null)
  assert.equal(sent.filter((m) => m.action === null).length, 1)
  assert.ok(lines.some((l) => l.includes('notch fechando')))
  clock.advance(30_000)
  assert.deepEqual(launched, [])
})

test('relógio andou muito além do prazo (notebook dormiu): cancela em vez de desligar', () => {
  const { clock, sent, launched, lines, power } = setup()
  power.ask('shutdown')
  clock.jump(10 * 60_000)
  clock.fire()
  assert.deepEqual(launched, [])
  assert.deepEqual(sent.at(-1), { type: 'remotePower', action: null })
  assert.ok(lines.some((l) => l.includes('relógio andou')))
  // atraso pequeno do timer ainda executa
  const b = setup()
  b.power.ask('shutdown')
  b.clock.jump(10_000 + 1_500)
  b.clock.fire()
  assert.deepEqual(b.launched, ['shutdown'])
})

test('interface recarregou (ready): resend manda a contagem de novo com o mesmo until; sem contagem não manda nada', () => {
  const { sent, power, clock } = setup()
  power.resend()
  assert.deepEqual(sent, [])
  const t0 = clock.now()
  power.ask('signout')
  clock.advance(2_000)
  power.resend()
  assert.deepEqual(sent.at(-1), { type: 'remotePower', action: 'signout', until: t0 + 10_000, origin: 'notch' })
})

test('lançador que falha ou lança erro: loga e não derruba a contagem seguinte', () => {
  const lines = []
  const clock = fakeClock()
  const power = createPowerCountdown({ send: () => {}, launch: () => { throw new Error('boom') }, log: (m) => lines.push(m), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer })
  power.ask('restart')
  clock.advance(10_000)
  assert.ok(lines.some((l) => l.includes('falhou: boom')))
  assert.equal(power.active, null)
  const p2 = createPowerCountdown({ send: () => {}, launch: () => false, log: (m) => lines.push(m), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer })
  p2.ask('shutdown')
  clock.advance(10_000)
  assert.ok(lines.some((l) => l.includes('shutdown não executou')))
})

// ---------- launch.js ----------
test('launch: hibernate = systemctl hibernate, e o lançador de gravador roda só o comando certo', () => {
  const exists = (names) => (p) => names.some((n) => p === path.join('/usr/bin', n))
  for (const wm of ['i3', 'cinnamon', 'other']) {
    assert.deepEqual(resolveLaunch('hibernate', launchTable(wm), '/usr/bin', exists(['systemctl'])), { cmd: path.join('/usr/bin', 'systemctl'), args: ['hibernate'] })
  }
  const calls = []
  const spawnImpl = (cmd, args) => { calls.push([cmd, args]); return { on() {}, unref() {} } }
  const l = createLauncher({ wm: 'i3', log: () => {}, pathVar: '/usr/bin', exists: exists(['systemctl']), spawnImpl })
  assert.equal(l('hibernate'), true)
  assert.deepEqual(calls, [[path.join('/usr/bin', 'systemctl'), ['hibernate']]])
})

// ---------- capacidades ----------
test('capacidades: powerCountdown sempre true; hibernate só com canHibernate', () => {
  const base = buildCapabilities({ version: 'x', hasNvidiaSmi: false })
  assert.equal(base.caps.powerCountdown, true)
  assert.equal(base.caps.hibernate, false)
  assert.equal(buildCapabilities({ version: 'x', hasNvidiaSmi: false, canHibernate: true }).caps.hibernate, true)
  assert.equal(buildCapabilities({ version: 'x', hasNvidiaSmi: false, canHibernate: false }).caps.hibernate, false)
})

// ---------- logind CanHibernate ----------
const CAN = 'org.freedesktop.login1|/org/freedesktop/login1|org.freedesktop.login1.Manager.CanHibernate'

test('CanHibernate: yes vale; challenge, no, na e valor torto não', async () => {
  for (const [answer, expected] of [['yes', true], ['challenge', false], ['no', false], ['na', false], ['', false]]) {
    const bus = createMemoryBus({ methods: { [CAN]: () => [answer] } })
    const v = await logindCan(bus, 'CanHibernate')
    assert.equal(v, answer)
    assert.equal(hibernateAllowed(v), expected, answer)
  }
  assert.equal(hibernateAllowed(null), false)
  assert.equal(hibernateAllowed(undefined), false)
  assert.equal(hibernateAllowed(true), false)
})

test('CanHibernate: erro do barramento = null = sem hibernar; a chamada pede no máximo 2 s', async () => {
  const bus = createMemoryBus({}) // sem o método: a chamada devolve null
  const v = await logindCan(bus, 'CanHibernate')
  assert.equal(v, null)
  assert.equal(hibernateAllowed(v), false)
  const seen = []
  const spy = { call: async (c, o) => { seen.push([c, o]); return ['yes'] } }
  await logindCan(spy, 'CanHibernate')
  assert.equal(seen[0][1].timeoutMs, 2000)
  assert.equal(seen[0][0].member, 'CanHibernate')
  assert.equal(seen[0][0].interface, 'org.freedesktop.login1.Manager')
})

test('CanHibernate: logind que não responde estoura em 2 s (barramento real do dbus.js, conexão falsa) e vira null', async () => {
  require('@particle/dbus-next') // carrega antes de medir (o primeiro require é lento em disco frio)
  const fakeConn = { on() {}, call: () => new Promise(() => {}), disconnect() {} }
  const bus = createBus('system', { log: () => {}, connect: () => fakeConn })
  const t0 = Date.now()
  const v = await logindCan(bus, 'CanHibernate')
  const dt = Date.now() - t0
  assert.equal(v, null)
  assert.ok(dt >= 1900 && dt < 6000, `levou ${dt} ms`)
  bus.close()
})

// ---------- ligações do main.js (não dá para carregar o Electron aqui: confere o texto) ----------
test('main.js: rotas powerAsk, powerNow e remotePowerCancel; canHibernate nas capacidades; cancela na tela cheia e ao fechar', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  assert.match(src, /case 'powerAsk': power\.ask\(msg\.action\)/)
  assert.match(src, /case 'powerNow': power\.now\(\)/)
  assert.match(src, /case 'remotePowerCancel': power\.cancel\(\)/)
  assert.match(src, /send\(buildCapabilities\(\{[^}]*\bcanHibernate,[^}]*dockWindow: dockWindowAvailable/)
  assert.match(src, /power\.onFullscreen\(hide\)/)
  assert.match(src, /power\.stop\(\)/)
  assert.match(src, /launch: \(t\) => launchGuarded\(t\), gameOn/)
})
