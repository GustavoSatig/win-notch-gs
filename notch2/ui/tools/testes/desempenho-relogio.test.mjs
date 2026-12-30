// Desempenho › Relógio e brilho baratos: segundos do relógio fechado no Modo Jogo e nada em loop com o painel aberto
// Rodar (em notch2/ui): node --test tools/testes/desempenho-relogio.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { closedClockSeconds } = await import('../../src/lib/closed-clock.ts')
const css = readFileSync(new URL('../../src/index.css', import.meta.url), 'utf8')
const pill = readFileSync(new URL('../../src/components/closed-pill.tsx', import.meta.url), 'utf8')

test('segundos: só com o ajuste ligado, fora do Modo Jogo e na tomada', () => {
  const power = (plugged, charging = false) => ({ pct: 80, plugged, charging })
  assert.equal(closedClockSeconds(true, false, power(true)), true) // cheia: na tomada sem carregar
  assert.equal(closedClockSeconds(true, false, null), true) // sem bateria ou sem leitura
  assert.equal(closedClockSeconds(true, false, power(false)), false)
  assert.equal(closedClockSeconds(true, true, power(true)), false)
  assert.equal(closedClockSeconds(false, false, power(true)), false)
  assert.equal(closedClockSeconds(false, true, null), false)
})

test('o relógio fechado usa os segundos do Modo Jogo e fica contido', () => {
  assert.match(pill, /closedClockSeconds\(chips\.items\.seconds, game, preview \? null : chips\.power\)/)
  assert.match(pill, /tabular-nums/)
  assert.match(pill, /\[contain:layout_paint_style\]/)
})

test('o relógio do dock segue a mesma regra do Modo Jogo', () => {
  const dock = readFileSync(new URL('../../src/components/dock-bar.tsx', import.meta.url), 'utf8')
  assert.match(dock, /<DockClock key=\{key\} seconds=\{closedClockSeconds\(chips\.items\.seconds, game, preview \? null : chips\.power\)\}/)
})

test('o brilho não tem animação em loop (nem o notch-breathe)', () => {
  assert.doesNotMatch(css, /notch-breathe/)
  const glowRules = css.match(/[^{}]*\.notch-glow[^{}]*\{[^}]*\}/g) ?? []
  for (const rule of glowRules) assert.doesNotMatch(rule, /animation:[^;]*infinite/)
})

test('painel aberto: os loops do mascote rodam uma vez só', () => {
  const rule = css.match(/\.notch\[data-open='true'\] :is\(([^)]*)\) \{([^}]*)\}/)
  assert.ok(rule, 'regra do painel aberto')
  assert.match(rule[2], /animation-iteration-count:\s*1\s*;/)
  for (const cls of ['mascot-float', 'mascot-hop', 'mascot-tilt', 'mascot-breathe', 'mascot-scan', 'mascot-z']) assert.ok(rule[1].includes(cls), cls)
})
