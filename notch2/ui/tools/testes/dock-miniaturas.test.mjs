// Miniaturas das janelas na prévia do dock (F2): o ajuste dock.thumbnails, a capacidade dockThumbs e o tamanho dos blocos
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')
const { dockPeekLayout, dockPeekSize, PEEK_MAX_TILES, PEEK_TILE_W } = await import('../../src/lib/dock.ts')

test('ajuste: miniaturas ligadas por padrão', () => {
  assert.equal(DEFAULT_SETTINGS.dock.thumbnails, true)
  assert.equal(normalizeSettings({}).dock.thumbnails, true)
  assert.equal(normalizeSettings({ dock: { openApps: false } }).dock.thumbnails, true, 'config antiga, sem a chave')
})

test('ajuste: false desliga e true liga', () => {
  assert.equal(normalizeSettings({ dock: { thumbnails: false } }).dock.thumbnails, false)
  assert.equal(normalizeSettings({ dock: { thumbnails: true } }).dock.thumbnails, true)
})

test('ajuste: lixo (texto, número, nulo) vira o padrão (ligado), sem desligar por engano', () => {
  for (const junk of ['sim', 'false', 0, 1, null, {}, []]) {
    assert.equal(normalizeSettings({ dock: { thumbnails: junk } }).dock.thumbnails, true, JSON.stringify(junk))
  }
})

test('ajuste: não mexe nas outras chaves do dock', () => {
  const dock = normalizeSettings({ dock: { thumbnails: false, openApps: false, reserveNeko: true } }).dock
  assert.deepEqual([dock.thumbnails, dock.openApps, dock.reserveNeko, dock.status, dock.date], [false, false, true, true, true])
})

test('capacidade dockThumbs: ausente vale sim (host antigo), false esconde', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'dockThumbs'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { dockThumbs: false } }, 'dockThumbs'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { dockThumbs: true } }, 'dockThumbs'), true)
})

const app = (n) => ({
  key: 'exe:c:\\app.exe', name: 'App', icon: null, pinned: false, pinId: null, launchable: true,
  windows: Array.from({ length: n }, (_, i) => ({ id: 'w' + i, title: 'Janela ' + i, minimized: false, flashing: false })),
})

test('blocos: de 1 a 4 janelas com miniatura; 5 ou mais (ou sem miniatura) é lista', () => {
  for (let n = 1; n <= 10; n++) {
    assert.equal(dockPeekLayout(app(n), true), n <= PEEK_MAX_TILES ? 'tiles' : 'list', 'com miniatura, ' + n)
    assert.equal(dockPeekLayout(app(n), false), 'list', 'sem miniatura, ' + n)
  }
})

test('blocos: a caixa de cada miniatura cabe no cartão (largura de 4 blocos cabe na janela G)', () => {
  const view = { w: 782, h: 365 }
  for (let n = 1; n <= PEEK_MAX_TILES; n++) {
    const size = dockPeekSize(app(n), true, view)
    assert.equal(size.w, 16 + n * PEEK_TILE_W + (n - 1) * 8, 'largura ' + n)
    assert.ok(size.w <= view.w - 60, 'largura passa da janela com ' + n)
  }
})
