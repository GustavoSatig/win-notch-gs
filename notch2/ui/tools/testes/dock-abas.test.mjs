// Abas do navegador (Opera GX) na prévia do dock: lib/dock-tabs.ts (validação do que o host manda e agrupamento por janela), o tamanho do cartão com a coluna
// (lib/dock.ts), o ajuste dock.browserTabs, a capacidade browserTabs, as tabelas do celular (lib/remote.ts) e a ligação no notch.tsx
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { parseDockTabs, tabsForApp, dockTabsGroupLabel, DOCK_TABS_MAX, DOCK_TABS_WINDOWS_MAX, DOCK_TAB_UNTITLED } = await import('../../src/lib/dock-tabs.ts')
const { dockPeekSize, peekTabsFit, peekListFit, PEEK_TABS_W, PEEK_TAB_ROW_H, PEEK_TILE_W, DOCK_MENU_W } = await import('../../src/lib/dock.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')
const { MIRROR_KIND, RELAY_KIND, REMOTE_CAPS } = await import('../../src/lib/remote.ts')

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Janela do host: P 1058 x 494, M 900 x 420, G 782 x 365 (px de CSS)
const VIEWS = { P: { w: 1058, h: 494 }, M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
const maxH = (v) => v.h - 84 // folga de baixo, dock, vão e brilho
const maxW = (v) => v.w - 60

const app = (n, over = {}) => ({
  key: 'exe:c:\\opera\\opera.exe', name: 'Opera', icon: null, pinned: false, pinId: null, launchable: true,
  windows: Array.from({ length: n }, (_, i) => ({ id: 'w' + i, title: 'Janela ' + i, minimized: false, flashing: false })),
  ...over,
})
const tab = (id, title = 'Aba ' + id, active = false) => ({ id, title, active })
const win = (id, tabs, more = 0) => ({ id, tabs, more })

// ---------- parseDockTabs ----------

test('parseDockTabs: o caminho feliz mantém só os campos do contrato', () => {
  const out = parseDockTabs([{ id: 'w0', more: 2, extra: 'x', tabs: [{ id: 'b1-1', title: 'Um', active: true, url: 'https://x', favicon: 'y' }, { id: 'b1-2', title: 'Dois', active: false }] }])
  assert.deepEqual(out, [{ id: 'w0', more: 2, tabs: [{ id: 'b1-1', title: 'Um', active: true }, { id: 'b1-2', title: 'Dois', active: false }] }])
})

test('parseDockTabs: lixo vira lista vazia, sem quebrar', () => {
  for (const junk of [undefined, null, 5, 'abc', {}, [], [null], [5], ['x'], [{}], [{ id: 'w0' }], [{ id: 'w0', tabs: 'x' }], [{ id: 1, tabs: [tab('a')] }], [{ id: '', tabs: [tab('a')] }], [{ id: 'w0', tabs: [] }], [{ id: 'w0', tabs: [null, 5, {}] }]]) {
    assert.deepEqual(parseDockTabs(junk), [], JSON.stringify(junk))
  }
})

test('parseDockTabs: aba com id ruim ou título que não é texto é descartada; as boas ficam', () => {
  const out = parseDockTabs([{ id: 'w0', tabs: [{ id: 5, title: 'a' }, { id: '', title: 'b' }, { id: 'x'.repeat(65), title: 'c' }, { id: 'ok1', title: 7 }, { id: 'ok2', title: null }, { id: 'bom', title: 'Boa', active: true }] }])
  assert.deepEqual(out, [{ id: 'w0', more: 0, tabs: [{ id: 'bom', title: 'Boa', active: true }] }])
})

test('parseDockTabs: id repetido (de janela ou de aba) é descartado; id de 64 caracteres vale e de 65 não', () => {
  const out = parseDockTabs([
    { id: 'w0', tabs: [tab('a'), tab('a', 'repetida'), tab('b')] },
    { id: 'w0', tabs: [tab('c')] },
    { id: 'w1', tabs: [tab('b', 'de outra janela'), tab('d')] },
    { id: 'x'.repeat(64), tabs: [tab('e')] },
    { id: 'x'.repeat(65), tabs: [tab('f')] },
  ])
  assert.deepEqual(out.map((w) => w.id), ['w0', 'w1', 'x'.repeat(64)])
  assert.deepEqual(out.map((w) => w.tabs.map((t) => t.id)), [['a', 'b'], ['d'], ['e']])
})

test('parseDockTabs: título sem caracteres de controle, até 200 caracteres; vazio ou só espaços vira "Sem título"', () => {
  const out = parseDockTabs([{ id: 'w0', tabs: [tab('a', 'um\tdois\ntrês\u0000'), tab('b', 'x'.repeat(500)), tab('c', ''), tab('d', '   '), tab('e', '\u0007\u0008')] }])
  const titles = out[0].tabs.map((t) => t.title)
  assert.equal(titles[0], 'um dois três')
  assert.equal(titles[1].length, 200)
  assert.deepEqual(titles.slice(2), [DOCK_TAB_UNTITLED, DOCK_TAB_UNTITLED, DOCK_TAB_UNTITLED])
  assert.equal(DOCK_TAB_UNTITLED, 'Sem título')
})

test('parseDockTabs: active só vale com true; more só vale inteiro positivo (limitado a 9999)', () => {
  const out = parseDockTabs([{ id: 'w0', more: -3, tabs: [{ id: 'a', title: 'a', active: 'true' }, { id: 'b', title: 'b', active: 1 }, { id: 'c', title: 'c', active: true }] }, { id: 'w1', more: 1.5, tabs: [tab('d')] }, { id: 'w2', more: '4', tabs: [tab('e')] }, { id: 'w3', more: 99999, tabs: [tab('g')] }])
  assert.deepEqual(out[0].tabs.map((t) => t.active), [false, false, true])
  assert.deepEqual(out.map((w) => w.more), [0, 0, 0, 9999])
  assert.equal(parseDockTabs([{ id: 'w0', more: 4, tabs: [tab('f')] }])[0].more, 4)
})

test('parseDockTabs: no máximo 4 janelas e 60 abas no total (o resto é descartado)', () => {
  assert.equal(DOCK_TABS_WINDOWS_MAX, 4)
  assert.equal(DOCK_TABS_MAX, 60)
  const many = Array.from({ length: 6 }, (_, w) => ({ id: 'w' + w, tabs: [tab(`${w}-a`)] }))
  assert.equal(parseDockTabs(many).length, 4)
  const big = parseDockTabs([{ id: 'w0', tabs: Array.from({ length: 70 }, (_, i) => tab('t' + i)) }])
  assert.equal(big[0].tabs.length, 60)
  const split = parseDockTabs([{ id: 'w0', tabs: Array.from({ length: 40 }, (_, i) => tab('a' + i)) }, { id: 'w1', tabs: Array.from({ length: 40 }, (_, i) => tab('b' + i)) }, { id: 'w2', tabs: [tab('c')] }])
  assert.deepEqual(split.map((w) => w.tabs.length), [40, 20])
})

test('parseDockTabs: janela sem nenhuma aba válida não vira grupo', () => {
  const out = parseDockTabs([{ id: 'w0', tabs: [{ id: 1, title: 'x' }] }, { id: 'w1', tabs: [tab('a')] }])
  assert.deepEqual(out.map((w) => w.id), ['w1'])
})

// ---------- tabsForApp e rótulo ----------

test('tabsForApp: na ordem de app.windows e sem janelas que já fecharam', () => {
  const list = [win('w2', [tab('c')]), win('w0', [tab('a')]), win('w9', [tab('z')])]
  assert.deepEqual(tabsForApp(app(3), list).map((w) => w.id), ['w0', 'w2'], 'w9 não é do app; a ordem é a das janelas do app')
  assert.deepEqual(tabsForApp(app(1), list).map((w) => w.id), ['w0'])
  assert.deepEqual(tabsForApp(app(0), list), [])
  assert.deepEqual(tabsForApp(app(2), []), [])
})

test('rótulo do grupo: "Janela N · X abas", singular com 1 e o "more" entra na conta', () => {
  assert.equal(dockTabsGroupLabel(0, win('w0', [tab('a'), tab('b'), tab('c')])), 'Janela 1 · 3 abas')
  assert.equal(dockTabsGroupLabel(1, win('w1', [tab('a')])), 'Janela 2 · 1 aba')
  assert.equal(dockTabsGroupLabel(1, win('w1', [tab('a')], 4)), 'Janela 2 · 5 abas')
})

// ---------- tamanho do cartão ----------

test('peekTabsFit: em M cabem 1 a 3 blocos; em G, 1 e 2; a lista cabe nos dois e em P cabem os 4 blocos', () => {
  for (const [name, view, fits] of [['M', VIEWS.M, [1, 2, 3]], ['G', VIEWS.G, [1, 2]]]) {
    for (let n = 1; n <= 4; n++) assert.equal(peekTabsFit(app(n), true, view), fits.includes(n), `${name} ${n} blocos`)
    for (let n = 1; n <= 10; n++) assert.equal(peekTabsFit(app(n), false, view), true, `${name} lista com ${n} janelas`)
  }
  for (let n = 1; n <= 4; n++) assert.equal(peekTabsFit(app(n), true, VIEWS.P), true, `P ${n} blocos`)
  // mais de 4 janelas com miniatura vira lista: cabe
  assert.equal(peekTabsFit(app(5), true, VIEWS.G), true)
})

test('dockPeekSize sem abas é igual ao de hoje, para 1 a 10 janelas em P, M e G', () => {
  for (const [name, view] of Object.entries(VIEWS)) {
    for (const thumbs of [true, false]) {
      for (let n = 1; n <= 10; n++) {
        const a = app(n)
        const tiles = thumbs && n <= 4
        const expected = tiles
          ? { w: Math.min(16 + n * PEEK_TILE_W + (n - 1) * 8, maxW(view)), h: 149 }
          : { w: DOCK_MENU_W, h: peekListFit(n, maxH(view)).h }
        assert.deepEqual(dockPeekSize(a, thumbs, view), expected, `${name} ${n} thumbs=${thumbs}`)
        assert.deepEqual(dockPeekSize(a, thumbs, view, false), expected, `${name} ${n} thumbs=${thumbs} withTabs=false`)
      }
    }
  }
})

test('dockPeekSize com abas: alarga 240 px (8 de vão + 232 da coluna), pelo menos 149 de altura, nunca passa de view.w - 60 nem do teto de altura', () => {
  assert.equal(PEEK_TABS_W, 232)
  assert.equal(PEEK_TAB_ROW_H, 24)
  for (const [name, view] of Object.entries(VIEWS)) {
    for (const thumbs of [true, false]) {
      for (let n = 1; n <= 10; n++) {
        const a = app(n)
        const base = dockPeekSize(a, thumbs, view)
        const withTabs = dockPeekSize(a, thumbs, view, true)
        if (peekTabsFit(a, thumbs, view)) {
          assert.equal(withTabs.w, base.w + 240, `${name} ${n} thumbs=${thumbs}`)
          assert.equal(withTabs.h, Math.max(base.h, 149), `${name} ${n} thumbs=${thumbs}`)
        } else {
          assert.deepEqual(withTabs, base, `${name} ${n} thumbs=${thumbs}: sem espaço fica como hoje`)
        }
        assert.ok(withTabs.w <= maxW(view), `${name} ${n}: ${withTabs.w} > ${maxW(view)}`)
        assert.ok(withTabs.h <= maxH(view), `${name} ${n}: ${withTabs.h} > ${maxH(view)}`)
      }
    }
  }
  // exemplos conferidos à mão
  assert.deepEqual(dockPeekSize(app(3), true, VIEWS.M, true), { w: 16 + 3 * 168 + 16 + 240, h: 149 })
  assert.deepEqual(dockPeekSize(app(4), true, VIEWS.M, true), dockPeekSize(app(4), true, VIEWS.M), 'M com 4 blocos: sem espaço')
  assert.deepEqual(dockPeekSize(app(2), false, VIEWS.G, true), { w: 320 + 240, h: 149 })
})

// ---------- ajuste e capacidade ----------

test('ajuste dock.browserTabs: padrão ligado, lixo vira o padrão, desligado vale desligado', () => {
  assert.equal(DEFAULT_SETTINGS.dock.browserTabs, true)
  assert.equal(normalizeSettings({}).dock.browserTabs, true)
  assert.equal(normalizeSettings({ dock: {} }).dock.browserTabs, true)
  for (const junk of ['nao', 0, 1, null, 'false', [], {}]) assert.equal(normalizeSettings({ dock: { browserTabs: junk } }).dock.browserTabs, true, JSON.stringify(junk))
  assert.equal(normalizeSettings({ dock: { browserTabs: false } }).dock.browserTabs, false)
  assert.equal(normalizeSettings({ dock: { browserTabs: true } }).dock.browserTabs, true)
  // a chave nova vem no fim do dock (a ordem das outras não mudou)
  assert.equal(Object.keys(DEFAULT_SETTINGS.dock).at(-1), 'browserTabs')
})

test('capacidade browserTabs: ausente vale falso (host antigo e Linux), dita vale', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'browserTabs'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { dockJump: true } }, 'browserTabs'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { browserTabs: false } }, 'browserTabs'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { browserTabs: true } }, 'browserTabs'), true)
  const linux = read('../../../linux/capabilities.js')
  assert.ok(!linux.includes('browserTabs'), 'o Linux não muda: sem a chave, a interface esconde tudo')
})

