// Mão rápida › Roda do mouse no volume (lib/wheel-volume.ts, hooks/use-wheel-volume.ts e a ligação no notch, no painel e nos Ajustes)
// Rodar (em notch2/ui): node --test tools/testes/roda-volume.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const W = await import('../../src/lib/wheel-volume.ts')
const { createSwipe } = await import('../../src/lib/swipe.ts')
const { DEFAULT_SETTINGS, normalizeSettings } = await import('../../src/lib/settings.ts')
const { DEFAULT_CAPABILITIES, canVolumeStep } = await import('../../src/lib/capabilities.ts')
const { searchSettings, SETTINGS_INDEX } = await import('../../src/lib/settings-index.ts')
const { RELAY_KIND, remoteCapabilities } = await import('../../src/lib/remote.ts')
const { PHONE_SETTINGS_KEYS } = await import('../../src/lib/remote-settings.ts')
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const event = (over = {}) => ({ wheelDeltaY: 120, deltaX: 0, buttons: 0, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...over })
function gateRig() {
  let t = 1000
  const gate = W.createWheelGate(() => t)
  return { gate, wait: (ms) => { t += ms } }
}

test('roda de mouse: para cima soma, para baixo tira, giro duplo no mesmo evento conta dois', () => {
  assert.equal(W.wheelNotches(event()), 1)
  assert.equal(W.wheelNotches(event({ wheelDeltaY: -120 })), -1)
  assert.equal(W.wheelNotches(event({ wheelDeltaY: 240 })), 2)
  assert.equal(W.wheelNotches(event({ wheelDeltaY: -360 })), -3)
})

test('touchpad e rolagem contínua (não múltiplo de 120), zero, ausente ou estranho: ignorado', () => {
  for (const wheelDeltaY of [3, -7, 30, 119, 121, -180, 12.5, 0, -0, undefined, NaN, Infinity]) assert.equal(W.wheelNotches(event({ wheelDeltaY })), 0, String(wheelDeltaY))
})

test('Ctrl, Shift, Alt, Win ou botão apertado: ignorado', () => {
  for (const key of ['ctrlKey', 'shiftKey', 'altKey', 'metaKey']) assert.equal(W.wheelNotches(event({ [key]: true })), 0, key)
  for (const buttons of [1, 2, 4]) assert.equal(W.wheelNotches(event({ buttons })), 0, `buttons ${buttons}`)
})

test('lateral é da troca de música: não mexe no volume, e a roda vertical não troca a faixa', () => {
  assert.equal(W.wheelNotches(event({ deltaX: 100, wheelDeltaY: 0 })), 0)
  assert.equal(W.wheelNotches(event({ deltaX: 40, wheelDeltaY: 120 })), 0)
  let t = 0
  const swipe = createSwipe(() => (t += 20))
  for (let i = 0; i < 30; i++) assert.equal(swipe.push({ dx: 0, dy: 100, buttons: 0, shift: false }), null)
})

test('chegada do mouse: 249 ms ainda é ignorado, 250 ms vale', () => {
  const a = gateRig()
  a.gate.enter()
  a.wait(249)
  assert.equal(a.gate.accept(), false)
  const b = gateRig()
  b.gate.enter()
  b.wait(250)
  assert.equal(b.gate.accept(), true)
})

test('gesto que vem de fora: cada giro ignorado recomeça os 250 ms; depois da pausa vale e continua valendo', () => {
  const { gate, wait } = gateRig()
  gate.enter()
  for (let i = 0; i < 20; i++) {
    wait(100)
    assert.equal(gate.accept(), false, `giro ${i}`)
  }
  wait(249)
  assert.equal(gate.accept(), false)
  wait(250)
  for (let i = 0; i < 10; i++) {
    assert.equal(gate.accept(), true)
    wait(20)
  }
})

test('sair e voltar pede a espera de novo; giro sem a chegada do mouse conta como chegada', () => {
  const { gate, wait } = gateRig()
  gate.enter()
  wait(300)
  assert.equal(gate.accept(), true)
  gate.leave()
  wait(5000)
  assert.equal(gate.accept(), false) // o WebView2 não repetiu a chegada
  wait(250)
  assert.equal(gate.accept(), true)
  gate.leave()
  gate.enter()
  assert.equal(gate.accept(), false)
})

