// Área clicável (lib/bounds.ts): Modo Notch igual ao cálculo antigo; Modo Dock em retângulos de base e cartão
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { islandBounds, dockBounds, mergeRects, boxOf } = await import('../../src/lib/bounds.ts')

// Cópia do reportBounds de antes da 2A (notch.tsx), para comparar número por número
function oldReport(w, h, dx, floating, up, edge, tight, view) {
  const SHOULDER = 10, GLOW_MARGIN = 30
  const half = w / 2 + SHOULDER
  const center = Math.min(Math.max(view.w / 2 + dx, half), view.w - half)
  const fullW = tight ? w : w + 2 * (SHOULDER + GLOW_MARGIN)
  const fullH = tight ? h : h + (floating ? GLOW_MARGIN + edge : GLOW_MARGIN)
  const tightOffset = tight && floating ? edge : 0
  return { x: Math.round(center - fullW / 2), y: up ? Math.round(view.h - fullH - tightOffset) : tightOffset, w: Math.round(fullW), h: Math.round(fullH) }
}

const V = { w: 900, h: 420 }

test('islandBounds = reportBounds antigo', () => {
  const cases = [
    [148, 34, 0, false, false, 30, false], // faixa
    [30, 22, 0, false, false, 30, true], // Neko pendurado (tight)
    [760, 310, 0, false, false, 30, false], // painel
    [522, 54, 300, true, false, 30, false], // menu, ilha arrastada para a direita (presa na lateral)
    [660, 62, -120.5, true, true, 6, false], // ilha abrindo para cima
    [30, 24, 0, true, true, 6, true], // Neko sentado (tight, flutuando)
    [880, 40, 0, true, true, 6, false], // dock largo
  ]
  for (const c of cases) assert.deepEqual(islandBounds(...c, V), oldReport(...c, V), JSON.stringify(c))
})

test('dock: 0 px em cima, 12 nas laterais, 6 embaixo', () => {
  const { rects, box } = dockBounds({ base: { kind: 'dock', w: 600 }, card: null, dx: 0, tight: false, view: V })
  assert.equal(rects.length, 1)
  assert.deepEqual(rects[0], { x: 450 - 300 - 12, y: 420 - 46, w: 624, h: 46 })
  assert.deepEqual(box, rects[0])
})

test('Neko sentado: tight só ele (30 x 24, 6 acima da borda); solto, com a margem do brilho', () => {
  const tight = dockBounds({ base: { kind: 'neko' }, card: null, dx: 0, tight: true, view: V }).rects
  assert.deepEqual(tight, [{ x: 435, y: 420 - 6 - 24, w: 30, h: 24 }])
  const loose = dockBounds({ base: { kind: 'neko' }, card: null, dx: 0, tight: false, view: V }).rects
  assert.deepEqual(loose, [oldReport(30, 24, 0, true, true, 6, false, V)])
})

test('cartão encosta no dock (sem vão) e tem 30 de margem em cima e dos lados', () => {
  const { rects, box } = dockBounds({ base: { kind: 'dock', w: 600 }, card: { w: 320, h: 200 }, dx: 0, tight: false, view: V })
  assert.equal(rects.length, 2)
  const [base, card] = rects
  assert.equal(card.y + card.h, base.y) // encostado
  assert.equal(card.w, 320 + 60)
  assert.equal(card.x, 450 - 160 - 30)
  assert.equal(card.y, 420 - 6 - 40 - 8 - 200 - 30)
  assert.deepEqual(box, boxOf(rects))
})

test('menu de app centrado no ícone; preso para caber na janela', () => {
  const at = (cx) => dockBounds({ base: { kind: 'dock', w: 700 }, card: { w: 320, h: 150, cx }, dx: 0, tight: false, view: V }).rects[1]
  assert.equal(at(300).x, 300 - 160 - 30)
  assert.equal(at(40).x, 0) // centro preso em 160: começa em -30 e é cortado à janela
  assert.equal(at(40).w, 320 + 30)
  const right = at(890)
  assert.equal(right.x + right.w, 900)
})

test('painel maior que a janela é cortado (nada fora da janela)', () => {
  const { rects } = dockBounds({ base: { kind: 'dock', w: 880 }, card: { w: 900, h: 400 }, dx: 0, tight: false, view: V })
  for (const r of rects) {
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 900 && r.y + r.h <= 420, JSON.stringify(r))
  }
  assert.equal(rects[1].y, 0)
})

test('mergeRects junta peça com peça (cresce antes da animação)', () => {
  const a = [{ x: 10, y: 374, w: 100, h: 46 }]
  const b = [{ x: 0, y: 374, w: 50, h: 46 }, { x: 100, y: 100, w: 200, h: 274 }]
  assert.deepEqual(mergeRects(a, b), [{ x: 0, y: 374, w: 110, h: 46 }, { x: 100, y: 100, w: 200, h: 274 }])
})