// ---------- celular: a lista e os pedidos nunca passam ----------

test('celular: dockTabsList não espelha (skip), dockTabs e dockTabOpen não são repassados (drop) e a capacidade vai desligada', () => {
  assert.equal(MIRROR_KIND.dockTabsList, 'skip')
  assert.equal(RELAY_KIND.dockTabs, 'drop')
  assert.equal(RELAY_KIND.dockTabOpen, 'drop')
  assert.equal(REMOTE_CAPS.browserTabs, 'off')
})

// ---------- ligação no notch.tsx, no hook e na coluna ----------

test('notch.tsx: as abas só pedem com dock, ajuste, capacidade, fora do Modo Jogo e fora da chamada; o clique ativa antes de fechar a prévia', () => {
  const notch = read('../../src/components/notch.tsx')
  const on = notch.match(/const tabsOn = ([^\r\n]+)/)
  assert.ok(on, 'tabsOn existe')
  for (const part of ['(docked || both)', 'settings.dock.browserTabs', "can(capabilities, 'browserTabs')", '!game', '!quiet.discreet']) assert.ok(on[1].includes(part), part)
  assert.match(notch, /useDockTabs\(tabsOn && peekApp \? peekApp\.key : null\)/)
  assert.match(notch, /tabsForApp\(peekApp, dockTabs\.windows\)/)
  assert.match(notch, /dockPeekSize\(peekApp, thumbsOn, view\(cardWin\), peekTabsShown\)/)
  const handler = notch.slice(notch.indexOf('onTab={(id) =>'))
  const open = handler.indexOf('dockTabs.open(id)')
  const leave = handler.indexOf('leaveForApp()')
  assert.ok(open > 0 && leave > open, 'dockTabs.open vem ANTES do leaveForApp (este fecha a prévia e o host esquece a lista)')
  assert.ok(leave - open < 300, 'as duas chamadas estão no mesmo handler')
})

