// Notificações do Windows nos Avisos (sino › Windows): a mensagem notifFeed, o agrupamento por app, o filtro, os pedidos de ocultar e a PRIVACIDADE
// (título e texto só na memória da tela: nada de localStorage, sessionStorage, disco, console nem rede nos arquivos da lista).
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const { parseNotifFeed, groupByApp, feedCount, feedAppName, feedKeyName, groupIds, pausedText, itemTitle, hideIds, whenLabel, NOTIF_ITEMS_MAX, NOTIF_HIDE_BATCH_MAX } = await import('../../src/lib/notif-feed.ts')
const { DEFAULT_CAPABILITIES, can } = await import('../../src/lib/capabilities.ts')

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src')
const read = (file) => fs.readFileSync(path.join(SRC, file), 'utf8')

const APP = (id, over = {}) => ({ id, name: id, key: null, startId: null, icon: null, count: 1, ...over })
const ITEM = (id, app, at, over = {}) => ({ id, app, title: 'T' + id, body: 'B' + id, at, ...over })
const MSG = (over = {}) => ({
  type: 'notifFeed',
  available: true,
  items: [ITEM('5', 'a.app', 1000), ITEM('4', 'b.app', 900), ITEM('3', 'a.app', 800)],
  apps: [APP('a.app', { name: 'A', key: 'aumid:a', count: 2 }), APP('b.app', { count: 1 })],
  truncated: false,
  hidden: 0,
  ...over,
})

test('parseNotifFeed: mensagem boa vira a lista, com os campos limpos', () => {
  const feed = parseNotifFeed(MSG({ hidden: 2, truncated: true }))
  assert.equal(feed.available, true)
  assert.equal(feed.reason, null)
  assert.deepEqual(feed.items.map((i) => i.id), ['5', '4', '3'])
  assert.deepEqual(feed.apps.map((a) => [a.id, a.name, a.key, a.count]), [['a.app', 'A', 'aumid:a', 2], ['b.app', 'b.app', null, 1]])
  assert.equal(feed.truncated, true)
  assert.equal(feed.hidden, 2)
})

test('parseNotifFeed: sem leitura a lista vem vazia, mesmo que a mensagem traga itens, e o motivo vale', () => {
  for (const reason of ['off', 'game', 'fullscreen', 'error']) {
    const feed = parseNotifFeed(MSG({ available: false, reason, truncated: true }))
    assert.equal(feed.available, false)
    assert.equal(feed.reason, reason)
    assert.deepEqual([feed.items.length, feed.apps.length, feed.truncated], [0, 0, false])
  }
  assert.equal(parseNotifFeed(MSG({ available: false, reason: 'outro' })).reason, 'off', 'motivo desconhecido vale off')
  assert.equal(parseNotifFeed(MSG({ available: false })).reason, 'off', 'sem motivo vale off')
  assert.equal(parseNotifFeed(MSG({ available: 'sim' })).available, false, 'só true liga')
})

test('parseNotifFeed: mensagem mal formada é ignorada (null)', () => {
  for (const bad of [undefined, null, 3, 'x', [], {}, { items: [] }, { apps: [] }, MSG({ items: 'x' }), MSG({ apps: {} }), MSG({ items: null })]) assert.equal(parseNotifFeed(bad), null, JSON.stringify(bad))
})

test('parseNotifFeed: item inválido sai, o resto entra', () => {
  const bad = [
    null, 5, 'x', [], {},
    ITEM('abc', 'a.app', 1), ITEM('1;2', 'a.app', 1), ITEM('', 'a.app', 1), ITEM('12345678901234567890', 'a.app', 1), // id que não é só dígitos (ou passa de 19)
    ITEM('7', '', 1), ITEM('8', 'x'.repeat(300), 1), { id: '9', title: 'sem app' },
  ]
  const feed = parseNotifFeed(MSG({ items: [...bad, ITEM('6', 'a.app', 1)] }))
  assert.deepEqual(feed.items.map((i) => i.id), ['6'])
})

test('parseNotifFeed: hora inválida vira null e texto que não é texto vira vazio', () => {
  const feed = parseNotifFeed(MSG({ items: [ITEM('1', 'a.app', 0), ITEM('2', 'a.app', -5), ITEM('3', 'a.app', Number.NaN), ITEM('4', 'a.app', '10'), ITEM('5', 'a.app', 77, { title: 5, body: null })] }))
  assert.deepEqual(feed.items.map((i) => i.at), [null, null, null, null, 77])
  assert.deepEqual([feed.items[4].title, feed.items[4].body], ['', ''])
})

test('parseNotifFeed: título e texto grandes são cortados (200 e 600)', () => {
  const feed = parseNotifFeed(MSG({ items: [ITEM('1', 'a.app', 1, { title: 'x'.repeat(500), body: 'y'.repeat(900) })] }))
  assert.deepEqual([feed.items[0].title.length, feed.items[0].body.length], [200, 600])
})