test('soma de giros: junta, limita a 5 passos, zera depois de mandar e giros que se anulam não mandam nada', () => {
  const batch = W.createWheelBatch()
  assert.equal(batch.take(), 0)
  batch.add(1); batch.add(2)
  assert.equal(batch.take(), 3)
  assert.equal(batch.take(), 0)
  for (let i = 0; i < 9; i++) batch.add(1)
  assert.equal(batch.take(), 5)
  assert.equal(batch.take(), 0) // o que passou do teto se perde
  for (let i = 0; i < 9; i++) batch.add(-1)
  assert.equal(batch.take(), -5)
  batch.add(1); batch.add(-1)
  assert.equal(batch.take(), 0)
  assert.equal(W.WHEEL_BATCH_MS, 50)
})

test('painel aberto: só os 52 px de cima', () => {
  assert.equal(W.inPanelHeader(0, 0), true)
  assert.equal(W.inPanelHeader(51.9, 0), true)
  assert.equal(W.inPanelHeader(52, 0), false)
  assert.equal(W.inPanelHeader(60, 14), true)
  assert.equal(W.inPanelHeader(66, 14), false)
  assert.equal(W.inPanelHeader(13, 14), false)
})

test('ajuste: ligado por padrão, só false desliga, não vai para o celular', () => {
  assert.equal(DEFAULT_SETTINGS.wheelVolume, true)
  assert.equal(normalizeSettings({}).wheelVolume, true)
  assert.equal(normalizeSettings({ wheelVolume: false }).wheelVolume, false)
  assert.equal(normalizeSettings({ wheelVolume: 'não' }).wheelVolume, true)
  assert.ok(!PHONE_SETTINGS_KEYS.includes('wheelVolume'))
})

test('capacidade volumeStep: chave ausente vale não; no celular é sempre não e a mensagem não sai', () => {
  const caps = (c) => ({ ...DEFAULT_CAPABILITIES, caps: c })
  assert.equal(canVolumeStep(caps({})), false)
  assert.equal(canVolumeStep(caps({ volumeStep: false })), false)
  assert.equal(canVolumeStep(caps({ volumeStep: true })), true)
  assert.equal(canVolumeStep(remoteCapabilities(caps({ volumeStep: true }))), false)
  assert.equal(RELAY_KIND.volumeStep, 'drop')
})

test('busca dos Ajustes: "roda do mouse" leva à linha de Geral, e ela some sem a capacidade', () => {
  assert.equal(SETTINGS_INDEX.find((e) => e.id === 'general.wheelVolume').page, 'general')
  assert.equal(searchSettings('roda do mouse').entries[0]?.id, 'general.wheelVolume')
  assert.ok(!searchSettings('roda', [], (c) => c !== 'volumeStep').entries.some((e) => e.id === 'general.wheelVolume'))
})

test('ligação: só no notch (nunca no dock), fora do Modo Jogo, e os ícones de status da faixa não andam em dobro', () => {
  const notch = read('src/components/notch.tsx')
  assert.match(notch, /const wheelVolume = canVolumeStep\(capabilities\) && settings\.wheelVolume && !game && !docked/)
  assert.match(notch, /onWheelVolume=\{wheelVolume && !panelOnDock \?/)
  assert.match(notch, /onWheel=\{wheelVolume && \(mode === 'closed' \|\| \(mode === 'volume'/)
  assert.match(notch, /useWheelVolume\(\(\) => window\.clearTimeout\(openTimer\.current\)\)/)
  assert.match(notch, /keyOsd\?\.source === 'wheel'\) return \{ \.\.\.SIZES\.volume, w: Math\.max\(SIZES\.volume\.w, closedW\) \}/)
  assert.match(read('src/components/closed-pill.tsx'), /ownWheel=\{!wheelVolume\}/)
  assert.ok(!read('src/components/dock-bar.tsx').includes('ownWheel'))
  assert.ok(!read('src/components/dock-stack.tsx').includes('onWheel'))
})