test('notch.tsx: nenhum evento de janela da interface mexeu (tudo passa por onSurfaceEvent) e o dock-bar.tsx não foi tocado', () => {
  const notch = read('../../src/components/notch.tsx')
  assert.ok(!/useDockTabs[^\r\n]*(addEventListener|window\.on)/.test(notch))
  const bar = read('../../src/components/dock-bar.tsx')
  assert.ok(!bar.includes('browserTabs') && !bar.includes('dockTabs'))
})

test('hook useDockTabs: manda dockTabs com seq, fecha com key vazia, só aceita a chave e o seq atuais e esquece no hello', () => {
  const hook = read('../../src/hooks/use-dock-tabs.ts')
  assert.match(hook, /send\(\{ type: 'dockTabs', key: mine\.key, seq: mine\.seq \}\)/)
  assert.match(hook, /send\(\{ type: 'dockTabs', key: '', seq: mine\.seq \}\)/)
  assert.match(hook, /now\.key === message\.key && now\.seq === message\.seq/)
  assert.match(hook, /message\.type === 'hello'/)
  assert.match(hook, /send\(\{ type: 'dockTabOpen', key, id \}\)/)
  assert.ok(!/setInterval|setTimeout/.test(hook), 'uma leitura por abertura: sem relógio')
})

