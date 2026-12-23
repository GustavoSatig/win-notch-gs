// "Os dois" · cada coisa no seu lugar (lib/surface-owner.ts): dono de cada cartão, as duas superfícies resolvidas de uma vez,
// o que cada janela mostra em repouso, o comando do launcher e a regra de não usar o `window`/`document` da página principal
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const { resolveSurface } = await import('../../src/lib/surface.ts')
const { CARD_KINDS, cardOwner, partSurface, resolveSurfaces, itemsForSurface } = await import('../../src/lib/surface-owner.ts')
const { DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { searchCommands } = await import('../../src/lib/launcher.ts')

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false,
  game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
  open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, appPeek: false, request: 'none', done: 'none',
  meeting: false, sent: false, focusDone: false, keyOsd: false, phoneClip: false, battery: false, usage: false, summary: false, printer: false, remotePower: false, screenView: false, screenCard: false, shortcutCard: false, inCall: false,
}
const both = (o = {}, panelAt = 'notch', menuAt = 'notch') => resolveSurfaces({ ...NONE, layout: 'both', ...o }, panelAt, menuAt)

test('todo CardKind tem dono (a lista de cartões do surface.ts é a mesma da tabela)', () => {
  const src = fs.readFileSync('src/lib/surface.ts', 'utf8')
  const union = /export type CardKind = ([^\n]+)/.exec(src)[1]
  const kinds = [...union.matchAll(/'(\w+)'/g)].map((m) => m[1])
  assert.ok(kinds.length >= 24)
  assert.deepEqual([...CARD_KINDS].sort(), [...kinds].sort())
})

test('dono dos cartões: avisos em cima, do dock embaixo, menus e painel onde foram pedidos', () => {
  for (const k of ['permission', 'question', 'done', 'meeting', 'sent', 'focus', 'vpnGame', 'volume', 'phoneClip', 'battery', 'usage', 'summary', 'printer', 'remotePower', 'altTab', 'screenView', 'shortcut', 'phoneInbox']) {
    assert.equal(cardOwner(k, 'dock'), 'notch', k)
    assert.equal(cardOwner(k, 'notch'), 'notch', k)
  }
  for (const k of ['appMenu', 'trayMenu', 'appPeek']) {
    assert.equal(cardOwner(k, 'notch'), 'dock', k)
    assert.equal(cardOwner(k, 'dock'), 'dock', k)
  }
  for (const k of ['menu', 'powerMenu', 'panel']) {
    assert.equal(cardOwner(k, 'notch'), 'notch', k)
    assert.equal(cardOwner(k, 'dock'), 'dock', k)
  }
})

test('teclas do Windows: Win, Win+S, Win+B e Win+Tab no dock; avisos e controles no notch', () => {
  for (const p of ['apps', 'search', 'tray', 'windows', 'queue']) assert.equal(partSurface(p), 'dock', p)
  assert.equal(partSurface('notices'), 'notch')
  assert.equal(partSurface('device'), 'notch')
})

test('Só notch e Só dock: a mesma superfície de sempre, a outra vazia', () => {
  const inputs = [{}, { menu: true }, { open: true }, { request: 'permission' }, { appMenu: true }, { done: 'plain', open: true }]
  for (const o of inputs) {
    const n = resolveSurfaces({ ...NONE, layout: 'notch', ...o }, 'dock', 'dock')
    assert.deepEqual(n.notch, resolveSurface({ ...NONE, layout: 'notch', ...o }), JSON.stringify(o))
    assert.equal(n.dock.dockVisible, false)
    assert.equal(n.dock.card, null)
    const d = resolveSurfaces({ ...NONE, layout: 'dock', ...o }, 'notch', 'notch')
    assert.deepEqual(d.dock, resolveSurface({ ...NONE, layout: 'dock', ...o }), JSON.stringify(o))
    assert.equal(d.notch.card, null)
    assert.equal(d.notch.dockVisible, false)
  }
})

test('Os dois em repouso: faixa em cima e dock sempre à mostra', () => {
  const s = both()
  assert.deepEqual(s.notch, { rest: 'strip', card: null, dockNotice: null, dockVisible: false })
  assert.deepEqual(s.dock, { rest: 'dock', card: null, dockNotice: null, dockVisible: true })
})

test('Os dois: o pedido do Claude é do notch e não tira o menu do app do dock', () => {
  const s = both({ request: 'permission', appMenu: true })
  assert.equal(s.notch.card, 'permission')
  assert.equal(s.dock.card, 'appMenu')
  assert.equal(both({ request: 'question', trayMenu: true }).dock.card, 'trayMenu')
  assert.equal(both({ request: 'question', trayMenu: true }).notch.card, 'question')
})

test('Os dois: o que é do dock não aparece no notch (menu de app, bandeja, prévia, atenção)', () => {
  for (const o of [{ appMenu: true }, { trayMenu: true }, { appPeek: true }, { attention: true }, { dockPeek: true }]) {
    const s = both(o)
    assert.equal(s.notch.card, null, JSON.stringify(o))
    assert.equal(s.notch.rest, 'strip', JSON.stringify(o))
  }
  assert.equal(both({ appPeek: true }).dock.card, 'appPeek')
})

