// Mão rápida › Dois dedos trocam a música (lib/swipe.ts, hooks/use-swipe-track.ts e a ligação no cartão da Agora e na tela Música)
// Rodar (em notch2/ui): node --test tools/testes/dois-dedos.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const { createSwipe, wheelPixels, SWIPE_DISTANCE, SWIPE_QUIET_MS } = await import('../../src/lib/swipe.ts')
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n')

// Relógio falso e ajudante: cada evento do touchpad chega `gap` ms depois do anterior
function rig() {
  let t = 1000
  const swipe = createSwipe(() => t)
  const out = []
  const wheel = (dx, dy = 0, extra = {}, gap = 8) => {
    t += gap
    const r = swipe.push({ dx, dy, buttons: 0, shift: false, ...extra })
    if (r) out.push(r)
    return r
  }
  return { swipe, out, wheel, wait: (ms) => { t += ms } }
}

test('um gesto longo troca uma vez só: 60 px passam, o resto do gesto e a inércia ficam na trava', () => {
  const { out, wheel } = rig()
  for (let i = 0; i < 40; i++) wheel(10) // 400 px de dedos para a esquerda
  assert.deepEqual(out, ['next'])
})

test('inércia de 1 s depois do gesto não troca de novo (cada evento renova a trava)', () => {
  const { out, wheel } = rig()
  for (let i = 0; i < 10; i++) wheel(12) // 120 px: troca
  for (let i = 0; i < 125; i++) wheel(Math.max(1, 12 - i * 0.1)) // 1 s de cauda, evento a cada 8 ms
  assert.deepEqual(out, ['next'])
  // 179 ms de pausa ainda é o mesmo gesto
  const { out: out2, wheel: w2, wait } = rig()
  for (let i = 0; i < 10; i++) w2(12)
  wait(100)
  w2(30, 0, {}, 0)
  w2(30, 0, {}, SWIPE_QUIET_MS - 1)
  assert.deepEqual(out2, ['next'])
})

test('dois gestos separados (mais de 180 ms sem evento) trocam duas vezes, cada um no seu sentido', () => {
  const { out, wheel, wait } = rig()
  for (let i = 0; i < 10; i++) wheel(10)
  wait(SWIPE_QUIET_MS + 1)
  for (let i = 0; i < 10; i++) wheel(-10)
  wait(SWIPE_QUIET_MS + 1)
  for (let i = 0; i < 10; i++) wheel(10)
  assert.deepEqual(out, ['next', 'prev', 'next'])
})

test('direção: dedos para a esquerda (deltaX positivo) é próxima, para a direita é anterior', () => {
  assert.deepEqual(((r) => { r.wheel(80); return r.out })(rig()), ['next'])
  assert.deepEqual(((r) => { r.wheel(-80); return r.out })(rig()), ['prev'])
})

test('limite: 60 px exatos não trocam, passou de 60 troca; gesto curto some depois da pausa', () => {
  const a = rig()
  a.wheel(SWIPE_DISTANCE)
  assert.deepEqual(a.out, [])
  a.wheel(1)
  assert.deepEqual(a.out, ['next'])
  // 50 px, pausa, 50 px: são dois gestos curtos, nenhum troca
  const b = rig()
  b.wheel(50)
  b.wait(SWIPE_QUIET_MS + 1)
  b.wheel(50)
  assert.deepEqual(b.out, [])
})

test('diagonal e rolagem vertical não trocam: o lateral precisa ser 1,5 vez maior que o vertical', () => {
  const { out, wheel } = rig()
  for (let i = 0; i < 30; i++) wheel(5, 5) // 150 px dos dois lados
  assert.deepEqual(out, [])
  const b = rig()
  for (let i = 0; i < 30; i++) b.wheel(2, 30) // rolando a página com um tremor lateral
  assert.deepEqual(b.out, [])
  // 100 de lateral para 60 de vertical (razão 1,67): troca
  const c = rig()
  c.wheel(100, 60)
  assert.deepEqual(c.out, ['next'])
  // 90 de lateral para 70 de vertical (razão 1,29): não
  const d = rig()
  d.wheel(90, 70)
  assert.deepEqual(d.out, [])
})

test('Shift+roda é ignorado e não renova a trava', () => {
  const { out, wheel } = rig()
  for (let i = 0; i < 20; i++) wheel(40, 0, { shift: true })
  assert.deepEqual(out, [])
})