test('coluna das abas: data-peek-tabs, rola a própria coluna por scrollTop (sem scrollIntoView) e cancela o botão do meio', () => {
  const col = read('../../src/components/dock-peek-tabs.tsx')
  assert.ok(col.includes('data-peek-tabs'))
  assert.ok(col.includes('scrollTop') && !col.includes('scrollIntoView'))
  assert.ok(col.includes('notch-scroll') && col.includes('overflow-y-auto') && col.includes('min-h-0'))
  assert.ok(col.includes('aria-current'))
  assert.ok(col.includes('e mais') && col.includes('onAuxClick') && col.includes('onMouseDown'))
})

test('dock-peek.tsx: sem abas o desenho é o de sempre (props opcionais) e as caixas das miniaturas continuam dentro do ref', () => {
  const peek = read('../../src/components/dock-peek.tsx')
  assert.match(peek, /tabs\?: DockTabsWindow\[\]/)
  assert.match(peek, /onTab\?: \(id: string\) => void/)
  assert.match(peek, /ref=\{root\} className="flex h-full flex-col gap-1 p-2"/, 'a raiz de hoje continua igual')
  assert.match(peek, /ref=\{root\} className="flex h-full gap-2 p-2"/, 'com abas a raiz vira linha e guarda o mesmo ref')
})

