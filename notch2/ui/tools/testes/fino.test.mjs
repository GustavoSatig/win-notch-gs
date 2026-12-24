// Notch › Modo fino: superfície em repouso (lib/surface.ts), área clicável (lib/bounds.ts), cor da linha (lib/style.ts), tamanhos (lib/notch-modes.ts),
// ajuste `thin` (lib/settings.ts), item do menu rápido e opção em Ajustes › Fechado
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { resolveSurface } = await import('../../src/lib/surface.ts')
const { SIZES, THIN_ISLAND, THIN_WAKE_MS, NO_AUTO_OPEN, quickMenuWidth } = await import('../../src/lib/notch-modes.ts')
const { thinBounds, islandBounds, THIN_GLOW } = await import('../../src/lib/bounds.ts')
const { thinLineColor, DEFAULT_SURFACE } = await import('../../src/lib/style.ts')
const { DEFAULT_SETTINGS, normalizeSettings } = await import('../../src/lib/settings.ts')
const { SETTING_IDS } = await import('../../src/lib/settings-pages.ts')
const { SETTINGS_INDEX, searchSettings } = await import('../../src/lib/settings-index.ts')

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: true, floating: false, dragging: false,
  game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
  open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, appPeek: false, request: 'none', done: 'none',
  meeting: false, sent: false, focusDone: false, keyOsd: false, phoneClip: false, screenshot: false, battery: false, usage: false, summary: false, printer: false, remotePower: false, screenView: false, screenCard: false, shortcutCard: false, scriptNotice: false, news: false,
}
const s = (o) => resolveSurface({ ...NONE, ...o })
const dock = { layout: 'dock', variant: { notch: 'strip', dock: 'full' } }

// ---------- Modo Notch ----------

test('Modo Notch com o fino ligado: repouso é a linha, nas duas variantes; desligado, volta ao que era', () => {
  assert.deepEqual(s({}), { rest: 'thin', card: null, dockNotice: null, dockVisible: false })
  assert.equal(s({ variant: { notch: 'neko', dock: 'full' } }).rest, 'thin', 'o fino vale mais que o Neko pendurado')
  assert.equal(s({ thin: false }).rest, 'strip')
  assert.equal(s({ thin: false, variant: { notch: 'neko', dock: 'full' } }).rest, 'neko')
})

test('o fino mostra o que pede você (pedido, pergunta, reunião, foco, volume) e some com o que é só recado', () => {
  assert.equal(s({ request: 'permission' }).card, 'permission')
  assert.equal(s({ request: 'question' }).card, 'question')
  assert.equal(s({ meeting: true }).card, 'meeting')
  assert.equal(s({ focusDone: true }).card, 'focus')
  assert.equal(s({ keyOsd: true }).card, 'volume')
  assert.equal(s({ phoneClip: true }).card, 'phoneClip')
  assert.equal(s({ remotePower: true }).card, 'remotePower')
  assert.equal(s({ shortcutCard: true }).card, 'shortcut')
  for (const quiet of [{ done: 'plain' }, { done: 'next' }, { sent: true }, { battery: true }, { usage: true }, { summary: true }, { printer: true }]) {
    assert.deepEqual(s(quiet), { rest: 'thin', card: null, dockNotice: null, dockVisible: false }, JSON.stringify(quiet))
    assert.notEqual(s({ ...quiet, thin: false }).card, null, `${JSON.stringify(quiet)} aparece sem o fino`)
  }
})

test('o fino não tira o resto: aviso quieto some mas o pedido na frente dele continua, e menu e painel abrem', () => {
  assert.equal(s({ done: 'plain', request: 'permission' }).card, 'permission')
  assert.equal(s({ done: 'plain', meeting: true }).card, 'meeting')
  assert.equal(s({ menu: true }).card, 'menu')
  assert.equal(s({ open: true }).card, 'panel')
  assert.equal(s({ trayMenu: true, open: true }).card, 'trayMenu')
  assert.equal(s({ open: true }).rest, 'thin', 'com o painel aberto a base continua sendo a linha (o painel é o cartão)')
})

