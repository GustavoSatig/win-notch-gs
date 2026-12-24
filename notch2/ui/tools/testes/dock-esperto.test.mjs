// Dock mais esperto (parte 5 de 6 de "Notch e Dock"): o "…" no lugar da rolagem, esconder sozinho e ícones que crescem.
// Funções puras: lib/dock-overflow.ts, lib/dock-autohide.ts, lib/dock-magnify.ts e as mudanças em lib/bounds.ts, lib/surface.ts, lib/surface-owner.ts, lib/menus.ts
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const { dockOverflow, dockOverflowSize, dockOverflowCols, hiddenUrgent, OVERFLOW_ROW_H } = await import('../../src/lib/dock-overflow.ts')
const { autoHideStep, wakeStrip, AUTOHIDE_DELAY_MS, AUTOHIDE_WAKE_MS, AUTOHIDE_STRIP_H } = await import('../../src/lib/dock-autohide.ts')
const { magnifyScale, magnifyTransform, magnifyActive, magnifyPop, MAGNIFY_SCALE, MAGNIFY_NEIGHBOR, MAGNIFY_POP } = await import('../../src/lib/dock-magnify.ts')
const { dockBounds, mergeRects } = await import('../../src/lib/bounds.ts')
const { slotApp, digitSlotCount, dockSlots, DOCK_SLOT_W, DOCK_H, DOCK_BASE_GAP } = await import('../../src/lib/dock.ts')
const { resolveSurface } = await import('../../src/lib/surface.ts')
const { cardOwner, resolveSurfaces } = await import('../../src/lib/surface-owner.ts')
const { menuReducer, menuView } = await import('../../src/lib/menus.ts')
const { SIZES, NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')

const app = (n, o = {}) => ({ key: 'exe:' + n, name: n, icon: null, pinned: false, pinId: null, launchable: true, windows: [], ...o })
const apps = (n) => Array.from({ length: n }, (_, i) => app('a' + i))
const keys = (list) => list.map((a) => a.key)
const flashing = (a) => ({ ...a, windows: [{ id: 'w', title: 'x', minimized: false, flashing: true }] })

// ---------- "…": dockOverflow ----------

test('"…" sem apps ou com tudo cabendo: nada vai para o cartão e a lista é a mesma', () => {
  assert.deepEqual(dockOverflow([], 8, null), { bar: [], hidden: [] })
  const six = apps(6)
  const r = dockOverflow(six, 8, null)
  assert.deepEqual(keys(r.bar), keys(six))
  assert.equal(r.hidden.length, 0)
})

test('"…" no limite: com as vagas iguais ao número de apps ainda cabe tudo; com um a mais, o "…" toma uma vaga', () => {
  const eight = apps(8)
  assert.equal(dockOverflow(eight, 8, null).hidden.length, 0)
  const nine = apps(9)
  const r = dockOverflow(nine, 8, null)
  assert.equal(r.bar.length, 7, 'oito vagas = sete apps e o "…"')
  assert.equal(r.hidden.length, 2)
  assert.deepEqual(keys(r.bar), keys(nine.slice(0, 7)))
  assert.deepEqual(keys(r.hidden), keys(nine.slice(7)))
})

test('"…" com muitos apps: barra e cartão somam a lista, sem repetir, e cada um segue a ordem dela', () => {
  const list = apps(30)
  const r = dockOverflow(list, 12, null)
  assert.equal(r.bar.length, 11)
  assert.equal(r.hidden.length, 19)
  assert.deepEqual([...keys(r.bar), ...keys(r.hidden)], keys(list))
})

test('"…": o app em foco que estava escondido sobe para a barra e o último da barra desce para o cartão', () => {
  const list = apps(20)
  const r = dockOverflow(list, 8, list[15].key)
  assert.ok(keys(r.bar).includes(list[15].key), 'o foco está na barra')
  assert.equal(r.bar.length, 7)
  assert.ok(!keys(r.bar).includes(list[6].key), 'o sétimo (último da barra) foi para o cartão')
  assert.ok(keys(r.hidden).includes(list[6].key))
  assert.deepEqual(keys(r.bar), keys(list.filter((a) => keys(r.bar).includes(a.key))), 'a barra mantém a ordem da lista')
})

test('"…": o app que pisca (atenção) sobe para a barra; o foco passa na frente dos que piscam', () => {
  const list = apps(20)
  list[18] = flashing(list[18])
  list[12] = flashing(list[12])
  const r = dockOverflow(list, 8, null)
  assert.ok(keys(r.bar).includes(list[18].key) && keys(r.bar).includes(list[12].key))
  assert.equal(r.bar.length, 7)
  // sete vagas, dois piscando e o foco: o foco e os dois piscando entram; os outros quatro são os primeiros da lista
  const withFocus = dockOverflow(list, 8, list[19].key)
  assert.deepEqual(keys(withFocus.bar), keys(list.filter((_, i) => [0, 1, 2, 3, 12, 18, 19].includes(i))))
})

test('"…": mais urgentes que vagas na barra: o foco primeiro, depois os que piscam; o resto fica no cartão', () => {
  const list = apps(12).map((a, i) => (i >= 4 ? flashing(a) : a))
  const r = dockOverflow(list, 4, list[10].key) // três vagas
  assert.equal(r.bar.length, 3)
  assert.ok(keys(r.bar).includes(list[10].key), 'o foco entra')
  assert.deepEqual(keys(r.bar), keys([list[4], list[5], list[10]]), 'os dois que piscam primeiro na lista entram com ele')
  assert.ok(hiddenUrgent(r.hidden, list[10].key), 'sobrou gente piscando no cartão')
  assert.equal(hiddenUrgent(dockOverflow(apps(20), 8, null).hidden, null), false)
})

test('"…": o app em foco que já está na barra não muda nada, e foco fora da lista (outro app) também não', () => {
  const list = apps(20)
  assert.deepEqual(keys(dockOverflow(list, 8, list[2].key).bar), keys(list.slice(0, 7)))
  assert.deepEqual(keys(dockOverflow(list, 8, 'aumid:outro').bar), keys(list.slice(0, 7)))
})

test('"…": uma vaga só (janela mínima) mantém um app na barra e manda o resto ao cartão', () => {
  const r = dockOverflow(apps(5), 1, null)
  assert.equal(r.bar.length, 0, 'uma vaga é o próprio "…"')
  assert.equal(r.hidden.length, 5)
  const two = dockOverflow(apps(5), 2, 'exe:a3')
  assert.deepEqual(keys(two.bar), ['exe:a3'])
})

test('Win+1…9 contam só os apps da barra: o "…" e o cartão ficam de fora', () => {
  const list = apps(30)
  const { shown } = dockSlots(list.length, 400, 800) // 12 vagas
  const { bar } = dockOverflow(list, shown, null)
  assert.equal(bar.length, shown - 1)
  assert.equal(digitSlotCount(bar.length), 9, 'o teclado só tem 9 dígitos')
  assert.equal(slotApp(bar, bar.length, 9), list[8])
  assert.equal(slotApp(bar, bar.length, 10), undefined)
  // barra curta: a vaga acima da última não vale (era a do "…")
  const few = dockOverflow(apps(10), 4, null).bar
  assert.equal(few.length, 3)
  assert.equal(slotApp(few, few.length, 3)?.key, 'exe:a2')
  assert.equal(slotApp(few, few.length, 4), undefined, 'a vaga 4 é o "…": o Win+4 não abre app nenhum')
})

test('cartão do "…": colunas, tamanho e teto de altura', () => {
  const view = { w: 900, h: 420 }
  assert.equal(dockOverflowCols(3, view), 3)
  assert.equal(dockOverflowCols(40, view), 8)
  assert.equal(dockOverflowCols(0, view), 1)
  assert.deepEqual(dockOverflowSize(3, view), { w: 16 + 3 * DOCK_SLOT_W, h: 16 + OVERFLOW_ROW_H })
  assert.deepEqual(dockOverflowSize(19, view), { w: 16 + 8 * DOCK_SLOT_W, h: 16 + 3 * OVERFLOW_ROW_H })
  // janela baixa (tamanho P/G): o cartão não passa do que cabe em cima do dock e rola por dentro
  const low = dockOverflowSize(200, { w: 900, h: 200 })
  assert.ok(low.h <= 200 - DOCK_BASE_GAP - DOCK_H - 8 - 30 || low.h === 16 + OVERFLOW_ROW_H)
  // janela estreita: menos colunas
  assert.ok(dockOverflowCols(40, { w: 300, h: 420 }) < 8)
})

// ---------- Esconder sozinho: a máquina de estados ----------

const now = (o) => ({ enabled: true, hidden: false, pointerIn: false, held: false, ...o })

test('esconder sozinho: mouse fora e nada prendendo = esconde depois de 800 ms', () => {
  assert.deepEqual(autoHideStep(now({})), { to: 'hidden', after: 800 })
  assert.equal(AUTOHIDE_DELAY_MS, 800)
})

test('esconder sozinho: mouse dentro, cartão, aviso, atenção, arrasto ou teclado seguram o dock à mostra', () => {
  assert.deepEqual(autoHideStep(now({ pointerIn: true })), { to: null, after: 0 })
  assert.deepEqual(autoHideStep(now({ held: true })), { to: null, after: 0 })
  assert.deepEqual(autoHideStep(now({ held: true, pointerIn: true })), { to: null, after: 0 })
})

test('esconder sozinho: escondido, o mouse na faixa por 150 ms acorda; passar por ela e sair não', () => {
  assert.deepEqual(autoHideStep(now({ hidden: true, pointerIn: true })), { to: 'shown', after: 150 })
  assert.equal(AUTOHIDE_WAKE_MS, 150)
  assert.deepEqual(autoHideStep(now({ hidden: true })), { to: null, after: 0 })
})

test('esconder sozinho: escondido, um cartão, aviso ou janela piscando faz o dock subir na hora', () => {
  assert.deepEqual(autoHideStep(now({ hidden: true, held: true })), { to: 'shown', after: 0 })
  assert.deepEqual(autoHideStep(now({ hidden: true, held: true, pointerIn: true })), { to: 'shown', after: 0 })
})

test('esconder sozinho: desligado (ou dock incompleto) = sempre à mostra, e volta se estava escondido', () => {
  assert.deepEqual(autoHideStep(now({ enabled: false })), { to: null, after: 0 })
  assert.deepEqual(autoHideStep(now({ enabled: false, hidden: true })), { to: 'shown', after: 0 })
})

// Relógio simulado: aplica `autoHideStep` a cada mudança de entrada (como o gancho faz) e anda o tempo
function sim() {
  let t = 0
  let hidden = false
  let input = { enabled: true, pointerIn: false, held: false }
  let timer = null // { at, to }
  const plan = () => {
    timer = null
    const s = autoHideStep({ ...input, hidden })
    if (s.to !== null) timer = { at: t + s.after, to: s.to === 'hidden' }
  }
  const run = (until) => {
    while (timer && timer.at <= until) {
      t = timer.at
      hidden = timer.to
      plan()
    }
    t = until
  }
  plan()
  return {
    set(o) { input = { ...input, ...o }; plan() },
    wait(ms) { run(t + ms) },
    get hidden() { return hidden },
  }
}

test('esconder sozinho: o ciclo inteiro (sai, 800 ms, desce; para na faixa, 150 ms, sobe; sai de novo)', () => {
  const s = sim()
  s.wait(799)
  assert.equal(s.hidden, false)
  s.wait(1)
  assert.equal(s.hidden, true, 'desceu aos 800 ms')
  s.set({ pointerIn: true })
  s.wait(149)
  assert.equal(s.hidden, true)
  s.wait(1)
  assert.equal(s.hidden, false, 'subiu aos 150 ms')
  s.wait(5000)
  assert.equal(s.hidden, false, 'com o mouse dentro nunca desce')
  s.set({ pointerIn: false })
  s.wait(800)
  assert.equal(s.hidden, true)
})

test('esconder sozinho: voltar o mouse antes dos 800 ms cancela; um cartão que abre segura e, ao fechar, conta de novo', () => {
  const s = sim()
  s.set({ pointerIn: true })
  s.set({ pointerIn: false })
  s.wait(700)
  s.set({ pointerIn: true })
  s.wait(5000)
  assert.equal(s.hidden, false)
  s.set({ pointerIn: false, held: true })
  s.wait(5000)
  assert.equal(s.hidden, false, 'cartão aberto')
  s.set({ held: false })
  s.wait(799)
  assert.equal(s.hidden, false)
  s.wait(1)
  assert.equal(s.hidden, true)
  s.set({ held: true }) // janela piscando enquanto escondido
  s.wait(0)
  assert.equal(s.hidden, false, 'o dock sobe sozinho')
})

test('esconder sozinho: a faixa de acordar fica na borda, da largura do dock', () => {
  assert.equal(AUTOHIDE_STRIP_H, 8)
  assert.deepEqual(wakeStrip({ x: 100, w: 500 }, { h: 420 }, 'bottom'), { x: 100, y: 412, w: 500, h: 8 })
  assert.deepEqual(wakeStrip({ x: 100, w: 500 }, { h: 420 }, 'top'), { x: 100, y: 0, w: 500, h: 8 })
})

// ---------- Área clicável (lib/bounds.ts) ----------

const V = { w: 900, h: 420 }
const dockCase = (o = {}) => dockBounds({ base: { kind: 'dock', w: 500 }, card: null, dx: 0, tight: false, view: V, ...o })

test('bounds: sem esconder e sem ícones crescendo, o dock tem a área de sempre (embaixo e no topo)', () => {
  for (const edge of ['bottom', 'top']) {
    const plain = dockCase({ edge })
    assert.deepEqual(dockCase({ edge, hidden: false, pop: 0 }), plain)
    const card = { w: 320, h: 150, cx: null }
    assert.deepEqual(dockCase({ edge, card, hidden: false, pop: 0 }), dockCase({ edge, card }))
  }
  const r = dockCase().rects[0]
  assert.deepEqual(r, { x: 200 - 12, y: 420 - 6 - 40, w: 524, h: 46 })
})

test('bounds: escondido, só a faixa da borda (a largura do dock); com cartão a área é a de sempre', () => {
  const full = dockCase().rects[0]
  const hidden = dockCase({ hidden: true }).rects
  assert.equal(hidden.length, 1)
  assert.deepEqual(hidden[0], { x: full.x, y: 412, w: full.w, h: 8 })
  const top = dockCase({ hidden: true, edge: 'top' }).rects[0]
  assert.deepEqual(top, { x: full.x, y: 0, w: full.w, h: 8 })
  const card = { w: 320, h: 150, cx: null }
  assert.deepEqual(dockCase({ hidden: true, card }), dockCase({ card }), 'cartão aberto = dock à mostra')
  // Neko sentado não esconde (esconder sozinho é só do dock completo)
  assert.deepEqual(dockBounds({ base: { kind: 'neko' }, card: null, dx: 0, tight: true, view: V, hidden: true }), dockBounds({ base: { kind: 'neko' }, card: null, dx: 0, tight: true, view: V }))
})

test('bounds: a faixa acorda sem pulo — ao subir a área já é a inteira; ao descer ela só encolhe no fim', () => {
  const full = dockCase().rects
  const strip = dockCase({ hidden: true }).rects
  assert.deepEqual(mergeRects(strip, full), full, 'subindo: a união é a área toda')
  assert.deepEqual(mergeRects(full, strip), full, 'descendo: continua a área toda até assentar')
})

test('bounds: ícones que crescem dão 12 px a mais para dentro da tela, só com o mouse no dock', () => {
  const base = dockCase().rects[0]
  const up = dockCase({ pop: MAGNIFY_POP }).rects[0]
  assert.deepEqual(up, { ...base, y: base.y - 12, h: base.h + 12 })
  const top = dockCase({ edge: 'top' }).rects[0]
  const topUp = dockCase({ edge: 'top', pop: MAGNIFY_POP }).rects[0]
  assert.deepEqual(topUp, { ...top, h: top.h + 12 })
  assert.equal(MAGNIFY_POP, 12)
})

// ---------- Ícones que crescem ----------

test('ícones que crescem: 1,35× no ícone do mouse, 1,15× nos dois vizinhos, o resto em 1', () => {
  assert.equal(MAGNIFY_SCALE, 1.35)
  assert.equal(MAGNIFY_NEIGHBOR, 1.15)
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => magnifyScale(i, 2)), [1, 1.15, 1.35, 1.15, 1])
  assert.deepEqual([0, 1, 2].map((i) => magnifyScale(i, 0)), [1.35, 1.15, 1])
  assert.equal(magnifyScale(3, null), 1)
  assert.equal(magnifyScale(3, -1), 1)
})

