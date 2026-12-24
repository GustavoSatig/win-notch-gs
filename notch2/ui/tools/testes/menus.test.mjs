// Menus de cartão (lib/menus.ts): um aberto por vez; fechar tudo ou só um tipo; o pedido do Claude não apaga o menu guardado
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { menuReducer, menuView } = await import('../../src/lib/menus.ts')
const { resolveSurface } = await import('../../src/lib/surface.ts')

const run = (state, ...actions) => actions.reduce(menuReducer, state)
const open = (menu) => ({ type: 'open', menu })
const APP = { kind: 'app', key: 'chrome', x: 120 }
const TRAY = { kind: 'tray', x: 300 }
const POWER = { kind: 'power', x: 40 }
const POWER_CENTER = { kind: 'power', x: null } // aberto pelo ⏻ do menu rápido: sem botão de origem, centrado

test('abrir um menu fecha os outros', () => {
  assert.deepEqual(run(null, open(APP), open(TRAY)), TRAY)
  assert.deepEqual(run(null, open(TRAY), open(POWER)), POWER)
  assert.deepEqual(run(null, open(POWER), open(APP)), APP)
  assert.deepEqual(run(APP, { type: 'toggleQuick' }), { kind: 'quick' })
  assert.deepEqual(run({ kind: 'quick' }, open(APP)), APP)
})

test('botão direito de novo fecha o menu rápido; com outro menu aberto, troca para ele', () => {
  assert.equal(run(null, { type: 'toggleQuick' }, { type: 'toggleQuick' }), null)
  assert.deepEqual(run(TRAY, { type: 'toggleQuick' }), { kind: 'quick' })
})

test('fechar: sem tipo zera; com tipo só fecha esse (o ✕ de um menu não fecha outro)', () => {
  for (const menu of [APP, TRAY, POWER, { kind: 'quick' }]) assert.equal(run(menu, { type: 'close' }), null)
  assert.equal(run(APP, { type: 'close', kind: 'app' }), null)
  assert.deepEqual(run(APP, { type: 'close', kind: 'power' }), APP)
  assert.equal(run(null, { type: 'close' }), null)
})

test('menuView: os valores derivados que o notch lê', () => {
  assert.deepEqual(menuView(null), { quick: false, appKey: null, tray: false, power: false, overflow: false, x: null })
  assert.deepEqual(menuView(APP), { quick: false, appKey: 'chrome', tray: false, power: false, overflow: false, x: 120 })
  assert.deepEqual(menuView(TRAY), { quick: false, appKey: null, tray: true, power: false, overflow: false, x: 300 })
  assert.deepEqual(menuView(POWER), { quick: false, appKey: null, tray: false, power: true, overflow: false, x: 40 })
  assert.deepEqual(menuView({ kind: 'quick' }), { quick: true, appKey: null, tray: false, power: false, overflow: false, x: null })
  assert.deepEqual(menuView(POWER_CENTER), { quick: false, appKey: null, tray: false, power: true, overflow: false, x: null })
})

test('o ⏻ do menu rápido troca o menu rápido pelo "Desligar e mais" centrado (x nulo); botão direito de novo volta ao rápido', () => {
  assert.deepEqual(run({ kind: 'quick' }, open(POWER_CENTER)), POWER_CENTER)
  assert.deepEqual(run(POWER_CENTER, { type: 'toggleQuick' }), { kind: 'quick' })
  assert.equal(run(POWER_CENTER, { type: 'close', kind: 'power' }), null)
  assert.deepEqual(run(POWER_CENTER, { type: 'close', kind: 'quick' }), POWER_CENTER)
})

test('pedido do Claude não apaga o menu guardado: passa na frente e o menu volta quando o pedido some', () => {
  const NONE = {
    layout: 'dock', variant: { notch: 'strip', dock: 'full' }, floating: false, dragging: false,
    game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
    open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, appPeek: false, request: 'none', done: 'none',
    meeting: false, sent: false, focusDone: false, keyOsd: false, battery: false, usage: false, summary: false, printer: false,
  }
  const view = menuView(run(null, open(POWER)))
  const input = { ...NONE, powerMenu: view.power }
  assert.equal(resolveSurface(input).card, 'powerMenu')
  assert.equal(resolveSurface({ ...input, request: 'permission' }).card, 'permission')
  assert.equal(resolveSurface({ ...input, request: 'none' }).card, 'powerMenu')
})
