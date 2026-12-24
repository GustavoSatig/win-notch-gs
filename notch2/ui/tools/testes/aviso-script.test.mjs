// Entradas › Aviso vindo de script (parte 2 de 3): conferência da mensagem do host, texto limpo, origem reservada, o que já foi visto, cartão ou sino,
// o teto de 10 avisos de script no sino, a vez do cartão, "Os dois" e o espelho do celular. Sem React: o desenho está na cena aviso-script.mjs
// Rodar (em notch2/ui): node --test tools/testes/aviso-script.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const disk = new Map()
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) }

const lib = await import('../../src/lib/script-notice.ts')
const { entryDelivery } = await import('../../src/lib/entry-delivery.ts')
const notices = await import('../../src/lib/notices.ts')
const quiet = await import('../../src/lib/quiet-store.ts')
const { heldLine } = await import('../../src/lib/quiet.ts')
const { resolveSurface } = await import('../../src/lib/surface.ts')
const { resolveSurfaces, cardOwner } = await import('../../src/lib/surface-owner.ts')
const stack = await import('../../src/lib/card-stack.ts')
const { SIZES, NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')
const { MIRROR_KIND } = await import('../../src/lib/remote.ts')

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const NOW = new Date(2026, 11, 24, 15, 0, 0).getTime()
const item = (over = {}) => ({ id: 'abc123', at: NOW, title: 'Build terminou', text: '42 s', kind: 'ok', origin: 'npm', ...over })

test('mensagem boa: o aviso inteiro, com a origem', () => {
  assert.deepEqual(lib.newScriptNotices([item()], 0), [item()])
})

test('mensagem torta: item inválido é ignorado e os bons seguem', () => {
  for (const bad of [null, 5, 'x', [], {}, item({ id: 'A B' }), item({ id: 5 }), item({ at: '1' }), item({ at: NaN }), item({ at: 0 }), item({ title: '' }), item({ title: ' \u200b ' }), item({ title: 'a'.repeat(61) }), item({ title: {} }), item({ text: 'a'.repeat(161) }), item({ text: null }), item({ kind: 'aviso' })]) {
    assert.deepEqual(lib.newScriptNotices([bad, item({ id: 'bom' })], 0).map((n) => n.id), ['bom'], JSON.stringify(bad))
  }
  for (const bad of [undefined, null, {}, 'x']) assert.deepEqual(lib.newScriptNotices(bad, 0), [])
})

test('texto puro: quebra vira espaço; controle, texto invertido, invisível e metade de emoji saem; endereço continua só texto', () => {
  assert.equal(lib.plainText('a\r\n\tb\u2028c   d'), 'a b c d')
  assert.equal(lib.plainText('a\u0007b\u202ec\u200bd\u2066e\u{E0041}f'), 'abcdef')
  assert.equal(lib.plainText('a\ud83d b \u{1F600}'), 'a b \u{1F600}')
  assert.equal(lib.plainText('<b>https://x.com</b>'), '<b>https://x.com</b>')
  const card = read('../../src/components/script-notice-card.tsx')
  assert.doesNotMatch(card, /<a\b|href|dangerouslySetInnerHTML/)
  assert.equal(card.match(/<button/g).length, 1, 'só o ×')
})

test('origem: a comum aparece; a que imitaria o Claude, o notch ou o sistema vira só "Script"', () => {
  assert.equal(lib.scriptLabel(lib.shownOrigin('npm')), 'Script · npm')
  for (const o of ['claude', 'claude-code', 'meu-claude', 'c-l-a-u-d-e', 'anthropic', 'notch', 'win-notch-gs', 'windows', 'microsoft', 'celular', 'sistema', '?', '-', '', 'NPM', 'a b', 'a'.repeat(25), null, {}]) {
    assert.equal(lib.scriptLabel(lib.shownOrigin(o)), 'Script', String(o))
  }
})

test('já visto: só o que é mais novo que o último conta, do mais velho para o mais novo', () => {
  const list = [item({ id: 'c', at: NOW + 3 }), item({ id: 'a', at: NOW + 1 }), item({ id: 'b', at: NOW + 2 })]
  assert.deepEqual(lib.newScriptNotices(list, 0).map((n) => n.id), ['a', 'b', 'c'])
  assert.deepEqual(lib.newScriptNotices(list, NOW + 2).map((n) => n.id), ['c'])
  assert.deepEqual(lib.newScriptNotices(list, NOW + 3), [], 'a mesma lista de novo (interface recarregada) não ressuscita nada')
  assert.equal(lib.newScriptNotices(Array.from({ length: 14 }, (_, i) => item({ id: 'n' + i, at: NOW + i })), 0).length, 10)
})

test('último visto guardado: lixo ou hora no futuro (relógio voltou) = começa do zero', () => {
  assert.equal(lib.parseLastAt(String(NOW - 5), NOW), NOW - 5)
  assert.equal(lib.parseLastAt(String(NOW + 1000), NOW), NOW + 1000)
  for (const raw of [null, '', 'x', '-1', '0', 'Infinity', String(NOW + 3600_000)]) assert.equal(lib.parseLastAt(raw, NOW), 0, String(raw))
})

test('cartão ou sino: jogo, chamada, Modo fino e silêncio mandam só para o sino', () => {
  const none = { game: false, inCall: false, thin: false, quiet: false }
  assert.equal(entryDelivery(none), 'card')
  for (const key of Object.keys(none)) assert.equal(entryDelivery({ ...none, [key]: true }), 'bell', key)
  assert.match(read('../../src/components/notch.tsx'), /const entryState = \{ game, inCall, thin: settings\.thin, quiet: quiet\.hush \}/)
})

test('som: ok = pronto, erro = atenção, info = nenhum', () => {
  assert.deepEqual(['ok', 'erro', 'info'].map(lib.scriptSound), ['done', 'attention', null])
})

test('sino: o título é do notch, o texto do script fica na segunda linha, sem ação e com prioridade normal', () => {
  assert.deepEqual(lib.scriptBellNotice(item()), { id: 'script:abc123', source: 'script', priority: 'normal', title: 'Script · npm', text: 'Build terminou · 42 s', actions: [], at: NOW })
  assert.equal(lib.scriptBellNotice(item({ text: '', origin: null })).text, 'Build terminou')
})

test('sino: no máximo 10 de script, e uma enxurrada não apaga os outros avisos', () => {
  notices.clearNotices()
  notices.pushNotice({ id: 'r1', source: 'meeting', priority: 'normal', title: 'Reunião', text: '', actions: [], at: NOW })
  for (let i = 0; i < 40; i += 1) notices.pushNotice(lib.scriptBellNotice(item({ id: 'n' + i, at: NOW + i })))
  const list = notices.getNotices().notices
  assert.equal(list.filter((n) => n.source === 'script').length, 10)
  assert.equal(list[0].id, 'script:n39')
  assert.ok(list.some((n) => n.id === 'r1'))
  notices.clearNotices()
})

test('silêncio: o aviso fica retido no sino e o cartão ao sair não repete o texto do script', () => {
  quiet.startManual()
  notices.pushNotice(lib.scriptBellNotice(item({ title: 'Claude terminou' })))
  quiet.stopManual()
  const [kept] = notices.getNotices().notices
  assert.equal(kept.held, true)
  assert.equal(heldLine([kept]), '1 aviso no silêncio · Script · npm')
  notices.clearNotices()
})

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false, game: false, focusRunning: false, claudeActive: false,
  dockPeek: false, attention: false, open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, dockOverflow: false, appPeek: false,
  request: 'none', done: 'none', meeting: false, reminder: false, sent: false, focusDone: false, vpnGame: false, keyOsd: false, phoneClip: false, screenshot: false, battery: false,
  usage: false, summary: false, printer: false, remotePower: false, altTab: false, screenView: false, screenCard: false, shortcutCard: false, phoneInbox: false,
  held: false, quiet: false, scriptNotice: true,
}
const card = (over = {}) => resolveSurface({ ...NONE, ...over }).card