test('Ajustes: a linha entra com a capacidade browserTabs, depois das miniaturas, e a busca acha "abas"', async () => {
  const dock = read('../../src/components/settings-dock.tsx')
  assert.match(dock, /useCan\('browserTabs'\)/)
  assert.ok(dock.indexOf('dock.thumbnails') < dock.indexOf('dock.browserTabs') && dock.indexOf('dock.browserTabs') < dock.indexOf('dock.notifications'))
  const { searchSettings, SETTINGS_INDEX } = await import('../../src/lib/settings-index.ts')
  const entry = SETTINGS_INDEX.find((e) => e.id === 'dock.browserTabs')
  assert.deepEqual([entry.page, entry.label, entry.caps], ['dock', 'Abas do navegador', ['dock', 'browserTabs']])
  assert.equal(searchSettings('opera').entries[0]?.id, 'dock.browserTabs')
  assert.equal(searchSettings('abas', [], (c) => c !== 'browserTabs').entries.some((e) => e.id === 'dock.browserTabs'), false)
})

test('perfis: o ajuste é global (fora das chaves do perfil)', async () => {
  const { PROFILE_DOCK_KEYS } = await import('../../src/lib/profiles.ts')
  assert.ok(!PROFILE_DOCK_KEYS.includes('browserTabs'))
})
