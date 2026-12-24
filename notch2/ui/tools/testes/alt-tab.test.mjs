// Alt+Tab do notch (lib/alt-tab.ts, surface.ts, notch-modes.ts, settings): estado das mensagens do host, faixa de cartões, tamanho e prioridade do cartão.
// Rodar (em notch2/ui): node --test tools/testes/alt-tab.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { ALT_TAB_CLOSED, ALT_TAB_VISIBLE, ALT_TAB_CARD_MAX_W, ALT_TAB_CARD_MIN_W, reduceAltTab, rangeStart, clampIndex, visibleCards, altTabLayout, altTabLabel, altTabCounter } = await import('../../src/lib/alt-tab.ts')
const { resolveSurface, SELF_CARDS } = await import('../../src/lib/surface.ts')
const { SIZES, NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')
const { DEFAULT_SETTINGS, normalizeSettings, WIN_KEY_FIELDS } = await import('../../src/lib/settings.ts')
const { SETTINGS_INDEX } = await import('../../src/lib/settings-index.ts')
const { GLOW_MARGIN, SHOULDER } = await import('../../src/lib/bounds.ts')

const win = (i, extra = {}) => ({ id: String(100 + i), title: 'Janela ' + i, app: 'App ' + i, icon: 'app:x' + i, minimized: false, screen: null, ...extra })
const list = (n) => Array.from({ length: n }, (_, i) => win(i))
const open = (n, index = 1) => reduceAltTab(ALT_TAB_CLOSED, { open: true, items: list(n), index })

test('abrir: lista e marcada; sem janelas, lixo ou formato errado fica fechada', () => {
  const s = open(5, 1)
  assert.equal(s.open, true)
  assert.equal(s.items.length, 5)
  assert.equal(s.index, 1)
  assert.equal(s.start, 0)
  assert.deepEqual(reduceAltTab(ALT_TAB_CLOSED, { open: true, items: [], index: 0 }), ALT_TAB_CLOSED)
  assert.deepEqual(reduceAltTab(ALT_TAB_CLOSED, { open: true }), ALT_TAB_CLOSED)
  assert.deepEqual(reduceAltTab(ALT_TAB_CLOSED, { open: true, items: 'x', index: 0 }), ALT_TAB_CLOSED)
  assert.deepEqual(reduceAltTab(ALT_TAB_CLOSED, { open: true, items: [null, 3, { title: 'sem id' }, { id: '' }], index: 0 }), ALT_TAB_CLOSED)
})

test('abrir: itens ruins são descartados e os campos viram os tipos certos', () => {
  const s = reduceAltTab(ALT_TAB_CLOSED, { open: true, items: [{ id: 'a', title: 5, app: null, icon: 7, minimized: 'sim', screen: 2 }, { id: 'b', title: 'B', app: 'App', icon: 'app:b', minimized: true, screen: 'Tela 2' }], index: 0 })
  assert.equal(s.items.length, 2)
  assert.deepEqual(s.items[0], { id: 'a', title: '', app: '', icon: null, minimized: false, screen: null })
  assert.deepEqual(s.items[1], { id: 'b', title: 'B', app: 'App', icon: 'app:b', minimized: true, screen: 'Tela 2' })
})

test('abrir: a marcada é limitada à lista (índice lixo, negativo, fora ou fracionado)', () => {
  assert.equal(open(4, 99).index, 3)
  assert.equal(open(4, -3).index, 0)
  assert.equal(open(4, 2.9).index, 2)
  assert.equal(reduceAltTab(ALT_TAB_CLOSED, { open: true, items: list(4), index: 'x' }).index, 0)
  assert.equal(reduceAltTab(ALT_TAB_CLOSED, { open: true, items: list(4), index: NaN }).index, 0)
  assert.equal(clampIndex(5, 0), 0)
})

test('Shift+Alt+Tab (host abre na última): a faixa já começa mostrando a última', () => {
  const s = open(12, 11)
  assert.equal(s.index, 11)
  assert.equal(s.start, 5)
  assert.equal(visibleCards(s).at(-1).index, 11)
  assert.equal(visibleCards(s).length, ALT_TAB_VISIBLE)
})

test('só index: move a marcada e a faixa anda o mínimo; fechado ignora; sem index não muda nada', () => {
  let s = open(12, 1)
  s = reduceAltTab(s, { index: 6 })
  assert.equal(s.index, 6)
  assert.equal(s.start, 0) // ainda cabe: não pula
  s = reduceAltTab(s, { index: 7 })
  assert.equal(s.start, 1) // passou do sétimo: anda um
  s = reduceAltTab(s, { index: 11 })
  assert.equal(s.start, 5)
  s = reduceAltTab(s, { index: 0 }) // deu a volta: Tab depois da última
  assert.equal(s.index, 0)
  assert.equal(s.start, 0)
  assert.equal(reduceAltTab(s, {}), s)
  assert.equal(reduceAltTab(ALT_TAB_CLOSED, { index: 3 }), ALT_TAB_CLOSED)
})

test('fechar: open false volta ao estado fechado, mesmo com lixo junto', () => {
  assert.deepEqual(reduceAltTab(open(5, 2), { open: false }), ALT_TAB_CLOSED)
  assert.deepEqual(reduceAltTab(open(5, 2), { open: false, index: 4, items: list(2) }), ALT_TAB_CLOSED)
})

test('abrir de novo (sem fechar antes) troca a lista e recomeça a faixa', () => {
  const a = reduceAltTab(open(12, 9), { open: true, items: list(3), index: 1 })
  assert.equal(a.items.length, 3)
  assert.equal(a.index, 1)
  assert.equal(a.start, 0)
})

test('rangeStart: fica onde está enquanto a marcada aparece; limites da lista', () => {
  assert.equal(rangeStart(20, 3, 0), 0)
  assert.equal(rangeStart(20, 6, 0), 0)
  assert.equal(rangeStart(20, 7, 0), 1)
  assert.equal(rangeStart(20, 19, 0), 13)
  assert.equal(rangeStart(20, 2, 10), 2)
  assert.equal(rangeStart(3, 2, 0), 0) // menos de 7 janelas: sempre 0
  assert.equal(rangeStart(20, 3, 99), 3) // início antigo fora da lista é puxado até a marcada
  assert.equal(rangeStart(20, 3, -4), 0)
})

test('visibleCards: no máximo 7, com o índice de cada um na lista inteira', () => {
  const s = reduceAltTab(open(12, 1), { index: 9 })
  const cards = visibleCards(s)
  assert.equal(cards.length, 7)
  assert.deepEqual(cards.map((c) => c.index), [3, 4, 5, 6, 7, 8, 9])
  assert.equal(cards.at(-1).item.id, '109')
  assert.equal(visibleCards(open(3, 0)).length, 3)
  assert.deepEqual(visibleCards(ALT_TAB_CLOSED), [])
})

test('contador só aparece com mais janelas do que cabem na faixa', () => {
  assert.equal(altTabCounter(open(7, 2)), '')
  assert.equal(altTabCounter(open(8, 2)), '3/8')
  assert.equal(altTabCounter(reduceAltTab(open(20, 0), { index: 19 })), '20/20')
})

test('rótulo: título, senão o app, senão "Janela"', () => {
  assert.equal(altTabLabel(win(1)), 'Janela 1')
  assert.equal(altTabLabel(win(1, { title: '' })), 'App 1')
  assert.equal(altTabLabel(win(1, { title: '', app: '' })), 'Janela')
})

test('tamanho: cartão até 120 de largura, encolhe até 72 e a faixa sempre cabe na janela (M 900, G 782 e até mais estreita)', () => {
  for (const viewW of [1000, 900, 782, 640]) {
    for (const total of [1, 2, 3, 7, 12, 20]) {
      const l = altTabLayout(total, { w: viewW })
      assert.equal(l.count, Math.min(total, ALT_TAB_VISIBLE), `count ${viewW}/${total}`)
      assert.ok(l.cardW <= ALT_TAB_CARD_MAX_W && l.cardW >= ALT_TAB_CARD_MIN_W, `cardW ${viewW}/${total}: ${l.cardW}`)
      assert.ok(l.thumbW === l.cardW - 8 && l.thumbH > 0 && l.cardH > l.thumbH, `miniatura ${viewW}/${total}`)
      assert.ok(l.h > l.cardH, `altura ${viewW}/${total}`)
      // a janela do host tem a faixa mais a curva (10) e o brilho (30) de cada lado
      if (viewW >= 782) assert.ok(l.w + 2 * (SHOULDER + GLOW_MARGIN) <= viewW, `largura ${viewW}/${total}: ${l.w}`)
    }
  }
})

test('tamanho: M com 7 cartões é 109 de largura e G é 92 (a conta do plano, 7×120, não cabe)', () => {
  assert.equal(altTabLayout(7, { w: 900 }).cardW, 109)
  assert.equal(altTabLayout(7, { w: 782 }).cardW, 92)
  assert.equal(altTabLayout(2, { w: 900 }).cardW, ALT_TAB_CARD_MAX_W)
  assert.equal(altTabLayout(2, { w: 900 }).w, 266) // 2 cartões de 120 + gap + folgas
  assert.equal(altTabLayout(1, { w: 900 }).w, 240) // piso: cabe o título e o contador
  assert.equal(altTabLayout(0, { w: 900 }).count, 1)
})

test('cartão do Alt+Tab: vence painel, menus e pedido do Claude, perde só para a energia do celular', () => {
  const base = {
    layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false, game: false, focusRunning: false, claudeActive: false,
    dockPeek: false, attention: false, open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, appPeek: false, request: 'none', done: 'none',
    meeting: false, sent: false, focusDone: false, keyOsd: false, phoneClip: false, screenshot: false, battery: false, usage: false, summary: false, printer: false,
    remotePower: false, altTab: false, screenView: false, screenCard: false, shortcutCard: false, scriptNotice: false, phoneInbox: false,
  }
  assert.equal(resolveSurface(base).card, null)
  assert.equal(resolveSurface({ ...base, altTab: true }).card, 'altTab')
  assert.equal(resolveSurface({ ...base, altTab: true, open: true }).card, 'altTab')
  assert.equal(resolveSurface({ ...base, altTab: true, menu: true, request: 'permission', keyOsd: true }).card, 'altTab')
  assert.equal(resolveSurface({ ...base, altTab: true, remotePower: true }).card, 'remotePower')
  // Modo Dock e Modo fino: o cartão aparece do mesmo jeito
  assert.equal(resolveSurface({ ...base, altTab: true, layout: 'dock' }).card, 'altTab')
  assert.equal(resolveSurface({ ...base, altTab: true, thin: true }).card, 'altTab')
  // tem botões: não é um cartão que "aparece sozinho" (os cliques valem na hora)
  assert.ok(!SELF_CARDS.includes('altTab'))
})

test('modo altTab tem tamanho e não abre o painel por cima ao passar o mouse', () => {
  assert.ok(SIZES.altTab && SIZES.altTab.w > 0 && SIZES.altTab.h > 0)
  assert.ok(NO_AUTO_OPEN.includes('altTab'))
})

test('ajuste winKey.altTab: padrão desligado, entra na lista de campos e só booleano vale', () => {
  assert.equal(DEFAULT_SETTINGS.winKey.altTab, false)
  assert.ok(WIN_KEY_FIELDS.includes('altTab'))
  assert.equal(normalizeSettings({ winKey: { altTab: true } }).winKey.altTab, true)
  assert.equal(normalizeSettings({ winKey: { altTab: 'sim' } }).winKey.altTab, false)
  assert.equal(normalizeSettings({}).winKey.altTab, false)
  assert.equal(normalizeSettings({ winKey: { enabled: true } }).winKey.altTab, false)
})

test('Ajustes: a opção está no índice de busca com as capacidades winKey e windowsView', () => {
  const entry = SETTINGS_INDEX.find((e) => e.id === 'keys.altTab')
  assert.ok(entry)
  assert.equal(entry.page, 'keys')
  assert.deepEqual([...entry.caps].sort(), ['winKey', 'windowsView'])
})
