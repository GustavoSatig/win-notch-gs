// "Os dois" (notch e dock em duas janelas): modo salvo, capacidade, registro dos documentos, mensagens que não vão ao celular
// e a regressão das áreas clicáveis de Só notch e Só dock (lib/bounds.ts não mudou)
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { DEFAULT_SETTINGS, normalizeSettings, LAYOUTS } = await import('../../src/lib/settings.ts')
const { can, canDockWindow, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')
const { isElement, registerSurfaceDoc, surfaceDocs, anyFocus, activeElementAny, onSurfaceEvent } = await import('../../src/lib/surface-docs.ts')
const { MIRROR_KIND, RELAY_KIND, REMOTE_CAPS, remoteCapabilities } = await import('../../src/lib/remote.ts')
const { islandBounds, dockBounds, boxOf } = await import('../../src/lib/bounds.ts')
const { panelCeiling, panelHeight } = await import('../../src/lib/panel-size.ts')

test('modo salvo: both passa; o resto continua como era', () => {
  assert.equal(DEFAULT_SETTINGS.layout, 'notch')
  assert.equal(normalizeSettings({ layout: 'both' }).layout, 'both')
  assert.equal(normalizeSettings({ layout: 'dock' }).layout, 'dock')
  assert.equal(normalizeSettings({ layout: 'notch' }).layout, 'notch')
  for (const bad of ['ambos', 'BOTH', '', 7, null, true, {}]) assert.equal(normalizeSettings({ layout: bad }).layout, 'notch', String(bad))
})

test('as superfícies com variante e barra continuam sendo só notch e dock', () => {
  assert.deepEqual(LAYOUTS, ['notch', 'dock'])
  assert.deepEqual(Object.keys(DEFAULT_SETTINGS.variant), ['notch', 'dock'])
  assert.deepEqual(Object.keys(DEFAULT_SETTINGS.hideTaskbar), ['notch', 'dock'])
})

test('capacidade dockWindow: ausente vale false (host antigo, Linux), ao contrário das outras', () => {
  assert.equal(canDockWindow(DEFAULT_CAPABILITIES), false)
  assert.equal(can(DEFAULT_CAPABILITIES, 'dockWindow'), true) // can() é "ausente = tem": por isso o ajudante próprio
  assert.equal(canDockWindow({ ...DEFAULT_CAPABILITIES, caps: { dockWindow: true } }), true)
  assert.equal(canDockWindow({ ...DEFAULT_CAPABILITIES, caps: { dockWindow: false } }), false)
})

test('celular: a segunda janela nunca vai nem volta, e a capacidade fica desligada lá', () => {
  assert.equal(MIRROR_KIND.dockWindow, 'skip')
  assert.equal(RELAY_KIND.dockWindowOpened, 'drop')
  assert.equal(REMOTE_CAPS.dockWindow, 'off')
  assert.equal(remoteCapabilities({ ...DEFAULT_CAPABILITIES, caps: { dockWindow: true } }).caps.dockWindow, false)
})

test('isElement: por nodeType, não por instanceof (elementos de outra janela)', () => {
  assert.equal(isElement({ nodeType: 1 }), true)
  assert.equal(isElement({ nodeType: 3 }), false)
  assert.equal(isElement(null), false)
  assert.equal(isElement(undefined), false)
  assert.equal(isElement('div'), false)
  assert.equal(isElement({}), false)
})

// documento falso: foco, elemento em foco e um window que guarda os ouvintes
function fakeDoc(name, { focus = false, active = null } = {}) {
  const listeners = new Map()
  const win = {
    addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    removeEventListener: (type, fn) => listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn)),
    emit: (type, event) => (listeners.get(type) ?? []).forEach((fn) => fn(event)),
    count: (type) => (listeners.get(type) ?? []).length,
  }
  return { name, hasFocus: () => focus, activeElement: active, defaultView: win, win }
}

test('registro dos documentos: entra, sai, e anyFocus / activeElementAny olham os dois', () => {
  const before = surfaceDocs().length
  const dock = fakeDoc('dock', { focus: true, active: { nodeType: 1, tagName: 'INPUT' } })
  const off = registerSurfaceDoc(dock)
  assert.equal(surfaceDocs().length, before + 1)
  assert.equal(anyFocus(), true)
  assert.equal(activeElementAny().tagName, 'INPUT')
  off()
  assert.equal(surfaceDocs().length, before)
  assert.equal(anyFocus(), false)
  off() // sair duas vezes não quebra
  assert.equal(registerSurfaceDoc(dock) !== undefined, true)
})