test('foco rodando, Modo Jogo e tela vista mantêm a faixa (o chip delas precisa dela)', () => {
  for (const busy of [{ focusRunning: true }, { game: true }, { screenView: true }]) {
    assert.equal(s(busy).rest, 'strip', JSON.stringify(busy))
  }
  assert.equal(s({ game: true, request: 'permission' }).card, null, 'Modo Jogo: nenhum aviso do Claude aparece sozinho, com ou sem o fino')
  assert.equal(s({ game: true, done: 'plain' }).card, null)
})

test('Claude trabalhando ou ilha solta: o fino continua sendo a linha (a cor vem do humor)', () => {
  assert.equal(s({ claudeActive: true }).rest, 'thin')
  assert.equal(s({ floating: true }).rest, 'thin')
  assert.equal(s({ dragging: true }).rest, 'thin')
})

// ---------- Modo Dock ----------

test('Modo Dock com o fino: Neko sentado em repouso e sem trecho de aviso ao lado', () => {
  assert.deepEqual(s({ ...dock }), { rest: 'neko', card: null, dockNotice: null, dockVisible: false })
  assert.equal(s({ ...dock, thin: false }).dockVisible, true, 'sem o fino, o dock cheio fica à mostra')
  for (const quiet of [{ done: 'plain' }, { sent: true }, { battery: true }, { usage: true }, { summary: true }, { printer: true }]) {
    const r = s({ ...dock, ...quiet })
    assert.equal(r.dockNotice, null, JSON.stringify(quiet))
    assert.equal(r.dockVisible, false, JSON.stringify(quiet))
    assert.equal(r.rest, 'neko', JSON.stringify(quiet))
  }
})

test('Modo Dock com o fino: o dock aparece quando há o que mostrar (pedido, prévia, foco, jogo, atenção)', () => {
  assert.deepEqual(s({ ...dock, request: 'permission' }), { rest: 'dock', card: 'permission', dockNotice: null, dockVisible: true })
  for (const need of [{ dockPeek: true }, { focusRunning: true }, { game: true }, { attention: true }, { screenView: true }, { open: true }]) {
    assert.equal(s({ ...dock, ...need }).dockVisible, true, JSON.stringify(need))
  }
})

// ---------- Tamanhos, área clicável e cor ----------

test('tamanhos: linha 120 x 6; ilha solta 56 x 8; a linha não passa do notch fechado', () => {
  assert.deepEqual(SIZES.thin, { w: 120, h: 6, r: 3 })
  assert.deepEqual(THIN_ISLAND, { w: 56, h: 8, r: 4 })
  assert.ok(SIZES.thin.w < SIZES.closed.w && SIZES.thin.h < SIZES.closed.h)
  assert.ok(THIN_ISLAND.h >= SIZES.thin.h, 'a ilha solta é um pouco mais alta, para dar para pegar')
  assert.equal(THIN_WAKE_MS, 320)
})

test('o fino abre sozinho só com os mesmos avisos que já não abriam: NO_AUTO_OPEN continua o mesmo, sem o modo fino', () => {
  assert.ok(!NO_AUTO_OPEN.includes('thin'))
  assert.ok(!NO_AUTO_OPEN.includes('closed'))
})

const V = { w: 900, h: 420 }