test('parseNotifFeed: app inválido sai; contagem tem de ser inteiro >= 0', () => {
  const apps = [APP('ok'), APP('neg', { count: -1 }), APP('frac', { count: 1.5 }), APP('txt', { count: '2' }), { id: 'sem-count' }, null, APP('', {})]
  assert.deepEqual(parseNotifFeed(MSG({ apps })).apps.map((a) => a.id), ['ok'])
})

test('parseNotifFeed: no máximo 100 itens e 100 apps', () => {
  const items = Array.from({ length: 150 }, (_, i) => ITEM(String(1000 - i), 'a.app', 1000 - i))
  const apps = Array.from({ length: 150 }, (_, i) => APP('app' + i))
  const feed = parseNotifFeed(MSG({ items, apps }))
  assert.deepEqual([feed.items.length, feed.apps.length, NOTIF_ITEMS_MAX], [100, 100, 100])
})

test('parseNotifFeed: hidden só vale inteiro positivo; truncated só com leitura', () => {
  for (const bad of [-1, 0, 1.5, '3', null, undefined, Number.NaN]) assert.equal(parseNotifFeed(MSG({ hidden: bad })).hidden, 0, String(bad))
  assert.equal(parseNotifFeed(MSG({ hidden: 4 })).hidden, 4)
  assert.equal(parseNotifFeed(MSG({ truncated: 'sim' })).truncated, false)
})

test('groupByApp: grupos pelo item mais novo, itens do mais novo ao mais velho', () => {
  const feed = parseNotifFeed(MSG({ items: [ITEM('1', 'b.app', 500), ITEM('2', 'a.app', 900), ITEM('3', 'b.app', 700), ITEM('4', 'a.app', 100)] }))
  const groups = groupByApp(feed)
  assert.deepEqual(groups.map((g) => g.app.id), ['a.app', 'b.app'])
  assert.deepEqual(groups.map((g) => g.items.map((i) => i.id)), [['2', '4'], ['3', '1']])
})

test('groupByApp: sem hora vai para o fim; empate de hora desempata pelo id (como número)', () => {
  const feed = parseNotifFeed(MSG({ items: [ITEM('9', 'a.app', null), ITEM('10', 'a.app', 50), ITEM('8', 'a.app', 50), ITEM('100', 'a.app', 50)] }))
  assert.deepEqual(groupByApp(feed)[0].items.map((i) => i.id), ['100', '10', '8', '9'])
})

test('groupByApp: filtro pela chave do dock; item de app que não está na lista de apps fica de fora', () => {
  const feed = parseNotifFeed(MSG({ items: [...MSG().items, ITEM('2', 'sem-app', 5000)] }))
  assert.deepEqual(groupByApp(feed, 'aumid:a').map((g) => g.app.id), ['a.app'])
  assert.deepEqual(groupByApp(feed, 'aumid:nada'), [])
  assert.deepEqual(groupByApp(feed).map((g) => g.app.id), ['a.app', 'b.app'], 'sem filtro, o item sem app na lista não vira grupo')
  assert.deepEqual(groupByApp(feed, null).map((g) => g.items.length), [2, 1])
})

test('feedCount, feedAppName, feedKeyName, itemTitle', () => {
  const feed = parseNotifFeed(MSG())
  assert.deepEqual([feedCount(feed), feedCount(feed, 'aumid:a'), feedCount(feed, 'aumid:nada'), feedCount(null)], [3, 2, 0, 0])
  assert.deepEqual([feedAppName(APP('id.x', { name: '' })), feedAppName(APP('id.x', { name: 'Nome' }))], ['id.x', 'Nome'])
  assert.deepEqual([feedKeyName(feed, 'aumid:a'), feedKeyName(feed, 'aumid:nada'), feedKeyName(feed, null), feedKeyName(null, 'aumid:a')], ['A', null, null, null])
  assert.deepEqual([itemTitle(ITEM('1', 'a', 1, { title: '' })), itemTitle(ITEM('1', 'a', 1, { title: 'Oi' }))], ['Notificação sem texto', 'Oi'])
})

test('groupIds: no máximo 100 ids por pedido (o limite do host)', () => {
  const items = Array.from({ length: 130 }, (_, i) => ITEM(String(i + 1), 'a.app', 5000 - i))
  const group = groupByApp(parseNotifFeed({ ...MSG(), items: items.slice(0, 100), apps: [APP('a.app', { count: 130 })] }))[0]
  assert.equal(groupIds(group).length, 100)
  assert.equal(groupIds({ ...group, items }).length, NOTIF_HIDE_BATCH_MAX)
})

