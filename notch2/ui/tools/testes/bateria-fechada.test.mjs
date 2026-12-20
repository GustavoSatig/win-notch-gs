// Notch fechado: bateria fora da tomada (lib/closed-battery.ts, contrato miniPower, ajuste closed.battery)
// Rodar (em notch2/ui): node --test tools/testes/bateria-fechada.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { batteryChip, batteryItemOn, LOW_BATTERY_PCT } = await import('../../src/lib/closed-battery.ts')
const { DEFAULT_SETTINGS, normalizeSettings } = await import('../../src/lib/settings.ts')

const power = (pct, plugged = false, charging = false) => ({ pct, plugged, charging })

test('fora da tomada: o chip mostra o número', () => {
  const chip = batteryChip(power(55))
  assert.equal(chip?.pct, 55)
  assert.equal(chip?.text, '55%')
  assert.equal(chip?.low, false)
  assert.equal(chip?.level, 'medium')
  assert.match(chip?.title ?? '', /55%.*fora da tomada/)
})

test('na tomada (carregando, cheia ou parada): sem chip', () => {
  assert.equal(batteryChip(power(35, true, true)), null)
  assert.equal(batteryChip(power(100, true, false)), null)
  assert.equal(batteryChip(power(10, true, false)), null)
})

test('sem leitura: sem chip', () => {
  assert.equal(batteryChip(null), null)
  assert.equal(batteryChip(undefined), null)
})

test('20% ou menos fica vermelho; 21% não', () => {
  assert.equal(LOW_BATTERY_PCT, 20)
  assert.equal(batteryChip(power(20))?.low, true)
  assert.equal(batteryChip(power(19))?.low, true)
  assert.equal(batteryChip(power(0))?.low, true)
  assert.equal(batteryChip(power(21))?.low, false)
  assert.match(batteryChip(power(18))?.title ?? '', /ligue o carregador/)
  assert.doesNotMatch(batteryChip(power(60))?.title ?? '', /carregador/)
})

test('ícone: cheia acima de 60%, no meio até 60%, fraca com 20% ou menos', () => {
  assert.equal(batteryChip(power(100))?.level, 'full')
  assert.equal(batteryChip(power(61))?.level, 'full')
  assert.equal(batteryChip(power(60))?.level, 'medium')
  assert.equal(batteryChip(power(21))?.level, 'medium')
  assert.equal(batteryChip(power(20))?.level, 'low')
})

test('número fora de 0 a 100 (255 = sem bateria) ou que não é número: sem chip', () => {
  assert.equal(batteryChip(power(255)), null)
  assert.equal(batteryChip(power(101)), null)
  assert.equal(batteryChip(power(-1)), null)
  assert.equal(batteryChip(power(Number.NaN)), null)
  assert.equal(batteryChip({ pct: undefined, plugged: false, charging: false }), null)
})

test('número quebrado arredonda (62,6 vira 63%)', () => {
  assert.equal(batteryChip(power(62.6))?.text, '63%')
})

test('o item vale no notch e no dock, menos no dock com os ícones de status ligados', () => {
  assert.equal(batteryItemOn(true, false, true), true, 'notch: o status do dock não conta')
  assert.equal(batteryItemOn(true, false, false), true)
  assert.equal(batteryItemOn(true, true, false), true, 'dock com o status desligado: o chip aparece')
  assert.equal(batteryItemOn(true, true, true), false, 'dock com o status ligado: a bateria já está no status')
  assert.equal(batteryItemOn(false, false, false), false, 'ajuste desligado: nunca')
  assert.equal(batteryItemOn(false, true, false), false)
})

test('ajuste closed.battery: ligado por padrão; config antiga sem a chave continua ligada; false desliga', () => {
  assert.equal(DEFAULT_SETTINGS.closed.battery, true)
  assert.equal(normalizeSettings({}).closed.battery, true)
  assert.equal(normalizeSettings({ closed: { system: true } }).closed.battery, true)
  assert.equal(normalizeSettings({ closed: { battery: false } }).closed.battery, false)
})

test('o espelho do celular não leva o miniPower (cada tela lê a bateria da própria máquina)', () => {
  const remote = readFileSync(new URL('../../src/lib/remote.ts', import.meta.url), 'utf8')
  assert.match(remote, /miniPower: 'skip'/)
})

test('mensagem miniPower declarada no contrato da interface e no CONTRATOS.md', () => {
  const messages = readFileSync(new URL('../../src/contracts/messages.ts', import.meta.url), 'utf8')
  assert.match(messages, /type: 'miniPower'; pct: number; plugged: boolean; charging: boolean/)
  const contratos = readFileSync(new URL('../../../CONTRATOS.md', import.meta.url), 'utf8')
  assert.match(contratos, /`miniPower`/)
  assert.match(contratos, /`bateria` ↔ `battery`/)
})
