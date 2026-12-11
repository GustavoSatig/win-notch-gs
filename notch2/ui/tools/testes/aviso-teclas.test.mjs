// Aviso das teclas de volume (Som e brilho › Aviso próprio das teclas): o que a barra mostra, a prioridade do cartão nos dois modos e o ajuste
// Rodar (em notch2/ui): node --test tools/testes/aviso-teclas.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { osdIcon, osdLabel, osdFill, clampPercent, KEY_OSD_MS } = await import('../../src/lib/key-osd.ts')
const { resolveSurface } = await import('../../src/lib/surface.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, floating: false, dragging: false,
  game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
  open: false, menu: false, appMenu: false, trayMenu: false, appPeek: false, request: 'none', done: 'none',
  meeting: false, sent: false, focusDone: false, keyOsd: false, battery: false, usage: false, summary: false, printer: false,
}
const s = (o) => resolveSurface({ ...NONE, ...o })

test('barra: ícone, texto e preenchimento', () => {
  assert.equal(osdIcon({ value: 40, muted: false }), 'low')
  assert.equal(osdIcon({ value: 50, muted: false }), 'high')
  assert.equal(osdIcon({ value: 0, muted: false }), 'off')
  assert.equal(osdIcon({ value: 40, muted: true }), 'muted')
  assert.equal(osdLabel({ value: 40, muted: false }), '40')
  assert.equal(osdLabel({ value: 40, muted: true }), 'Mudo')
  assert.equal(osdFill({ value: 40, muted: false }), 40)
  assert.equal(osdFill({ value: 40, muted: true }), 0)
})

test('valor fora de 0 a 100 ou estranho não quebra a barra', () => {
  assert.equal(clampPercent(140), 100)
  assert.equal(clampPercent(-5), 0)
  assert.equal(clampPercent(NaN), 0)
  assert.equal(clampPercent(41.6), 42)
  assert.equal(osdLabel({ value: 999, muted: false }), '100')
})

test('o aviso fica na tela por 1,5 s', () => {
  assert.equal(KEY_OSD_MS, 1500)
})

test('Modo Notch: o aviso aparece em repouso, passa na frente de "terminou", reunião e foco e perde para pedido, painel e menu', () => {
  assert.equal(s({ keyOsd: true }).card, 'volume')
  assert.equal(s({ keyOsd: true }).rest, 'strip')
  assert.equal(s({ keyOsd: true, request: 'permission' }).card, 'permission')
  assert.equal(s({ keyOsd: true, open: true }).card, 'panel')
  assert.equal(s({ keyOsd: true, menu: true }).card, 'menu')
  assert.equal(s({ keyOsd: true, done: 'plain' }).card, 'volume')
  assert.equal(s({ keyOsd: true, meeting: true }).card, 'volume')
  assert.equal(s({ keyOsd: true, focusDone: true }).card, 'volume')
})

test('Modo Notch: o aviso passa na frente de bateria, uso, resumo e impressora', () => {
  for (const other of ['battery', 'usage', 'summary', 'printer']) assert.equal(s({ keyOsd: true, [other]: true }).card, 'volume', other)
})

test('Modo Dock: o aviso é um cartão em cima do dock (e acorda o Neko sentado)', () => {
  const dock = { layout: 'dock', variant: { notch: 'strip', dock: 'neko' } }
  const r = s({ ...dock, keyOsd: true })
  assert.equal(r.card, 'volume')
  assert.equal(r.dockVisible, true)
  assert.equal(r.dockNotice, null)
  assert.equal(s({ ...dock, keyOsd: true, appPeek: true }).card, 'volume')
  assert.equal(s({ ...dock, keyOsd: false }).card, null)
})

test('ajuste: padrão ligado; só false desliga; host ou preview antigo (sem a chave) fica ligado', () => {
  assert.equal(DEFAULT_SETTINGS.keyOsd, true)
  assert.equal(normalizeSettings({}).keyOsd, true)
  assert.equal(normalizeSettings({ keyOsd: false }).keyOsd, false)
  assert.equal(normalizeSettings({ keyOsd: true }).keyOsd, true)
})

test('capacidade keyOsd: host antigo (chave ausente) vale sim; Linux e host sem o tipo mandam false', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'keyOsd'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { keyOsd: false } }, 'keyOsd'), false)
})