test('registro: o mesmo documento duas vezes entra uma só (StrictMode)', () => {
  const dock = fakeDoc('dock2')
  const before = surfaceDocs().length
  const offA = registerSurfaceDoc(dock)
  const offB = registerSurfaceDoc(dock)
  assert.equal(surfaceDocs().length, before + 1)
  offB()
  assert.equal(surfaceDocs().length, before + 1) // o segundo registro não era dono: não tira
  offA()
  assert.equal(surfaceDocs().length, before)
})

test('onSurfaceEvent liga na janela que já está, na que entra depois e desliga tudo ao sair', () => {
  const first = fakeDoc('a')
  const offFirst = registerSurfaceDoc(first)
  const seen = []
  const off = onSurfaceEvent('keydown', (event) => seen.push(event.key), true)
  assert.equal(first.win.count('keydown'), 1)
  const second = fakeDoc('b')
  const offSecond = registerSurfaceDoc(second)
  assert.equal(second.win.count('keydown'), 1, 'janela que entra depois já escuta')
  second.win.emit('keydown', { key: 'Escape' })
  first.win.emit('keydown', { key: 'a' })
  assert.deepEqual(seen, ['Escape', 'a'])
  offSecond()
  assert.equal(second.win.count('keydown'), 0, 'janela que sai é solta')
  off()
  assert.equal(first.win.count('keydown'), 0)
  offFirst()
})

// ----- regressão: as áreas clicáveis de Só notch e Só dock são as de antes (lib/bounds.ts não mudou) -----
const VIEW = { w: 900, h: 420 }

// Valores tirados do código da base (lib/bounds.ts sem mudança): se mudarem, Só notch ou Só dock ficaram diferentes de hoje
test('Só notch: a área da ilha fechada, do painel e do Neko pendurado', () => {
  assert.deepEqual(islandBounds(260, 34, 0, false, false, 30, false, VIEW), { x: 280, y: 0, w: 340, h: 64 })
  assert.deepEqual(islandBounds(440, 300, 0, false, false, 30, false, VIEW), { x: 190, y: 0, w: 520, h: 330 })
  assert.deepEqual(islandBounds(30, 30, 0, false, false, 30, true, VIEW), { x: 435, y: 0, w: 30, h: 30 })
})

test('Só dock: base sozinha, base com cartão (retângulos separados) e Neko pendurado no topo', () => {
  const base = dockBounds({ base: { kind: 'dock', w: 600 }, card: null, dx: 0, tight: false, view: VIEW, edge: 'bottom' })
  assert.deepEqual(base, { box: { x: 138, y: 374, w: 624, h: 46 }, rects: [{ x: 138, y: 374, w: 624, h: 46 }] })
  const withCard = dockBounds({ base: { kind: 'dock', w: 600 }, card: { w: 300, h: 200, cx: null }, dx: 0, tight: false, view: VIEW, edge: 'bottom' })
  assert.deepEqual(withCard, { box: { x: 138, y: 136, w: 624, h: 284 }, rects: [{ x: 138, y: 374, w: 624, h: 46 }, { x: 270, y: 136, w: 360, h: 238 }] })
  assert.deepEqual(boxOf(withCard.rects), withCard.box)
  assert.deepEqual(dockBounds({ base: { kind: 'neko' }, card: null, dx: 0, tight: true, view: VIEW, edge: 'top' }).rects, [{ x: 435, y: 0, w: 30, h: 22 }])
})

test('o dock de "Os dois" mede a área na janela dele: a base fica encostada na base da janela do dock', () => {
  const dockWindowView = { w: 900, h: 420 }
  const r = dockBounds({ base: { kind: 'dock', w: 600 }, card: null, dx: 0, tight: false, view: dockWindowView, edge: 'bottom' }).rects[0]
  assert.equal(r.y + r.h, dockWindowView.h, 'a área termina na borda de baixo da janela')
  assert.equal(r.x + r.w / 2, dockWindowView.w / 2, 'centrada')
})

test('altura do painel usa a janela da superfície (view): o teto muda com a altura dela', () => {
  assert.equal(panelCeiling({ place: 'top', gap: 30, view: { w: 900, h: 420 } }), 390)
  assert.equal(panelCeiling({ place: 'dock', gap: 6, view: { w: 900, h: 420 } }), 365)
  assert.equal(panelCeiling({ place: 'dock', gap: 6, view: { w: 900, h: 300 } }), 245)
  const tall = panelHeight({ pane: 'settings', items: 0, place: 'top', growsUp: false, gap: 30, view: { w: 900, h: 420 } })
  const short = panelHeight({ pane: 'settings', items: 0, place: 'top', growsUp: false, gap: 30, view: { w: 900, h: 300 } })
  assert.equal(tall, 350)
  assert.equal(short, 270)
})
