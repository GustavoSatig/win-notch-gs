// Notch fechado: uso e limite num chip só (lib/closed-limit.ts)
// Rodar (em notch2/ui): node --test tools/testes/chip-uso-limite.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { limitPlace, limitChipText } = await import('../../src/lib/closed-limit.ts')
const { formatLimitUntil } = await import('../../src/lib/claude.ts')

test('sem limite acabado: nenhum lugar, com ou sem chip de uso', () => {
  assert.equal(limitPlace(false, true, true), 'none')
  assert.equal(limitPlace(false, true, false), 'none')
})

test('limite acabado com o chip de uso à mostra: dentro dele (nunca os dois)', () => {
  assert.equal(limitPlace(true, true, true), 'chip')
})

test('limite acabado com o chip de uso escondido: o chip "Limite" separado', () => {
  assert.equal(limitPlace(true, true, false), 'separate')
})

test('"Limite" desligado nos Ajustes: nenhum lugar, mesmo com o limite acabado', () => {
  assert.equal(limitPlace(true, false, true), 'none')
  assert.equal(limitPlace(true, false, false), 'none')
})

test('texto do chip: "volta 17h", "volta amanhã 9h", "volta Aug 8"; sem horário só "limite"', () => {
  assert.equal(limitChipText('17h'), 'volta 17h')
  assert.equal(limitChipText('17:30'), 'volta 17:30')
  assert.equal(limitChipText('amanhã 9h'), 'volta amanhã 9h')
  assert.equal(limitChipText('Aug 8'), 'volta Aug 8')
  assert.equal(limitChipText('limite'), 'limite')
  assert.equal(limitChipText(''), 'limite')
  assert.equal(limitChipText('  '), 'limite')
})

test('o rótulo do notch (formatLimitUntil) alimenta o texto do chip', () => {
  const now = new Date(2026, 11, 20, 12, 0).getTime()
  const at = (h, m = 0, dia = 20) => ({ since: now, until: new Date(2026, 11, dia, h, m).getTime(), untilText: '', detail: '' })
  assert.equal(limitChipText(formatLimitUntil(at(17), now) || 'limite'), 'volta 17h')
  assert.equal(limitChipText(formatLimitUntil(at(17, 30), now) || 'limite'), 'volta 17:30')
  assert.equal(limitChipText(formatLimitUntil(at(9, 0, 21), now) || 'limite'), 'volta amanhã 9h')
  assert.equal(limitChipText(formatLimitUntil({ since: now, untilText: '', detail: '' }, now) || 'limite'), 'limite')
})