test('ícones que crescem: só `transform`; embaixo sobe, no topo desce; fora do efeito, nada', () => {
  assert.equal(magnifyTransform(0, null), undefined)
  assert.equal(magnifyTransform(5, 2), undefined)
  assert.equal(magnifyTransform(2, 2), 'translateY(-5px) scale(1.35)')
  assert.equal(magnifyTransform(3, 2), 'translateY(-2px) scale(1.15)')
  assert.equal(magnifyTransform(2, 2, 'top'), 'translateY(5px) scale(1.35)')
})

test('ícones que crescem: desligam com movimento reduzido, no Modo Jogo, arrastando ou com a opção desligada', () => {
  const on = { on: true, level: 'fluid', game: false, dragging: false }
  assert.equal(magnifyActive(on), true)
  assert.equal(magnifyActive({ ...on, level: 'balanced' }), true)
  assert.equal(magnifyActive({ ...on, level: 'economy' }), false, 'economia = movimento reduzido (ou o Modo Jogo)')
  assert.equal(magnifyActive({ ...on, game: true }), false)
  assert.equal(magnifyActive({ ...on, dragging: true }), false)
  assert.equal(magnifyActive({ ...on, on: false }), false)
  assert.equal(magnifyPop(true, true), 12)
  assert.equal(magnifyPop(true, false), 0, 'sem o mouse no dock a área não cresce')
  assert.equal(magnifyPop(false, true), 0)
})