test('thinBounds: só a linha e o brilho de 6 px; encostada no topo, flutuando e na metade de baixo da tela', () => {
  assert.equal(THIN_GLOW, 6)
  // encostada: x centrado, y 0, brilho dos lados e de baixo
  assert.deepEqual(thinBounds(120, 6, 0, false, false, 30, V), { x: 450 - 66, y: 0, w: 132, h: 12 })
  // ilha solta de cima: com a folga da borda
  assert.deepEqual(thinBounds(56, 8, 0, true, false, 6, V), { x: 450 - 34, y: 6, w: 68, h: 14 })
  // ilha de baixo: a margem do brilho fica em cima da linha
  assert.deepEqual(thinBounds(56, 8, 0, true, true, 6, V), { x: 450 - 34, y: 420 - 6 - 8 - 6, w: 68, h: 14 })
  // arrastada para a lateral: presa dentro da janela
  const side = thinBounds(56, 8, 800, true, false, 6, V)
  assert.ok(side.x + side.w <= V.w + 10, 'presa na lateral (como o notch cheio)')
  // dentro do retângulo cheio do notch fechado, bem menor
  const full = islandBounds(148, 34, 0, false, false, 30, false, V)
  const thin = thinBounds(120, 6, 0, false, false, 30, V)
  assert.ok(thin.w < full.w && thin.h < full.h)
})

test('thinLineColor: cor da borda do Estilo; sem borda ou no humor, a do humor', () => {
  const surface = (border) => ({ ...DEFAULT_SURFACE, border })
  assert.equal(thinLineColor(DEFAULT_SURFACE), 'var(--mood)')
  assert.equal(thinLineColor(surface({ on: false, color: '#ff0000', width: 1 })), 'var(--mood)', 'tema sem borda (Minimal): a linha não some')
  assert.equal(thinLineColor(surface({ on: true, color: 'neutral', width: 1 })), 'rgb(255 255 255 / 0.7)')
  assert.equal(thinLineColor(surface({ on: true, color: '#12ab34', width: 2 })), '#12ab34')
})

// ---------- Ajuste e menu ----------

test('ajuste thin: padrão desligado; só o booleano true liga', () => {
  assert.equal(DEFAULT_SETTINGS.thin, false)
  assert.equal(normalizeSettings({}).thin, false)
  assert.equal(normalizeSettings({ thin: true }).thin, true)
  for (const v of [1, 'true', 'sim', {}, [], 0, false, null]) assert.equal(normalizeSettings({ thin: v }).thin, false, JSON.stringify(v))
})

test('menu rápido: os itens "Modo fino" e "Silêncio" somam só a largura de um ícone cada', () => {
  globalThis.window = { innerWidth: 1200 }
  try {
    const base = { multipleScreens: false, moved: false, canLayout: false }
    assert.equal(quickMenuWidth(base), 286 + 76)
    assert.equal(quickMenuWidth(base), SIZES.menu.w + 76)
    assert.equal(quickMenuWidth({ ...base, moved: true }), 432 + 76)
    assert.equal(quickMenuWidth({ ...base, canLayout: true }), 286 + 120 + 76)
    assert.equal(quickMenuWidth({ ...base, multipleScreens: true }), 286 + 120 + 76)
    assert.equal(quickMenuWidth({ multipleScreens: true, moved: true, canLayout: true }), 286 + 120 + 76 + 38 + 38)
  } finally {
    delete globalThis.window
  }
})

test('Ajustes › Aparência › Modo: a opção "Modo fino" está no índice da busca e nos ids', () => {
  assert.ok(SETTING_IDS.includes('closed.thin'))
  const entry = SETTINGS_INDEX.find((e) => e.id === 'closed.thin')
  assert.equal(entry?.page, 'mode')
  assert.equal(entry?.label, 'Modo fino')
  assert.ok(searchSettings('fino', []).entries.some((e) => e.id === 'closed.thin'))
  assert.ok(searchSettings('linha', []).entries.some((e) => e.id === 'closed.thin'))
})

// ---------- celular: o aviso (push) de "terminou" ----------

const { readFileSync } = await import('node:fs')
const { fileURLToPath } = await import('node:url')
const phoneLogic = await import('../../src/phone/phone-logic.ts')