test('botão apertado (arrastando a onda ou o notch) é ignorado', () => {
  const { out, wheel, swipe } = rig()
  for (let i = 0; i < 20; i++) wheel(40, 0, { buttons: 1 })
  assert.deepEqual(out, [])
  // o gesto de verdade logo depois ainda vale
  wheel(80)
  assert.deepEqual(out, ['next'])
  assert.equal(swipe.push({ dx: 500, dy: 0, buttons: 2, shift: false }), null)
})

test('arrastar a onda no meio de um gesto não troca duas faixas: a trava segue valendo', () => {
  const { out, wheel } = rig()
  for (let i = 0; i < 10; i++) wheel(12) // troca
  for (let i = 0; i < 5; i++) wheel(30, 0, { buttons: 1 }) // ponteiro apertado: ignorado
  for (let i = 0; i < 20; i++) wheel(12)
  assert.deepEqual(out, ['next'])
})

test('valores inválidos (NaN, infinito) não quebram nem trocam', () => {
  const { out, wheel } = rig()
  wheel(Number.NaN)
  wheel(Number.POSITIVE_INFINITY)
  wheel(10, Number.NaN)
  assert.deepEqual(out, [])
})

test('mouse com inclinação lateral: um toque troca, o toque seguinte (depois da pausa) troca de novo', () => {
  const { out, wheel, wait } = rig()
  wheel(100)
  wait(300)
  wheel(100)
  assert.deepEqual(out, ['next', 'next'])
})

test('reset zera a soma e a trava', () => {
  const { out, wheel, swipe } = rig()
  wheel(80)
  swipe.reset()
  wheel(80, 0, {}, 1)
  assert.deepEqual(out, ['next', 'next'])
})

test('wheelPixels: pixels ficam como estão, linhas e páginas viram pixels', () => {
  assert.equal(wheelPixels(10, 0), 10)
  assert.equal(wheelPixels(3, 1), 48)
  assert.equal(wheelPixels(1, 2), 400)
})

test('ligação: o cartão da Agora e a tela Música usam o gesto na <section> inteira; o celular fica sem', () => {
  const hook = read('src/hooks/use-swipe-track.ts')
  assert.match(hook, /if \(remote\) return undefined/)
  assert.match(hook, /createSwipe\(Date\.now\)/)
  assert.match(hook, /action === 'next' \? media\.canNext : media\.canPrev/, 'respeita canNext e canPrev')
  assert.match(hook, /buttons: event\.buttons/)
  assert.match(hook, /shift: event\.shiftKey/)
  assert.doesNotMatch(hook, /preventDefault|setTimeout|setInterval|requestAnimationFrame|addEventListener/, 'nada de timer nem ouvinte novo')
  const card = read('src/components/media-card.tsx')
  assert.match(card, /const onWheel = useSwipeTrack\(current, onAction\)/)
  assert.match(card, /onClick=\{\(\) => onFocus\(media\.id\)\}\n\s+onWheel=\{onWheel\}/)
  const view = read('src/components/media-view.tsx')
  assert.match(view, /const onWheel = useSwipeTrack\(media, onAction\)/)
  assert.match(view, /onClick=\{\(\) => onFocus\(media\.id\)\}\n\s+onWheel=\{onWheel\}/)
  // o hook roda antes do "Nada tocando" do cartão (regra dos hooks)
  assert.ok(card.indexOf('useSwipeTrack(current') < card.indexOf('if (!sessions.length)'))
})

test('dicas dos botões trazem o gesto no PC e o texto de antes no celular', () => {
  const card = read('src/components/media-card.tsx')
  assert.match(card, /remote \? 'Anterior' : 'Anterior \(dois dedos para a direita\)'/)
  assert.match(card, /remote \? 'Próxima' : 'Próxima \(dois dedos para a esquerda\)'/)
})

test('a onda e o arrasto do notch continuam com ponteiro e botão (é por isso que botão apertado deixa o gesto de fora)', () => {
  const parts = read('src/components/media-parts.tsx')
  assert.match(parts, /onPointerDown/)
  assert.match(parts, /setPointerCapture/)
  assert.match(read('src/hooks/use-notch-drag.ts'), /pointer/i)
})