test('Os dois: um painel só, na janela em que foi aberto', () => {
  assert.equal(both({ open: true }, 'notch').notch.card, 'panel')
  assert.equal(both({ open: true }, 'notch').dock.card, null)
  assert.equal(both({ open: true }, 'dock').dock.card, 'panel')
  assert.equal(both({ open: true }, 'dock').notch.card, null)
})

test('Os dois: menu rápido e menu de energia vão para o lado de quem pediu', () => {
  assert.equal(both({ menu: true }, 'notch', 'notch').notch.card, 'menu')
  assert.equal(both({ menu: true }, 'notch', 'notch').dock.card, null)
  assert.equal(both({ menu: true }, 'notch', 'dock').dock.card, 'menu')
  assert.equal(both({ menu: true }, 'notch', 'dock').notch.card, null)
  assert.equal(both({ powerMenu: true }, 'notch', 'dock').dock.card, 'powerMenu')
  assert.equal(both({ powerMenu: true }, 'dock', 'notch').notch.card, 'powerMenu')
})

test('Os dois: cartões de lados diferentes convivem (painel no dock, pedido no notch)', () => {
  const s = both({ open: true, request: 'permission' }, 'dock')
  assert.equal(s.dock.card, 'panel')
  assert.equal(s.notch.card, 'permission')
})

test('Os dois: ordem no dock = menu, app, bandeja, energia, painel, prévia', () => {
  assert.equal(both({ menu: true, appMenu: true, trayMenu: true, open: true, appPeek: true }, 'dock', 'dock').dock.card, 'menu')
  assert.equal(both({ appMenu: true, trayMenu: true, open: true, appPeek: true }, 'dock', 'dock').dock.card, 'appMenu')
  assert.equal(both({ trayMenu: true, powerMenu: true, open: true, appPeek: true }, 'dock', 'dock').dock.card, 'trayMenu')
  assert.equal(both({ powerMenu: true, open: true, appPeek: true }, 'dock', 'dock').dock.card, 'powerMenu')
  assert.equal(both({ open: true, appPeek: true }, 'dock', 'dock').dock.card, 'panel')
  assert.equal(both({ appPeek: true }, 'dock', 'dock').dock.card, 'appPeek')
})

test('itens em repouso: o que não aparece numa janela não roda nela', () => {
  const all = { ...DEFAULT_SETTINGS.closed, mascot: true, time: true, seconds: true, media: true, limit: true, system: true, queue: true, fps: true, usage: true, agents: true, battery: true }
  const n = itemsForSurface(all, 'notch')
  assert.equal(n.mascot, false)
  assert.equal(n.time, true)
  assert.equal(n.seconds, true)
  assert.equal(n.system, true)
  const d = itemsForSurface(all, 'dock')
  for (const k of Object.keys(all)) assert.equal(d[k], false, 'dock sem ' + k)
  // nenhum item roda nas duas janelas ao mesmo tempo
  for (const k of Object.keys(all)) assert.ok(!(n[k] && d[k]), k)
  // não muda o objeto de entrada
  assert.equal(all.mascot, true)
})

test('launcher: "Notch e dock juntos" só aparece com a capacidade e fora do modo', () => {
  const ids = (l) => l.map((c) => c.id)
  const MODULES = { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true, work: true, printer: true }
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 't', caps: { dockWindow: true } }
  const base = { caps, modules: MODULES, game: false, layout: 'notch', powerAvailable: true, muted: false }
  assert.ok(ids(searchCommands(base, 'juntos')).includes('layout.both'))
  const off = { ...base, caps: { ...caps, caps: {} } }
  assert.ok(!ids(searchCommands(off, 'juntos')).includes('layout.both'))
  const inBoth = { ...base, layout: 'both' }
  const list = ids(searchCommands(inBoth, ''))
  assert.ok(!list.includes('layout.both'))
  assert.ok(list.includes('layout.dock') && list.includes('layout.notch'), 'de "Os dois" dá para ir a cada um')
})

test('nenhum código toca o window/document da página principal fora do que é só dela', () => {
  // o que roda em qualquer janela usa onSurfaceEvent, anyFocus, activeElementAny, queryAnyDoc e isElement (lib/surface-docs.ts)
  const ALLOWED = new Set(['lib/surface-docs.ts', 'hooks/use-notch-drag.ts', 'components/settings-neko.tsx'])
  const found = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) { if (e.name !== 'phone') walk(p); continue }
      if (!/\.(ts|tsx)$/.test(e.name)) continue
      const rel = path.relative('src', p).split(path.sep).join('/')
      if (ALLOWED.has(rel)) continue
      const text = fs.readFileSync(p, 'utf8')
      for (const re of [/window\.addEventListener/, /document\.activeElement/, /document\.hasFocus/, /document\.querySelector/, /instanceof HTMLElement/]) {
        if (re.test(text)) found.push(rel + ': ' + re)
      }
    }
  }
  walk('src')
  assert.deepEqual(found, [])
})
