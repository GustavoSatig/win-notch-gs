// Prévia das janelas de um app do dock (lib/dock.ts): tamanho do cartão, lista ou blocos, itens
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { dockPeekItems, dockPeekLayout, dockPeekRows, dockPeekSize, peekListFit, appsPeekPlace, DOCK_MENU_W, PEEK_CLOSE_GUARD_MS, PEEK_MAX_ROWS, PEEK_MAX_TILES, PEEK_TILE_W } = await import('../../src/lib/dock.ts')

// Janela do host: 900 x 420 DIPs; em px de CSS, P 1058 x 494, M 900 x 420, G 782 x 365 (zoom 1,15)
const VIEWS = { P: { w: 1058, h: 494 }, M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
// Teto do cartão: altura da janela - 6 (folga) - 40 (dock) - 8 (vão) - 30 (brilho); largura - 60
const maxH = (v) => v.h - 84
const maxW = (v) => v.w - 60

const app = (n, over = {}) => ({
  key: 'exe:c:\\app.exe', name: 'App', icon: null, pinned: false, pinId: null, launchable: true,
  windows: Array.from({ length: n }, (_, i) => ({ id: 'w' + i, title: 'Janela ' + i, minimized: false, flashing: false })),
  ...over,
})

test('lista: largura do menu, altura cresce com as linhas e nunca passa do teto', () => {
  for (const [name, view] of Object.entries(VIEWS)) {
    let prev = 0
    for (let n = 1; n <= 10; n++) {
      const size = dockPeekSize(app(n), false, view)
      assert.equal(size.w, DOCK_MENU_W, `${name} ${n}`)
      assert.ok(size.h <= maxH(view), `${name} ${n}: ${size.h} > ${maxH(view)}`)
      assert.ok(size.h >= prev, `${name} ${n}: altura diminuiu`)
      prev = size.h
    }
  }
})

test('lista: até 6 linhas e "e mais N" com 7 ou mais', () => {
  assert.equal(PEEK_MAX_ROWS, 6)
  assert.equal(dockPeekRows(1, VIEWS.M), 1)
  assert.equal(dockPeekRows(6, VIEWS.M), 6)
  assert.equal(dockPeekRows(7, VIEWS.M), 6)
  assert.equal(dockPeekRows(40, VIEWS.G), 6)
  // com 7 ou mais cabe a linha "e mais N janelas" (16 + 4 px) além das 6 linhas
  assert.equal(dockPeekSize(app(7), false, VIEWS.M).h, dockPeekSize(app(6), false, VIEWS.M).h + 4 + 16)
  assert.equal(dockPeekSize(app(9), false, VIEWS.M).h, dockPeekSize(app(7), false, VIEWS.M).h)
})

test('lista: janela baixa tira linhas (piso de 3) em vez de passar do teto', () => {
  const low = { w: 900, h: 300 } // teto 216
  const rows = dockPeekRows(9, low)
  assert.ok(rows >= 3 && rows < 6)
  assert.ok(dockPeekSize(app(9), false, low).h <= maxH(low))
  assert.equal(dockPeekRows(9, { w: 900, h: 100 }), 3) // piso
})

test('blocos só com miniatura e de 1 a 4 janelas; 5 ou mais (ou sem miniatura) é lista', () => {
  assert.equal(PEEK_MAX_TILES, 4)
  for (let n = 1; n <= 10; n++) {
    assert.equal(dockPeekLayout(app(n), false), 'list', 'sem miniatura ' + n)
    assert.equal(dockPeekLayout(app(n), true), n <= 4 ? 'tiles' : 'list', 'com miniatura ' + n)
  }
  assert.equal(dockPeekLayout(app(0), true), 'list')
})

test('blocos: largura 16 + n x 168 + (n-1) x 8, altura 149, dentro do teto em M, G e P', () => {
  for (const [name, view] of Object.entries(VIEWS)) {
    for (let n = 1; n <= 4; n++) {
      const size = dockPeekSize(app(n), true, view)
      assert.equal(size.w, 16 + n * PEEK_TILE_W + (n - 1) * 8, `${name} ${n}`)
      assert.equal(size.h, 149, `${name} ${n}`)
      assert.ok(size.w <= maxW(view), `${name} ${n}: ${size.w} > ${maxW(view)}`)
      assert.ok(size.h <= maxH(view), `${name} ${n}`)
    }
  }
  assert.equal(dockPeekSize(app(4), true, VIEWS.G).w, 712)
})

test('5 janelas com miniatura dão lista, igual ao tamanho sem miniatura', () => {
  assert.deepEqual(dockPeekSize(app(5), true, VIEWS.M), dockPeekSize(app(5), false, VIEWS.M))
})

test('dockPeekItems mantém a ordem do host e as marcas', () => {
  const a = app(0, {
    windows: [
      { id: 'a', title: 'Primeira', minimized: false, flashing: true },
      { id: 'b', title: 'Segunda', minimized: true, flashing: false },
      { id: 'c', title: '', minimized: false, flashing: false },
    ],
  })
  assert.deepEqual(dockPeekItems(a), [
    { kind: 'window', id: 'a', title: 'Primeira', minimized: false, flashing: true },
    { kind: 'window', id: 'b', title: 'Segunda', minimized: true, flashing: false },
    { kind: 'window', id: 'c', title: '', minimized: false, flashing: false },
  ])
  assert.deepEqual(dockPeekItems(app(0)), [])
})
test('peekListFit: aba Apps (246 px) cabe 6 linhas; 7 ou mais ganham "e mais" (238 px); piso de 3; nunca passa da altura', () => {
  assert.deepEqual(peekListFit(1, 246), { rows: 1, h: 16 + 30 + 4 + 28 })
  assert.deepEqual(peekListFit(6, 246), { rows: 6, h: 16 + 30 + 4 + 6 * 28 })
  assert.deepEqual(peekListFit(9, 246), { rows: 6, h: 238 })
  assert.deepEqual(peekListFit(40, 246), { rows: 6, h: 238 })
  // altura menor (dica de teclado na tela) tira linhas, com piso de 3
  const low = peekListFit(9, 200)
  assert.ok(low.rows >= 3 && low.rows < 6 && low.h <= 200)
  assert.equal(peekListFit(9, 100).rows, 3)
  for (let n = 0; n <= 12; n++) for (const maxH of [150, 200, 246, 300]) {
    const fit = peekListFit(n, maxH)
    assert.ok(fit.rows <= Math.min(n, 6), `${n}/${maxH}`)
    if (fit.rows > 3) assert.ok(fit.h <= maxH, `${n}/${maxH}: ${fit.h}`)
  }
})

test('dockPeekRows é peekListFit com o teto do dock, em P, M e G', () => {
  for (const [name, view] of Object.entries(VIEWS)) {
    for (let n = 1; n <= 12; n++) assert.equal(dockPeekRows(n, view), peekListFit(n, maxH(view)).rows, `${name} ${n}`)
  }
})

test('appsPeekPlace: ao lado da coluna, na altura do ícone, preso dentro da aba e nunca negativo', () => {
  const root = { rootW: 728, rootH: 246 }
  // normal: 12 px depois da coluna, 8 px acima do ícone
  assert.deepEqual(appsPeekPlace({ ...root, tileTop: 60, colRight: 318, h: 134 }), { left: 330, top: 52 })
  // ícone no topo: não sai por cima
  assert.equal(appsPeekPlace({ ...root, tileTop: 2, colRight: 318, h: 134 }).top, 0)
  // ícone embaixo: o cartão sobe para caber
  assert.equal(appsPeekPlace({ ...root, tileTop: 230, colRight: 318, h: 134 }).top, 246 - 134)
  // aba estreita: não passa da lateral direita
  assert.equal(appsPeekPlace({ rootW: 500, rootH: 246, tileTop: 60, colRight: 400, h: 134 }).left, 500 - DOCK_MENU_W)
  // cartão maior que a aba ou aba menor que o cartão: nunca negativo
  assert.deepEqual(appsPeekPlace({ rootW: 200, rootH: 100, tileTop: 50, colRight: 100, h: 238 }), { left: 0, top: 0 })
})

test('fechar pela prévia: a linha fica "fechando…" por 2,5 s', () => {
  assert.equal(PEEK_CLOSE_GUARD_MS, 2500)
})