// ---------- O cartão do "…" no resto do notch ----------

const NONE = {
  layout: 'dock', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false,
  game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
  open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, dockOverflow: false, appPeek: false, request: 'none', done: 'none',
  meeting: false, sent: false, focusDone: false, keyOsd: false, phoneClip: false, screenshot: false, battery: false, usage: false, summary: false, printer: false, remotePower: false, screenView: false, screenCard: false, shortcutCard: false, scriptNotice: false, quiet: false, held: false,
}

test('cartão do "…": aparece no Modo Dock como os outros menus: perde para pedido do Claude, ganha do painel e da prévia', () => {
  assert.equal(resolveSurface({ ...NONE, dockOverflow: true }).card, 'dockOverflow')
  assert.equal(resolveSurface({ ...NONE, dockOverflow: true, open: true }).card, 'dockOverflow', 'igual ao menu de um app e ao do "^"')
  assert.equal(resolveSurface({ ...NONE, dockOverflow: true, request: 'permission' }).card, 'permission')
  assert.equal(resolveSurface({ ...NONE, dockOverflow: true, appPeek: true }).card, 'dockOverflow')
  assert.equal(resolveSurface({ ...NONE, dockOverflow: true }).dockVisible, true)
  assert.equal(resolveSurface({ ...NONE, dockOverflow: false }).card, null, 'sem o pedido, igual a hoje')
})

