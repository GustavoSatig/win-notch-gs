// Enfeites do Neko (N3, lib/neko-accessories.ts): os 6 do catálogo passam no parseAccessory, cabem na caixa 2..62 em todo bicho
// embutido (lib/neko-skins/*.ts, levados pela âncora do encaixe), traço ≥ 1,2 e o indicador esconde o enfeite do mesmo encaixe.
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const { parseAccessory, REFERENCE_ANCHORS, SLOT_ANCHOR, SKIN_LIMITS } = await import('../../src/lib/neko-skin.ts')
const { NEKO_ACCESSORIES, ACCESSORY_SLOTS, resolveAccessories, visibleAccessories, shapesBox } = await import('../../src/lib/neko-accessories.ts')

// Todos os bichos embutidos (como no neko-skin.test.mjs): bicho novo da N2 entra no teste sozinho
const SKIN_DIR = new URL('../../src/lib/neko-skins/', import.meta.url)
const skins = []
for (const file of fs.readdirSync(SKIN_DIR).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = await import(new URL(file, SKIN_DIR).href)
  for (const value of Object.values(mod)) if (value && typeof value === 'object' && value.format === 1 && 'body' in value) skins.push(value)
}
const clone = (o) => JSON.parse(JSON.stringify(o))
const MIN_STROKE = 1.2 // traço mais fino que isso some em 24 px

test('os 6 enfeites decididos: gorro, boné, coroa (cabeça), óculos escuros (rosto), laço, cachecol (pescoço)', () => {
  assert.deepEqual(NEKO_ACCESSORIES.map((a) => [a.slot, a.id, a.name]), [
    ['head', 'gorro', 'Gorro'],
    ['head', 'bone', 'Boné'],
    ['head', 'coroa', 'Coroa'],
    ['face', 'oculos-escuros', 'Óculos escuros'],
    ['neck', 'laco', 'Laço'],
    ['neck', 'cachecol', 'Cachecol'],
  ])
  for (const slot of ACCESSORY_SLOTS) assert.ok(NEKO_ACCESSORIES.some((a) => a.slot === slot), slot)
})

test('todo enfeite passa no parseAccessory sem perder nada', () => {
  for (const a of NEKO_ACCESSORIES) {
    const { accessory, errors } = parseAccessory(clone(a))
    assert.deepEqual(errors, [], a.id)
    assert.deepEqual(accessory, clone(a), a.id)
  }
})

test('traço ≥ 1,2 e sem giro (a caixa do teste não conta giro)', () => {
  for (const a of NEKO_ACCESSORIES) {
    for (const [i, s] of a.shapes.entries()) {
      if (s.stroke && s.stroke !== 'none') assert.ok((s.sw ?? 1) >= MIN_STROKE, `${a.id}[${i}]: traço ${s.sw}`)
      assert.equal(s.rotate, undefined, `${a.id}[${i}]`)
    }
  }
})

test('cada enfeite cabe na caixa 2..62 (com metade do traço) em todo bicho embutido', () => {
  assert.ok(skins.length >= 1)
  for (const skin of skins) {
    for (const a of NEKO_ACCESSORIES) {
      const anchor = SLOT_ANCHOR[a.slot]
      const dx = skin.anchors[anchor][0] - REFERENCE_ANCHORS[anchor][0]
      const dy = skin.anchors[anchor][1] - REFERENCE_ANCHORS[anchor][1]
      const [x0, y0, x1, y1] = shapesBox(a.shapes, dx, dy)
      const where = `${a.id} no ${skin.id}: ${[x0, y0, x1, y1].map((n) => n.toFixed(2)).join(' ')}`
      assert.ok(x0 >= SKIN_LIMITS.min && y0 >= SKIN_LIMITS.min, where)
      assert.ok(x1 <= SKIN_LIMITS.max && y1 <= SKIN_LIMITS.max, where)
    }
  }
})

test('cada enfeite fica perto da âncora do encaixe (cabeça em cima, rosto no meio, pescoço embaixo)', () => {
  for (const a of NEKO_ACCESSORIES) {
    const [x0, y0, x1, y1] = shapesBox(a.shapes)
    const [ax, ay] = REFERENCE_ANCHORS[SLOT_ANCHOR[a.slot]]
    assert.ok(x0 < ax && ax < x1, a.id + ': âncora dentro na horizontal')
    assert.ok(y0 - 6 <= ay && ay <= y1 + 6, a.id + ': âncora perto na vertical')
  }
  const center = (a) => { const b = shapesBox(a.shapes); return (b[1] + b[3]) / 2 }
  const bySlot = (slot) => NEKO_ACCESSORIES.filter((a) => a.slot === slot).map(center)
  assert.ok(Math.max(...bySlot('head')) < Math.min(...bySlot('face')))
  assert.ok(Math.max(...bySlot('face')) < Math.min(...bySlot('neck')))
})

test('o indicador esconde o enfeite do mesmo encaixe; o resto continua', () => {
  for (const head of NEKO_ACCESSORIES.filter((a) => a.slot === 'head')) {
    const all = resolveAccessories({ head: head.id, face: 'oculos-escuros', neck: 'laco' })
    assert.deepEqual(all.map((a) => a.id), [head.id, 'oculos-escuros', 'laco'])
    assert.deepEqual(visibleAccessories(all, { glasses: false, headphones: false }).map((a) => a.id), [head.id, 'oculos-escuros', 'laco'])
    assert.deepEqual(visibleAccessories(all, { glasses: true, headphones: false }).map((a) => a.id), [head.id, 'laco'])
    assert.deepEqual(visibleAccessories(all, { glasses: true, headphones: true }).map((a) => a.id), ['laco'])
  }
  // encaixe trocado e id desconhecido não aparecem
  assert.deepEqual(resolveAccessories({ head: 'laco', face: 'gorro', neck: 'xyz' }), [])
})

test('caixa das formas: traço, espelho e deslocamento', () => {
  assert.deepEqual(shapesBox([{ el: 'rect', x: 10, y: 10, w: 4, h: 2, fill: 'mood' }]), [10, 10, 14, 12])
  assert.deepEqual(shapesBox([{ el: 'circle', cx: 20, cy: 20, r: 2, stroke: 'ink', sw: 2 }]), [17, 17, 23, 23])
  assert.deepEqual(shapesBox([{ el: 'path', d: 'M10 10 L12 14', stroke: 'ink', sw: 1.2, mirror: true }]), [9.4, 9.4, 54.6, 14.6])
  assert.deepEqual(shapesBox([{ el: 'ellipse', cx: 32, cy: 32, rx: 4, ry: 2, fill: 'mood' }], 1, -2), [29, 28, 37, 32])
})
