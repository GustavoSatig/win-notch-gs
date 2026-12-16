// Controles e sistema do host: o PowerShell 5.1 escreve `{}` no lugar de `null` ($(if (...) { $null })); a interface nunca pode receber um objeto onde espera texto, número ou nulo
// (bug de 16/12: Wi-Fi ligado sem rede mandava wifi.name = {} e a aba Controle do celular quebrava com "Objects are not valid as a React child")
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { normalizeControls, normalizeSystem } = await import('../../src/lib/device.ts')

const base = () => ({
  type: 'controls',
  brightness: 60,
  volume: 30,
  muted: false,
  wifi: { available: true, on: true, name: 'Casa' },
  cable: { connected: true, speed: 2500 },
  bluetooth: { available: true, on: false },
  gameMode: { on: false, busy: false },
  avell: { mode: 'Balance', busy: false },
  powerMode: null,
  keyboard: { current: '416', layouts: [{ id: '416', label: 'ABNT', name: 'Português' }] },
})

test('controles normais passam como estão', () => {
  assert.deepEqual(normalizeControls(base()), base())
})

test('Wi-Fi ligado sem rede: name {} vira nulo (o caso que derrubou o celular)', () => {
  const raw = JSON.parse('{"type":"controls","wifi":{"name":{},"on":true,"available":true}}')
  const c = normalizeControls({ ...base(), ...raw })
  assert.equal(c.wifi.name, null)
  assert.equal(c.wifi.on, true)
  assert.equal(typeof c.wifi.name === 'string' || c.wifi.name === null, true)
})

test('velocidade do cabo, avell e modo de energia vazios viram nulo', () => {
  const c = normalizeControls({ ...base(), cable: { connected: false, speed: {} }, avell: {}, powerMode: {} })
  assert.equal(c.cable.speed, null)
  assert.equal(c.avell, null)
  assert.equal(c.powerMode, null)
})

test('modo da Avell e de energia desconhecidos viram nulo; os válidos ficam', () => {
  assert.equal(normalizeControls({ ...base(), avell: { mode: 'Turbo', busy: true } }).avell.mode, 'Turbo')
  assert.equal(normalizeControls({ ...base(), avell: { mode: {}, busy: false } }).avell.mode, null)
  assert.equal(normalizeControls({ ...base(), avell: null, powerMode: 'efficiency' }).powerMode, 'efficiency')
  assert.equal(normalizeControls({ ...base(), powerMode: 'xyz' }).powerMode, null)
})

test('teclado vazio vira nulo; layouts com campo vazio viram texto', () => {
  assert.equal(normalizeControls({ ...base(), keyboard: {} }).keyboard, null)
  const k = normalizeControls({ ...base(), keyboard: { current: {}, layouts: [{ id: '1', label: {}, name: {} }, 5] } }).keyboard
  assert.equal(k.current, null)
  assert.deepEqual(k.layouts, [{ id: '1', label: '', name: '' }])
})

test('brilho, volume e blocos que chegam como {} não quebram', () => {
  const c = normalizeControls({ ...base(), brightness: {}, volume: {}, muted: {}, wifi: {}, cable: {}, bluetooth: {}, gameMode: {} })
  assert.equal(c.brightness, null)
  assert.equal(c.volume, null)
  assert.equal(c.muted, false)
  assert.deepEqual(c.wifi, { available: false, on: false, name: null })
  assert.deepEqual(c.cable, { connected: false, speed: null })
  assert.deepEqual(c.bluetooth, { available: false, on: false })
  assert.deepEqual(c.gameMode, { on: false, busy: false })
})

test('o resultado nunca tem objeto onde a tela escreve texto', () => {
  const c = normalizeControls({ ...base(), wifi: { available: true, on: true, name: {} }, cable: { connected: true, speed: {} } })
  for (const v of [c.wifi.name, c.cable.speed]) assert.ok(v === null || typeof v !== 'object')
})

test('sistema: bateria e GPU {} viram nulo; completas ficam', () => {
  const sys = { type: 'system', cpu: 4, ramUsed: 8, ramTotal: 32, gpu: {}, hasGpu: true, battery: {} }
  const s = normalizeSystem(sys)
  assert.equal(s.battery, null)
  assert.equal(s.gpu, null)
  assert.equal(s.cpu, 4)
  const ok = normalizeSystem({ ...sys, gpu: { use: 1, temp: 40, memUsed: 100, memTotal: 8000 }, battery: { pct: 80, plugged: true, charging: false } })
  assert.deepEqual(ok.battery, { pct: 80, plugged: true, charging: false })
  assert.deepEqual(ok.gpu, { use: 1, temp: 40, memUsed: 100, memTotal: 8000 })
})