test('cartão do "…" em "Os dois": é do dock; o notch não o mostra', () => {
  assert.equal(cardOwner('dockOverflow', 'notch'), 'dock')
  assert.equal(cardOwner('dockOverflow', 'dock'), 'dock')
  const r = resolveSurfaces({ ...NONE, layout: 'both', dockOverflow: true }, 'notch', 'notch')
  assert.equal(r.dock.card, 'dockOverflow')
  assert.equal(r.notch.card, null)
  // como os outros menus do dock: ganha do painel; o menu do "^" ganha dele; o pedido do Claude é do notch e não o tira
  assert.equal(resolveSurfaces({ ...NONE, layout: 'both', dockOverflow: true, open: true }, 'dock', 'notch').dock.card, 'dockOverflow')
  assert.equal(resolveSurfaces({ ...NONE, layout: 'both', dockOverflow: true, request: 'permission' }, 'notch', 'notch').dock.card, 'dockOverflow')
  assert.equal(resolveSurfaces({ ...NONE, layout: 'both', dockOverflow: true, trayMenu: true }, 'notch', 'notch').dock.card, 'trayMenu')
})

test('cartão do "…": o mouse parado nele não abre o painel e o tamanho base existe', () => {
  assert.ok(NO_AUTO_OPEN.includes('dockOverflow'))
  assert.ok(SIZES.dockOverflow.w > 0 && SIZES.dockOverflow.h > 0)
})

