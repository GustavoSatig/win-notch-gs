'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { sleepLevel, createSleep } = require('../sono')
const { createDevice } = require('../device')
const { createDock } = require('../dock')

test('nível: tela cheia manda (deep), depois Modo Jogo (light), senão awake; disabled sempre awake', () => {
  assert.equal(sleepLevel({}), 'awake')
  assert.equal(sleepLevel({ gameOn: true }), 'light')
  assert.equal(sleepLevel({ hidden: true }), 'deep')
  assert.equal(sleepLevel({ hidden: true, gameOn: true }), 'deep')
  assert.equal(sleepLevel({ hidden: true, gameOn: true, disabled: true }), 'awake')
  assert.equal(sleepLevel(), 'awake')
})

test('createSleep: só chama apply quando o nível muda e passa o anterior', () => {
  const calls = []
  const s = createSleep({ apply: (l, p) => calls.push([l, p]) })
  s.update({})
  s.update({ gameOn: true })
  s.update({ gameOn: true })
  s.update({ hidden: true, gameOn: true })
  s.update({ hidden: false, gameOn: true })
  s.update({})
  assert.deepEqual(calls, [['light', 'awake'], ['deep', 'light'], ['light', 'deep'], ['awake', 'light']])
  assert.equal(s.level, 'awake')
})

test('createSleep: apply que falha não derruba nem trava o nível; NOTCH_SLEEP=0 (disabled) nunca dorme', () => {
  const logs = []
  const s = createSleep({ apply: () => { throw new Error('x') }, log: (m) => logs.push(m) })
  s.update({ hidden: true })
  assert.equal(s.level, 'deep')
  assert.ok(logs.some((m) => m.includes('Sono: Error: x')))
  const calls = []
  const off = createSleep({ apply: (l) => calls.push(l), disabled: true })
  off.update({ hidden: true })
  assert.equal(off.level, 'awake')
  assert.deepEqual(calls, [])
})

// ---------- device: timers param no deep e voltam com o que a interface pediu ----------
function makeDevice() {
  const sent = []
  const timers = { sys: 0, ctl: 0 }
  const dev = createDevice({
    send: (m) => sent.push(m.type),
    log: () => {},
    brightness: { read: () => 50, set: async () => true },
    audio: { controls: async () => ({ volume: 10, muted: false }), setVolume: async () => {}, setMute: async () => {} },
    network: { controls: async () => ({ wifi: { available: true, on: true, name: null }, cable: { connected: false, speed: null } }), setRadio: async () => {} },
    bluetooth: { radio: async () => ({ available: true, on: true }), setRadio: async () => {} },
    system: { primeCpu: () => {}, mini: () => ({ type: 'miniSystem' }), stats: async () => { timers.sys++; return { type: 'system' } } },
    launch: () => true,
  })
  return { dev, sent, timers }
}

test('device: dormindo para os timers e não religa por pedido novo; acordar religa o que estava pedido e relê', async () => {
  const { dev, sent } = makeDevice()
  try {
    dev.setWatch(true); dev.setMini(true)
    assert.equal(dev.watching, true); assert.equal(dev.miniOn, true)
    dev.setSleeping(true)
    assert.equal(dev.watching, false); assert.equal(dev.miniOn, false)
    // pedido durante o sono (ex.: a interface liga o chip de novo): fica guardado, nada liga
    dev.setMini(false); dev.setMini(true); dev.setWatch(true)
    assert.equal(dev.watching, false); assert.equal(dev.miniOn, false)
    sent.length = 0
    dev.setSleeping(false)
    assert.equal(dev.watching, true); assert.equal(dev.miniOn, true)
    await new Promise((r) => setTimeout(r, 30))
    assert.ok(sent.includes('controls') && sent.includes('system'), 'relê ao acordar: ' + sent)
  } finally { dev.stop() }
})

test('device: pedido desligado durante o sono não volta ao acordar', () => {
  const { dev } = makeDevice()
  try {
    dev.setWatch(true); dev.setMini(true)
    dev.setSleeping(true)
    dev.setWatch(false); dev.setMini(false)
    dev.setSleeping(false)
    assert.equal(dev.watching, false); assert.equal(dev.miniOn, false)
    dev.setSleeping(false) // idempotente
  } finally { dev.stop() }
})

// ---------- dock: status periódico (relógio falso) ----------
test('dock: o status só roda acordado; ao acordar com o dock visível religa e manda o status na hora', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  let reads = 0
  const dock = createDock({
    apps: { refresh: () => {}, list: () => [] }, windows: null, log: () => {}, send: () => {},
    pinsFile: require('node:path').join(require('node:os').tmpdir(), 'sono-test-apps.json'),
    toPng: () => null,
    settings: () => ({ layout: 'dock', dock: { status: true } }),
    foreground: async () => 0, keyboardOff: () => {},
    status: async () => { reads++; return { type: 'dockStatus', n: reads } },
    canMinimize: true,
  })
  try {
    await dock.handle({ type: 'dockWatch', on: true })
    await Promise.resolve()
    const inicial = reads
    t.mock.timers.tick(5000)
    await Promise.resolve()
    assert.equal(reads, inicial + 1, 'acordado: o timer lê a cada 5 s')
    dock.setSleeping(true)
    t.mock.timers.tick(30000)
    await Promise.resolve()
    assert.equal(reads, inicial + 1, 'dormindo: nenhuma leitura')
    dock.setSleeping(false)
    await Promise.resolve()
    assert.equal(reads, inicial + 2, 'acordou: lê na hora')
    t.mock.timers.tick(5000)
    await Promise.resolve()
    assert.equal(reads, inicial + 3, 'e o timer voltou')
  } finally { dock.stop() }
})

test('dock: pedido do dock durante o sono não cria timer; só a leitura inicial', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  let reads = 0
  const dock = createDock({
    apps: { refresh: () => {}, list: () => [] }, windows: null, log: () => {}, send: () => {},
    pinsFile: require('node:path').join(require('node:os').tmpdir(), 'sono-test-apps.json'),
    toPng: () => null, settings: () => ({ layout: 'dock', dock: { status: true } }),
    foreground: async () => 0, keyboardOff: () => {},
    status: async () => { reads++; return { type: 'dockStatus' } }, canMinimize: true,
  })
  try {
    dock.setSleeping(true)
    await dock.handle({ type: 'dockWatch', on: true })
    await Promise.resolve()
    const inicial = reads
    t.mock.timers.tick(60000)
    await Promise.resolve()
    assert.equal(reads, inicial)
  } finally { dock.stop() }
})
