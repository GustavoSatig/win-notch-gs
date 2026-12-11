// Dock no topo (lib/settings.ts e lib/capabilities.ts): dock.edge e a capacidade dockTop
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { DEFAULT_SETTINGS, normalizeSettings } = await import('../../src/lib/settings.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

test('padrão: o dock fica embaixo', () => {
  assert.equal(DEFAULT_SETTINGS.dock.edge, 'bottom')
})

test('edge ausente, inválido ou de outro tipo vira embaixo', () => {
  assert.equal(normalizeSettings({}).dock.edge, 'bottom')
  assert.equal(normalizeSettings({ dock: {} }).dock.edge, 'bottom')
  assert.equal(normalizeSettings({ dock: { edge: 'left' } }).dock.edge, 'bottom')
  assert.equal(normalizeSettings({ dock: { edge: 'TOP' } }).dock.edge, 'bottom')
  assert.equal(normalizeSettings({ dock: { edge: 1 } }).dock.edge, 'bottom')
  assert.equal(normalizeSettings({ dock: { edge: null } }).dock.edge, 'bottom')
})

test('edge top e bottom passam como vieram', () => {
  assert.equal(normalizeSettings({ dock: { edge: 'top' } }).dock.edge, 'top')
  assert.equal(normalizeSettings({ dock: { edge: 'bottom' } }).dock.edge, 'bottom')
})

test('edge não mexe nas outras chaves do dock', () => {
  const s = normalizeSettings({ dock: { edge: 'top', reserve: false, reserveNeko: true, thumbnails: false } })
  assert.equal(s.dock.edge, 'top')
  assert.equal(s.dock.reserve, false)
  assert.equal(s.dock.reserveNeko, true)
  assert.equal(s.dock.thumbnails, false)
  assert.equal(s.dock.notifications, true)
})

test('edge não depende do modo salvo (vale também com layout notch)', () => {
  assert.equal(normalizeSettings({ layout: 'notch', dock: { edge: 'top' } }).dock.edge, 'top')
})

test('dockTop: chave ausente (host antigo) vale "sim"; false explícito esconde', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'dockTop'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { dockTop: false } }, 'dockTop'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { dockTop: true } }, 'dockTop'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { appBar: false } }, 'dockTop'), true)
})
