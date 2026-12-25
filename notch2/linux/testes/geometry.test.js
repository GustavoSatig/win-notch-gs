'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const g = require('../geometry')

const SIZE = { width: 900, height: 420 }

test('zoom: P, M e G; qualquer outra coisa vira M', () => {
  assert.equal(g.zoomFor('P'), 0.85)
  assert.equal(g.zoomFor('M'), 1)
  assert.equal(g.zoomFor('G'), 1.15)
  for (const v of ['x', '', null, undefined, 3, 'constructor', '__proto__']) assert.equal(g.zoomFor(v), 1)
})

test('tamanho da janela = 900×420 vezes o zoom, arredondado', () => {
  assert.deepEqual(g.windowSize(1), { width: 900, height: 420 })
  assert.deepEqual(g.windowSize(0.85), { width: 765, height: 357 })
  assert.deepEqual(g.windowSize(1.15), { width: 1035, height: 483 })
})

test('posição: centralizada na tela, colada no topo, com deslocamento vertical', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1200 }
  assert.deepEqual(g.windowPosition(screen, g.windowSize(1)), { x: 510, y: 0 })
  assert.deepEqual(g.windowPosition(screen, g.windowSize(1), { offsetY: 32 }), { x: 510, y: 32 })
  // monitor que não começa em 0,0 (principal à direita do outro)
  assert.deepEqual(g.windowPosition({ x: 1920, y: 100, width: 1920, height: 1080 }, g.windowSize(1)), { x: 2430, y: 100 })
})

test('offsetY: inteiro entre -100 e 400; lixo vira 0', () => {
  assert.equal(g.clampOffsetY(32), 32)
  assert.equal(g.clampOffsetY(31.6), 32)
  assert.equal(g.clampOffsetY(9999), 400)
  assert.equal(g.clampOffsetY(-9999), -100)
  for (const v of [undefined, null, 'x', NaN, Infinity, {}]) assert.equal(g.clampOffsetY(v), 0)
})

test('recorte: px de CSS × zoom, dentro das bordas da janela', () => {
  assert.deepEqual(g.shapeRects({ x: 300, y: 0, w: 300, h: 40 }, 1, SIZE), [{ x: 300, y: 0, width: 300, height: 40 }])
  assert.deepEqual(g.shapeRects({ x: 300, y: 0, w: 300, h: 40 }, 1.15, g.windowSize(1.15)), [{ x: 345, y: 0, width: 345, height: 46 }])
  // passa da borda: corta; negativo: sobe para 0
  assert.deepEqual(g.shapeRects({ x: -10, y: -5, w: 2000, h: 2000 }, 1, SIZE), [{ x: 0, y: 0, width: 900, height: 420 }])
})

test('recorte: rects substitui o retângulo único; inválido vira 1×1', () => {
  const r = g.shapeRects({ x: 0, y: 0, w: 1, h: 1, rects: [{ x: 10, y: 0, w: 20, h: 10 }, { x: 100, y: 0, w: 20, h: 10 }] }, 1, SIZE)
  assert.equal(r.length, 2)
  assert.deepEqual(r[1], { x: 100, y: 0, width: 20, height: 10 })
  for (const bad of [{ x: NaN, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 0, h: 10 }, { x: 5000, y: 0, w: 10, h: 10 }]) {
    assert.deepEqual(g.shapeRects(bad, 1, SIZE), [{ x: 0, y: 0, width: 1, height: 1 }])
  }
})

test('recorte opaco: tira a margem do brilho e o lugar dos ombros e arredonda os cantos de baixo', () => {
  // painel aberto: notch de 700×310; o bounds tem 40 px a mais de cada lado (30 do brilho + 10 do ombro) e 30 embaixo
  const rects = g.shapeRects({ x: 60, y: 0, w: 780, h: 340 }, 1, SIZE, true)
  const box = { x0: Math.min(...rects.map((r) => r.x)), x1: Math.max(...rects.map((r) => r.x + r.width)), y1: Math.max(...rects.map((r) => r.y + r.height)) }
  assert.deepEqual(box, { x0: 100, x1: 800, y1: 310 })
  assert.deepEqual(rects[0], { x: 100, y: 0, width: 700, height: 294 }) // do topo ao começo dos cantos, na largura do notch
  assert.ok(rects.length > 2) // cantos em degraus
  // a última linha é mais estreita que o corpo (canto arredondado)
  const last = rects[rects.length - 1]
  assert.ok(last.width < 700 && last.y + last.height === 310)
  // sem retângulos que se sobreponham dentro da janela
  for (const r of rects) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 900 && r.y + r.height <= 420)
})

test('recorte opaco: notch fechado (237×64 de bounds) vira 157×34; só o mascote (30×22) fica como veio', () => {
  const closed = g.shapeRects({ x: 331, y: 0, w: 237, h: 64 }, 1, SIZE, true)
  assert.equal(Math.max(...closed.map((r) => r.x + r.width)) - Math.min(...closed.map((r) => r.x)), 157)
  assert.equal(Math.max(...closed.map((r) => r.y + r.height)), 34)
  assert.deepEqual(g.shapeRects({ x: 0, y: 0, w: 30, h: 22 }, 1, SIZE, true), [{ x: 0, y: 0, width: 30, height: 22 }])
})

test('cursor dentro ou fora do recorte', () => {
  const rects = [{ x: 100, y: 0, width: 50, height: 20 }]
  assert.equal(g.insideShape({ x: 600, y: 10 }, { x: 500, y: 0 }, rects), true)
  assert.equal(g.insideShape({ x: 650, y: 10 }, { x: 500, y: 0 }, rects), false) // borda direita é fora
  assert.equal(g.insideShape({ x: 600, y: 30 }, { x: 500, y: 0 }, rects), false)
})
