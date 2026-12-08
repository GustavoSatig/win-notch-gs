// Barra sobreposta (lib/settings.ts): "Reservar espaço" por variante do Dock (reserve no Completo, reserveNeko no Neko)
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { DEFAULT_SETTINGS, normalizeSettings, dockReserveKey } = await import('../../src/lib/settings.ts')

test('padrão: o Neko não reserva, o Completo reserva', () => {
  assert.equal(DEFAULT_SETTINGS.dock.reserveNeko, false)
  assert.equal(DEFAULT_SETTINGS.dock.reserve, true)
})

test('reserveNeko ausente ou inválido vira desligado', () => {
  assert.equal(normalizeSettings({}).dock.reserveNeko, false)
  assert.equal(normalizeSettings({ dock: {} }).dock.reserveNeko, false)
  assert.equal(normalizeSettings({ dock: { reserveNeko: 'sim' } }).dock.reserveNeko, false)
})

test('reserveNeko ligado fica ligado e não mexe no reserve', () => {
  const s = normalizeSettings({ dock: { reserveNeko: true } })
  assert.equal(s.dock.reserveNeko, true)
  assert.equal(s.dock.reserve, true)
})

test('reserve desligado não liga o reserveNeko', () => {
  const s = normalizeSettings({ dock: { reserve: false } })
  assert.equal(s.dock.reserve, false)
  assert.equal(s.dock.reserveNeko, false)
})

test('config antiga (display dynamic, sem reserveNeko): Dock · Neko sem reserva', () => {
  const s = normalizeSettings({ display: 'dynamic' })
  assert.equal(s.variant.dock, 'neko')
  assert.equal(s.dock.reserveNeko, false)
})

test('dockReserveKey: cada variante lembra a sua chave', () => {
  assert.equal(dockReserveKey('neko'), 'reserveNeko')
  assert.equal(dockReserveKey('full'), 'reserve')
})
