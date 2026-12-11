// Área clicável (lib/bounds.ts): Modo Notch igual ao cálculo antigo; Modo Dock em retângulos de base e cartão
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { islandBounds, dockBounds, mergeRects, boxOf, cardTop, NEKO_HANG } = await import('../../src/lib/bounds.ts')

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

// ---------- Dock no topo (edge: 'top') ----------
const TOP = (o) => dockBounds({ dx: 0, tight: false, view: V, edge: 'top', card: null, ...o })

test('sem edge = edge bottom (nada muda para quem não manda a borda)', () => {
  const cases = [
    { base: { kind: 'dock', w: 600 }, card: null },
    { base: { kind: 'dock', w: 600 }, card: { w: 320, h: 200 } },
    { base: { kind: 'dock', w: 700 }, card: { w: 320, h: 150, cx: 40 } },
    { base: { kind: 'neko' }, card: null },
    { base: { kind: 'neko' }, card: { w: 760, h: 310 } },
  ]
  for (const c of cases) {
    for (const tight of [false, true]) {
      const a = dockBounds({ ...c, dx: 0, tight, view: V })
      assert.deepEqual(dockBounds({ ...c, dx: 0, tight, view: V, edge: 'bottom' }), a, JSON.stringify(c))
    }
  }
  assert.equal(cardTop({ w: 320, h: 200 }, V), 420 - 6 - 40 - 8 - 200)
})

test('topo: dock colado na borda (y 0), 12 nas laterais, sem folga embaixo', () => {
  const { rects, box } = TOP({ base: { kind: 'dock', w: 600 } })
  assert.equal(rects.length, 1)
  assert.deepEqual(rects[0], { x: 450 - 300 - 12, y: 0, w: 624, h: 40 })
  assert.deepEqual(box, rects[0])
})

test('topo: cartão começa em y 40 (encostado na base) com 30 de margem embaixo e dos lados', () => {
  const { rects, box } = TOP({ base: { kind: 'dock', w: 600 }, card: { w: 320, h: 200 } })
  assert.equal(rects.length, 2)
  const [base, card] = rects
  assert.equal(card.y, 40)
  assert.equal(base.y + base.h, card.y) // encostado, sem vão
  assert.equal(card.w, 320 + 60)
  assert.equal(card.x, 450 - 160 - 30)
  assert.equal(card.h, 8 + 200 + 30)
  assert.equal(cardTop({ w: 320, h: 200 }, V, 'top'), 48) // o cartão em si, 8 px abaixo do dock
  assert.deepEqual(box, boxOf(rects))
})

test('topo: Neko pendurado tight = 30 x 22 em y 0; solto, com a margem do brilho', () => {
  assert.deepEqual(NEKO_HANG, { w: 30, h: 22 })
  assert.deepEqual(TOP({ base: { kind: 'neko' }, tight: true }).rects, [{ x: 435, y: 0, w: 30, h: 22 }])
  assert.deepEqual(TOP({ base: { kind: 'neko' } }).rects, [islandBounds(30, 22, 0, false, false, 0, false, V)])
  // painel aberto pelo Neko: o cartão começa na mesma linha (40) do dock, como no Neko sentado
  const { rects } = TOP({ base: { kind: 'neko' }, card: { w: 760, h: 310 } })
  assert.equal(rects[1].y, 40)
})

test('topo: menu de app centrado no ícone e preso para caber na janela', () => {
  const at = (cx) => TOP({ base: { kind: 'dock', w: 700 }, card: { w: 320, h: 150, cx } }).rects[1]
  assert.equal(at(300).x, 300 - 160 - 30)
  assert.equal(at(40).x, 0)
  assert.equal(at(40).w, 320 + 30)
  const right = at(890)
  assert.equal(right.x + right.w, 900)
})

test('topo: pergunta de 320 e painel maior que a janela ficam dentro dela', () => {
  const q = TOP({ base: { kind: 'dock', w: 600 }, card: { w: 520, h: 320 } }).rects
  assert.equal(q[1].y + q[1].h, 40 + 8 + 320 + 30)
  assert.ok(q[1].y + q[1].h <= 420)
  const { rects } = TOP({ base: { kind: 'dock', w: 880 }, card: { w: 900, h: 400 } })
  for (const r of rects) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 900 && r.y + r.h <= 420, JSON.stringify(r))
  assert.equal(rects[1].y + rects[1].h, 420) // cortado embaixo
})

test('topo: mergeRects mantém a base primeiro (base com base, cartão com cartão)', () => {
  const a = TOP({ base: { kind: 'dock', w: 600 } }).rects
  const b = TOP({ base: { kind: 'dock', w: 500 }, card: { w: 320, h: 200 } }).rects
  const m = mergeRects(a, b)
  assert.equal(m.length, 2)
  assert.equal(m[0].y, 0)
  assert.equal(m[1].y, 40)
})