test('hideIds: só dígitos, sem repetir, até 100; nada a pedir vira null', () => {
  assert.deepEqual(hideIds(['1', '2', '2', '3']), ['1', '2', '3'])
  assert.deepEqual(hideIds(['1', 'abc', '2;3', '', ' 4', '-5', '1.5', '12345678901234567890']), ['1'])
  assert.equal(hideIds([]), null)
  assert.equal(hideIds(['x', '']), null)
  assert.equal(hideIds(Array.from({ length: 300 }, (_, i) => String(i + 1))).length, 100)
})

test('pausedText: texto por motivo, null quando há leitura ou a lista não chegou', () => {
  const paused = (reason) => pausedText(parseNotifFeed(MSG({ available: false, reason })))
  assert.match(paused('game'), /Modo Jogo/)
  assert.match(paused('fullscreen'), /tela cheia/)
  assert.match(paused('error'), /Não consegui ler/)
  assert.match(paused('off'), /Ajustes/)
  assert.equal(pausedText(parseNotifFeed(MSG())), null)
  assert.equal(pausedText(null), null)
})

test('whenLabel: agora, minutos, horas, hoje, ontem e data', () => {
  const now = new Date(2026, 11, 11, 15, 0, 0)
  const ago = (ms) => whenLabel(now.getTime() - ms, now)
  assert.equal(ago(20_000), 'agora')
  assert.equal(ago(5 * 60_000), 'há 5 min')
  assert.equal(ago(59 * 60_000), 'há 59 min')
  assert.equal(ago(2 * 3_600_000), 'há 2 h')
  assert.match(whenLabel(new Date(2026, 11, 11, 7, 5).getTime(), now), /^07:05$/)
  assert.match(whenLabel(new Date(2026, 11, 10, 14, 30).getTime(), now), /^ontem 14:30$/)
  assert.match(whenLabel(new Date(2026, 11, 2, 9, 41).getTime(), now), /^02\/12 09:41$/)
})

test('capacidade notifList: ausente vale sim (host antigo); false (Linux) tira a seção', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'notifList'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { notifList: false } }, 'notifList'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { notifList: true } }, 'notifList'), true)
})

test('contrato: as quatro mensagens da lista existem em contracts/messages.ts', () => {
  const messages = read('contracts/messages.ts')
  for (const type of ['notifFeed', 'notifFeedWatch', 'notifHide', 'notifOpen']) assert.match(messages, new RegExp(`type: '${type}'`), type)
})

// ---------- Privacidade: o que os arquivos da lista nunca podem fazer ----------
const FEED_FILES = ['lib/notif-feed.ts', 'hooks/use-notif-feed.ts', 'components/notif-feed-view.tsx']
const code = (file) => read(file).split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n')

test('privacidade: os arquivos da lista não usam armazenamento, console, rede nem HTML cru', () => {
  const banned = /localStorage|sessionStorage|indexedDB|caches\.|document\.cookie|console\.|fetch\(|XMLHttpRequest|WebSocket|sendBeacon|navigator\.clipboard|dangerouslySetInnerHTML|innerHTML|eval\(|new Function|import\(/
  for (const file of FEED_FILES) {
    const hit = code(file).split('\n').filter((line) => banned.test(line))
    assert.deepEqual(hit, [], file)
  }
})

test('privacidade: a lista do Windows nunca entra no lib/notices (que guarda os avisos do notch no localStorage)', () => {
  for (const file of FEED_FILES) assert.doesNotMatch(code(file), /from '(\.\.?\/)+(lib\/)?notices'|addNotice|notices\.ts/, file)
  const view = code('components/notices-view.tsx')
  const lines = view.split('\n')
  const near = lines.map((line, i) => ({ line, i })).filter(({ line }) => /addNotice|setNotices|localStorage|storage/.test(line))
  assert.deepEqual(near.filter(({ line }) => /feed|windows|notif/i.test(line)).map(({ line }) => line.trim()), [], 'nada do Windows perto de gravar avisos')
})

test('privacidade: só o bridge fala com o host, e só com as mensagens da lista', () => {
  const hook = code('hooks/use-notif-feed.ts')
  assert.deepEqual([...hook.matchAll(/send\(\{ type: '(\w+)'/g)].map((m) => m[1]).sort(), ['notifFeedWatch', 'notifHide', 'notifHide', 'notifHide', 'notifOpen'])
  assert.doesNotMatch(hook, /JSON\.stringify|postMessage|chrome\.webview/, 'o hook não serializa nem fala direto com o WebView')
})

test('privacidade: a tela mostra texto como texto (React escapa) e o título longo só aparece na dica', () => {
  const view = code('components/notif-feed-view.tsx')
  assert.match(view, /\{itemTitle\(item\)\}/)
  assert.match(view, /\{item\.body\}/)
  assert.match(view, /title=\{item\.body\}/)
})

test('o ajuste dock.notifications diz que cobre o selo e a lista', () => {
  const settings = read('lib/settings-index.ts') + read('components/settings-dock.tsx')
  assert.match(settings, /label="Notificações do Windows"/)
  assert.match(settings, /detail="Selo e lista dos Avisos, só na tela"/)
})
