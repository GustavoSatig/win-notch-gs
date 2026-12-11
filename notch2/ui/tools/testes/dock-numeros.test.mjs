// Win+1…9 abrem o app N do dock (T6): as funções puras de lib/dock.ts, o ajuste winKey.digits e o contrato do shellOpen 'slot'
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { digitSlotCount, slotApp, DOCK_DIGIT_MAX } = await import('../../src/lib/dock.ts')
const { normalizeSettings, DEFAULT_SETTINGS, WIN_KEY_FIELDS } = await import('../../src/lib/settings.ts')
const { SETTINGS_INDEX } = await import('../../src/lib/settings-index.ts')

test('digitSlotCount: só as vagas à vista, no máximo 9', () => {
  assert.equal(DOCK_DIGIT_MAX, 9)
  assert.equal(digitSlotCount(0), 0)
  assert.equal(digitSlotCount(3), 3)
  assert.equal(digitSlotCount(9), 9)
  assert.equal(digitSlotCount(14), 9, 'o teclado só tem 9 dígitos')
  assert.equal(digitSlotCount(-2), 0)
  assert.equal(digitSlotCount(4.7), 4)
})

test('slotApp: a vaga N na ordem da lista, só se estiver à vista', () => {
  const list = ['a', 'b', 'c', 'd', 'e', 'f']
  assert.equal(slotApp(list, 4, 1), 'a', 'a vaga 1 é o primeiro app')
  assert.equal(slotApp(list, 4, 4), 'd')
  assert.equal(slotApp(list, 4, 5), undefined, 'a 5ª existe na lista mas rolou para fora: não vale')
  assert.equal(slotApp(list, 6, 6), 'f')
  assert.equal(slotApp(list, 3, 0), undefined)
  assert.equal(slotApp(list, 3, 10), undefined)
  assert.equal(slotApp(list, 3, 1.5), undefined)
  assert.equal(slotApp(list, 3, Number.NaN), undefined)
  assert.equal(slotApp([], 0, 1), undefined, 'dock vazio')
  assert.equal(slotApp(list.concat('g', 'h', 'i', 'j'), 10, 9), 'i', 'com 10 vagas à vista o teclado alcança até a 9')
  assert.equal(slotApp(list.concat('g', 'h', 'i', 'j'), 10, 10), undefined)
})

test('winKey.digits: padrão ligado, normaliza e só aceita booleano', () => {
  assert.equal(DEFAULT_SETTINGS.winKey.digits, true)
  assert.ok(WIN_KEY_FIELDS.includes('digits'))
  assert.equal(normalizeSettings({}).winKey.digits, true)
  assert.equal(normalizeSettings({ winKey: { digits: false } }).winKey.digits, false)
  assert.equal(normalizeSettings({ winKey: { digits: 'não' } }).winKey.digits, true, 'não booleano = padrão')
  assert.equal(normalizeSettings({ winKey: { enabled: true } }).winKey.digits, true)
})

test('busca nos Ajustes: Win+1…9 está na página Teclado', () => {
  const entry = SETTINGS_INDEX.find((e) => e.id === 'keys.digits')
  assert.ok(entry)
  assert.equal(entry.page, 'keys')
  assert.match(entry.keywords, /dock/)
})