test('a vez do cartão: depois do atalho do celular, antes da prévia e dos avisos de nível; some no jogo, no fino e em silêncio', () => {
  assert.equal(card(), 'scriptNotice')
  assert.equal(card({ layout: 'dock', appPeek: true }), 'scriptNotice')
  assert.equal(card({ battery: true, usage: true, summary: true, printer: true, screenCard: true }), 'scriptNotice')
  for (const [over, top] of [[{ shortcutCard: true }, 'shortcut'], [{ request: 'permission' }, 'permission'], [{ request: 'question' }, 'question'], [{ meeting: true }, 'meeting'], [{ reminder: true }, 'reminder'], [{ done: 'plain' }, 'done'], [{ open: true }, 'panel'], [{ held: true }, 'held']]) assert.equal(card(over), top)
  for (const over of [{ game: true }, { thin: true }, { quiet: true }]) assert.equal(card(over), null, JSON.stringify(over))
})

test('tabelas: tamanho, sem abrir o painel com o mouse, pilha, dono em "Os dois" e fora do espelho do celular', () => {
  assert.deepEqual(SIZES.scriptNotice, { w: 520, h: 54, r: 22 })
  assert.ok(NO_AUTO_OPEN.includes('scriptNotice'))
  assert.deepEqual(stack.pendingCards({ ...NONE, meeting: true }), ['meeting', 'scriptNotice'])
  assert.equal(stack.moreTitle(['scriptNotice']), 'Também esperando: Aviso de script')
  assert.equal(cardOwner('scriptNotice', 'dock'), 'notch')
  const both = resolveSurfaces({ ...NONE, layout: 'both' }, 'notch', 'notch')
  assert.deepEqual([both.notch.card, both.dock.card], ['scriptNotice', null])
  assert.equal(MIRROR_KIND.scriptNotice, 'skip')
  assert.doesNotMatch(read('../../../host/phone-mirror.ps1'), /scriptNotice/)
})