/** O sw.js de verdade, num escopo dado, com showNotification, clients e o IndexedDB vazio de mentira */
function loadSw(scope) {
  const source = readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
  const shown = []
  const handlers = {}
  const self = { opened: null, addEventListener: (type, fn) => (handlers[type] = fn), skipWaiting() {}, clients: { claim() {}, matchAll: async () => [], openWindow: async (url) => (self.opened = url) }, registration: { scope, showNotification: async (title, options) => shown.push({ title, ...options }) } }
  new Function('self', source)(self)
  const run = async (name, event) => {
    let waited
    handlers[name]({ waitUntil: (p) => (waited = p), ...event })
    await waited
  }
  return { self, shown, run }
}

test('push { t: "done", p }: "Claude terminou" só com o projeto, sem botões, tag própria por note', async () => {
  const root = loadSw('https://avell.tail1234.ts.net/')
  await root.run('push', { data: { json: () => ({ t: 'done', p: 'meu-proj', resumo: 'SEGREDO-RESUMO', id: 'perm-1', n: 7 }) } })
  const shown = root.shown.at(-1)
  assert.equal(shown.title, 'Claude terminou')
  assert.equal(shown.body, 'meu-proj')
  assert.equal(shown.tag, 'done')
  assert.deepEqual(shown.data, { kind: 'done' })
  assert.ok(!shown.actions, 'sem Permitir/Negar: não é pedido')
  assert.ok(!JSON.stringify(shown).includes('SEGREDO') && !JSON.stringify(shown).includes('perm-1'), 'nada além do projeto vai para o aviso')
  // o aviso do pedido do Claude e o de "terminou" não se trocam
  await root.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: 'proj' }) } })
  assert.equal(root.shown.at(-1).tag, 'claude')
  // projeto ausente, não-texto, com controle e comprido
  await root.run('push', { data: { json: () => ({ t: 'done' }) } })
  assert.equal(root.shown.at(-1).title, 'Claude terminou')
  assert.ok(root.shown.at(-1).body.length > 0)
  await root.run('push', { data: { json: () => ({ t: 'done', p: 42 }) } })
  assert.equal(typeof root.shown.at(-1).body, 'string')
  await root.run('push', { data: { json: () => ({ t: 'done', p: `a\nb\t${'x'.repeat(80)}` }) } })
  assert.ok(!/[\n\t]/.test(root.shown.at(-1).body))
  assert.ok(root.shown.at(-1).body.length <= 40)
  // outro note do painel: tag por note
  const other = loadSw('https://avell.tail1234.ts.net/n/abcd1234/')
  await other.run('push', { data: { json: () => ({ t: 'done', p: 'proj' }) } })
  assert.equal(other.shown.at(-1).tag, 'done-abcd1234')
})

test('toque no aviso de "terminou": abre só o painel (sem #pedido nem #area) e, com o app aberto, foca e manda { t: "done" }', async () => {
  const root = loadSw('https://avell.tail1234.ts.net/')
  await root.run('notificationclick', { notification: { close() {}, data: { kind: 'done' } } })
  assert.equal(root.self.opened, 'https://avell.tail1234.ts.net/')
  const other = loadSw('https://avell.tail1234.ts.net/n/abcd1234/')
  await other.run('notificationclick', { notification: { close() {}, data: { kind: 'done' } } })
  assert.equal(other.self.opened, 'https://avell.tail1234.ts.net/#nota=abcd1234')
  assert.deepEqual(phoneLogic.parseNoteHash(new URL(other.self.opened).hash), { note: 'abcd1234', request: null })
  const messages = []
  other.self.clients.matchAll = async () => [{ url: 'https://avell.tail1234.ts.net/', focus: async () => messages.push('focus'), postMessage: (m) => messages.push(m) }]
  await other.run('notificationclick', { notification: { close() {}, data: { kind: 'done', id: 'perm-1' } }, action: 'allow' })
  assert.deepEqual(messages, [{ t: 'done', note: 'abcd1234' }, 'focus'], 'o aviso de "terminou" não responde pedido nenhum, nem com id solto no dado')
})