test('menus: "…" é um menu como os outros (abrir fecha os demais; fechar só o dele; x é o centro do botão)', () => {
  const OVER = { kind: 'overflow', x: 210 }
  assert.deepEqual(menuReducer({ kind: 'app', key: 'k', x: 1 }, { type: 'open', menu: OVER }), OVER)
  assert.deepEqual(menuReducer(OVER, { type: 'open', menu: { kind: 'tray', x: 5 } }), { kind: 'tray', x: 5 })
  assert.equal(menuReducer(OVER, { type: 'close', kind: 'overflow' }), null)
  assert.deepEqual(menuReducer(OVER, { type: 'close', kind: 'tray' }), OVER)
  assert.deepEqual(menuView(OVER), { quick: false, appKey: null, tray: false, power: false, overflow: true, x: 210 })
  assert.equal(menuView(null).overflow, false)
})

// ---------- Tudo igual a hoje com as opções desligadas ----------

test('com as opções desligadas, o dock não muda: sem "…" quando cabe, sem faixa, sem área a mais', () => {
  const list = apps(8)
  assert.deepEqual(keys(dockOverflow(list, 8, 'exe:a7').bar), keys(list))
  assert.deepEqual(dockCase({ hidden: false, pop: 0 }), dockCase())
  assert.equal(autoHideStep({ enabled: false, hidden: false, pointerIn: false, held: false }).to, null)
  assert.equal(magnifyTransform(0, null), undefined)
})

test('dock-bar.tsx: sem rolagem pela roda, sem "…" fora do estouro e o efeito só liga com a opção', () => {
  const src = fs.readFileSync('src/components/dock-bar.tsx', 'utf8')
  assert.ok(!/scrollLeft/.test(src), 'a roda não rola mais o dock: os apps que sobram vão para o "…"')
  assert.ok(/overflowing && \(/.test(src), 'o "…" só existe com apps escondidos')
  assert.ok(/magnifyActive\(\{ on: options\.magnify/.test(src), 'os ícones que crescem dependem de dock.magnify')
})
