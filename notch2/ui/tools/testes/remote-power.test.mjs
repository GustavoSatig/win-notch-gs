// Energia pelo celular (parte 5): lógica pura da contagem de 15 s que o notch mostra (lib/remote-power.ts), o tamanho do cartão e os contratos
// Rodar (em notch2/ui): node --test tools/testes/remote-power.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const rp = await import('../../src/lib/remote-power.ts')
const { SIZES, NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')

test('parseRemotePower: só as 4 ações, com fim numérico; o resto é "sem contagem"', () => {
  const until = 1_800_000_000_000
  for (const action of ['sleep', 'restart', 'shutdown', 'signout']) assert.deepEqual(rp.parseRemotePower({ action, until }), { action, until }, action)
  for (const bad of [{ action: null }, { action: 'sleep' }, { action: 'format', until }, { action: 'SHUTDOWN', until }, { action: ['sleep'], until }, { action: 'sleep', until: '123' }, { action: 'sleep', until: NaN }, { action: 'sleep', until: Infinity }, { until }, {}]) {
    assert.equal(rp.parseRemotePower(bad), null, JSON.stringify(bad))
  }
})

test('remainingSeconds: arredonda para cima e fica entre 0 e 15', () => {
  const now = 1_000_000
  assert.equal(rp.remainingSeconds(now + 15_000, now), 15)
  assert.equal(rp.remainingSeconds(now + 14_001, now), 15)
  assert.equal(rp.remainingSeconds(now + 14_000, now), 14)
  assert.equal(rp.remainingSeconds(now + 200, now), 1, '0,2 s ainda é 1 s')
  assert.equal(rp.remainingSeconds(now, now), 0)
  assert.equal(rp.remainingSeconds(now - 5000, now), 0, 'passou do fim')
  assert.equal(rp.remainingSeconds(now + 3_600_000, now), 15, 'relógio estranho nunca mostra mais de 15 s')
  assert.equal(rp.remainingSeconds(NaN, now), 0)
  assert.equal(rp.REMOTE_POWER_SECONDS, 15)
})

test('texto do cartão: um verbo por ação e "pedido pelo celular"', () => {
  assert.equal(rp.remotePowerTitle('shutdown', 12), 'Desligando em 12 s')
  assert.equal(rp.remotePowerTitle('restart', 15), 'Reiniciando em 15 s')
  assert.equal(rp.remotePowerTitle('sleep', 1), 'Suspendendo em 1 s')
  assert.equal(rp.remotePowerTitle('signout', 3), 'Saindo da conta em 3 s')
  assert.equal(rp.REMOTE_POWER_SUBTITLE, 'pedido pelo celular')
})

test('cartão: tamanho de uma linha (como os avisos), com botão: passar o mouse não abre o painel por cima', () => {
  assert.deepEqual(SIZES.remotePower, { w: 460, h: 54, r: 22 })
  assert.ok(NO_AUTO_OPEN.includes('remotePower'))
})

test('contratos: remotePower (host -> interface) e remotePowerCancel (interface -> host) existem, e o cartão não anima em loop', () => {
  const messages = fs.readFileSync(new URL('../../src/contracts/messages.ts', import.meta.url), 'utf8')
  assert.match(messages, /\{ type: 'remotePower'; action: RemotePowerAction \| null; until\?: number; origin\?: 'celular' \}/)
  assert.match(messages, /\{ type: 'remotePowerCancel' \}/)
  const card = fs.readFileSync(new URL('../../src/components/remote-power-card.tsx', import.meta.url), 'utf8')
  assert.ok(!/animate-|infinite|animation/.test(card), 'sem animação em loop (tela de 240 Hz)')
  const hook = fs.readFileSync(new URL('../../src/hooks/use-remote-power.ts', import.meta.url), 'utf8')
  assert.match(hook, /remotePowerCancel/)
  assert.match(hook, /setInterval\([\s\S]*?\}, 1000\)/, 'o número anda de 1 em 1 s')
  assert.match(hook, /clearInterval\(timer\) \/\/ passou do fim/, 'o relógio para quando a contagem passou do fim')
})
