// Linguagem de movimento (lib/motion.ts): quem escolhe o nível, quanto cada mola passa do ponto e que nenhum componente escreve mola própria
// Rodar (em notch2/ui): node --test tools/testes/movimento.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const { resolveMotion, overshoot, SPRINGS, sizeTransition, contentIn, contentOut, paneIn, STAGGER_S } = await import('../../src/lib/motion.ts')

test('resolveMotion: Modo Jogo sempre economia; depois a escolha; no automático o Windows decide', () => {
  const r = (choice, systemReduced, game) => resolveMotion({ choice, systemReduced, game })
  assert.equal(r('auto', false, false), 'fluid')
  assert.equal(r('auto', true, false), 'economy')
  assert.equal(r('fluid', true, false), 'fluid') // escolha explícita vale mais que o Windows
  assert.equal(r('balanced', false, false), 'balanced')
  assert.equal(r('economy', false, false), 'economy')
  assert.equal(r('auto', false, true), 'economy') // jogo vence tudo
  assert.equal(r('fluid', false, true), 'economy')
  assert.equal(r('balanced', true, true), 'economy')
})

test('overshoot: largura e encolher quase sem balanço; altura passa entre 1 % e 4 %', () => {
  for (const [name, s] of [['fluidGrow', SPRINGS.fluidGrow], ['fluidShrink', SPRINGS.fluidShrink], ['balanced', SPRINGS.balanced]]) {
    assert.ok(overshoot(s) < 0.005, `${name} passa ${(overshoot(s) * 100).toFixed(2)} %`)
  }
  const h = overshoot(SPRINGS.fluidHeight)
  assert.ok(h > 0.01 && h < 0.04, `altura passa ${(h * 100).toFixed(2)} %`)
  // 350 px de altura: a sobra tem que caber nos 30 px de margem do brilho
  assert.ok(350 * h < 30, `sobra de ${(350 * h).toFixed(1)} px`)
  assert.equal(overshoot({ stiffness: 100, damping: 100, mass: 1 }), 0) // superamortecida
})

test('sizeTransition: só a altura que cresce no fluido balança; economia é curta e sem mola', () => {
  const t = (l, d) => sizeTransition(l, d)
  assert.equal(t('fluid', 'grow').height.damping, SPRINGS.fluidHeight.damping)
  assert.equal(t('fluid', 'grow').default.damping, SPRINGS.fluidGrow.damping)
  assert.equal(t('fluid', 'shrink').height.damping, SPRINGS.fluidShrink.damping)
  assert.equal(t('balanced', 'grow').default.stiffness, 420) // a mola de hoje
  assert.equal(t('economy', 'grow').default.duration, 0.12)
  assert.equal(t('economy', 'shrink').height.type, undefined)
})

test('tabelas cobrem os três níveis; economia é só opacidade e curta', () => {
  for (const l of ['fluid', 'balanced', 'economy']) {
    assert.ok(contentIn[l] && contentOut[l] && paneIn[l] && l in STAGGER_S)
  }
  assert.deepEqual(Object.keys(contentIn.economy.initial), ['opacity'])
  assert.equal(contentIn.economy.transition.duration, 0.08)
  assert.equal(contentOut.economy.transition.duration, 0.06)
  assert.equal(paneIn.economy(1).initial, false) // sem animação na troca de aba
  assert.equal(paneIn.fluid(1).initial.x, 12)
  assert.equal(paneIn.fluid(-1).initial.x, -12)
  assert.equal(paneIn.fluid(0).initial.x, 0)
  assert.equal(paneIn.balanced(1).initial.x, undefined)
  assert.equal(STAGGER_S.fluid, 0.035)
})

// O mascote tem molas de personagem (pêndulo do Neko pendurado e pulo do sentado), de propósito bem balançadas e fora da caixa: não são do movimento do notch
const CHARACTER = ['components/mascot.tsx']

test('nenhum componente escreve mola própria: stiffness só em lib/motion.ts (fora o mascote)', () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src')
  const hits = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) walk(full)
      else if (/\.(ts|tsx|css)$/.test(e.name) && /stiffness\s*:/.test(fs.readFileSync(full, 'utf8'))) hits.push(path.relative(root, full).replaceAll('\\', '/'))
    }
  }
  walk(root)
  assert.deepEqual(hits.filter((h) => !CHARACTER.includes(h)), ['lib/motion.ts'])
})

test('nada anima em loop: nenhum infinite nos arquivos desta fase', () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src')
  for (const f of ['lib/motion.ts', 'styles/polish.css', 'hooks/use-motion-level.ts']) {
    assert.ok(!/infinite|repeat:\s*Infinity/.test(fs.readFileSync(path.join(root, f), 'utf8')), f)
  }
})
