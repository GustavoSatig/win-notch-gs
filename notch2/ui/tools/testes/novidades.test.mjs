// Mão rápida › O que mudou (parte 5 de 5): o novidades.json, quando o cartão aparece, a vez dele na pilha, o sino e as notas da release.
// Sem React: o desenho está na cena o-que-mudou.mjs
// Rodar (em notch2/ui): node --test tools/testes/novidades.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const lib = await import('../../src/lib/whats-new.ts')
const { resolveSurface } = await import('../../src/lib/surface.ts')
const { cardOwner, resolveSurfaces } = await import('../../src/lib/surface-owner.ts')
const { pendingCards } = await import('../../src/lib/card-stack.ts')
const { SIZES, NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')
const { searchSettings } = await import('../../src/lib/settings-index.ts')
const { newsMarkdown, releaseBody } = await import('../../../../scripts/notas-release.mjs')

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const FILE = JSON.parse(read('../../src/data/novidades.json'))
const NEWS = lib.parseNews(FILE)
const VERSION = JSON.parse(read('../../package.json')).version
const MODEL = read('../../../../docs/release-notas-modelo.md')
const WORKFLOW = read('../../../../.github/workflows/release-ui.yml')

const item = (text, only = null) => ({ group: 'Geral', text, where: null, only })
const SAMPLE = [
  { version: '0.10.0', date: null, items: [item('a'), item('b', 'windows'), item('c', 'linux')] },
  { version: '0.9.0', date: '2026-12-24', items: [item('d'), item('e', 'windows')] },
  { version: '0.8.0', date: '2026-12-21', items: [item('f')] },
]
const decide = (o) => lib.newsDecision(SAMPLE, { seen: null, current: '0.10.0', platform: 'windows', keys: ['notch.notices'], ...o })

test('o arquivo: a versão do pacote tem itens e nada fica de fora ao ler', () => {
  assert.ok(NEWS.find((v) => v.version === VERSION)?.items.length > 0, `escreva as novidades da ${VERSION}`)
  assert.equal(NEWS.length, FILE.versoes.length)
  for (const v of FILE.versoes) assert.equal(NEWS.find((n) => n.version === v.versao).items.length, v.itens.length, v.versao)
})

test('o arquivo: campos conhecidos, tetos de tamanho, sem repetir e sem código de fase nem Markdown', () => {
  assert.equal(new Set(FILE.versoes.map((v) => v.versao)).size, FILE.versoes.length)
  for (const v of FILE.versoes) {
    assert.ok(v.data === null || /^\d{4}-\d{2}-\d{2}$/.test(v.data), v.versao)
    assert.ok(v.itens.length <= lib.NEWS_MAX_ITEMS, `${v.versao}: ${v.itens.length} itens`)
    assert.equal(new Set(v.itens.map((i) => i.texto)).size, v.itens.length)
    for (const i of v.itens) {
      assert.ok(Object.keys(i).every((k) => ['grupo', 'texto', 'onde', 'so'].includes(k)), i.texto)
      assert.ok(i.grupo && i.texto.length <= lib.NEWS_MAX_TEXT, `${i.texto.length}: ${i.texto}`)
      assert.ok(i.so === undefined || i.so === 'windows' || i.so === 'linux', i.texto)
      assert.doesNotMatch(i.texto, /[<*_`]|#\d|\b(MR|AT|PF)\d/)
    }
  }
})

test('leitura: arquivo torto vira lista vazia; versão e item tortos ficam de fora; da mais nova para a mais velha', () => {
  for (const bad of [null, [], 'x', {}, { formato: 2, versoes: [] }, { formato: 1, versoes: {} }]) assert.deepEqual(lib.parseNews(bad), [])
  const parsed = lib.parseNews({ formato: 1, versoes: [null, { versao: 'x', itens: [] }, { versao: '0.9.0', data: 'ontem', itens: [{ texto: '' }, 5, { texto: 'ok', so: 'mac' }] }, { versao: '0.10.0', itens: [] }] })
  assert.deepEqual(parsed.map((v) => v.version), ['0.10.0', '0.9.0'])
  assert.deepEqual(parsed[1], { version: '0.9.0', date: null, items: [{ group: 'Geral', text: 'ok', where: null, only: null }] })
})

test('versões: 0.10.0 é maior que 0.9.0; com v ou sem; texto solto não é versão', () => {
  assert.ok(lib.compareVersions('0.10.0', '0.9.0') > 0)
  assert.ok(lib.compareVersions('0.9.0', '0.9.1') < 0)
  assert.ok(lib.compareVersions('1.0.0', '0.99.99') > 0)
  assert.equal(lib.compareVersions('v0.9.0', '0.9.0'), 0)
  for (const bad of ['', 'preview', '0.9', '0.9.0-beta']) assert.equal(lib.isVersion(bad), false, bad)
})

test('a lista: a versão futura não aparece, e cada sistema vê só o dele', () => {
  assert.deepEqual(lib.newsUpTo(SAMPLE, '0.9.0', 'windows').map((v) => v.version), ['0.9.0', '0.8.0'])
  assert.deepEqual(lib.newsUpTo(SAMPLE, '0.10.0', 'windows')[0].items.map((i) => i.text), ['a', 'b'])
  assert.deepEqual(lib.newsUpTo(SAMPLE, '0.10.0', 'linux')[0].items.map((i) => i.text), ['a', 'c'])
  assert.deepEqual(lib.newsUpTo(SAMPLE, 'preview', 'windows'), [])
})

test('atualização sem nada guardado sobre novidades: conta só a versão instalada', () => {
  assert.deepEqual(decide({}), { action: 'show', offer: { version: '0.10.0', count: 2 } })
  assert.deepEqual(decide({ keys: ['notch-chat'] }), { action: 'show', offer: { version: '0.10.0', count: 2 } })
  assert.deepEqual(decide({ seen: 'lixo' }), { action: 'show', offer: { version: '0.10.0', count: 2 } })
})

test('pulou versões: conta tudo o que é mais novo que a última vista', () => {
  assert.deepEqual(decide({ seen: '0.8.0' }).offer, { version: '0.10.0', count: 4 })
  assert.deepEqual(decide({ seen: '0.9.0' }).offer, { version: '0.10.0', count: 2 })
})

test('instalação nova: calada, só marca como vista', () => {
  assert.deepEqual(decide({ keys: [] }), { action: 'mark' })
  assert.deepEqual(decide({ keys: ['outra-coisa', 'notchzinho'] }), { action: 'mark' })
})

test('uma vez por versão; voltar para uma antiga não mostra nada; versão sem itens só marca; host sem versão não faz nada', () => {
  assert.equal(decide({ seen: '0.10.0' }), null)
  assert.equal(decide({ seen: '0.10.0', current: '0.9.0' }), null)
  assert.deepEqual(decide({ seen: '0.10.0', current: '0.10.1' }), { action: 'mark' })
  for (const current of ['', 'preview']) assert.equal(decide({ current }), null)
})

test('momento livre: jogo, chamada, Modo fino, silêncio, arrasto, painel e outro cartão adiam', () => {
  const free = { game: false, inCall: false, thin: false, quiet: false, dragging: false, open: false, busy: false }
  assert.equal(lib.newsFree(free), true)
  for (const key of Object.keys(free)) assert.equal(lib.newsFree({ ...free, [key]: true }), false, key)
})

test('textos: título, contagem, data sem fuso e grupos na ordem em que aparecem', () => {
  assert.equal(`${lib.newsTitle('0.10.0')} · ${lib.newsCount(5)}`, 'Notch atualizado para a 0.10.0 · 5 novidades')
  assert.equal(lib.newsCount(1), '1 novidade')
  assert.equal(lib.newsDate('2026-12-24'), '24/12/2026')
  const g = (group, text) => ({ ...item(text), group })
  assert.deepEqual(lib.newsGroups([g('A', '1'), g('B', '2'), g('A', '3')]).map((x) => [x.group, x.items.map((i) => i.text)]), [['A', ['1', '3']], ['B', ['2']]])
})

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false, game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
  open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, dockOverflow: false, appPeek: false, request: 'none', done: 'none', meeting: false, reminder: false, sent: false, focusDone: false,
  vpnGame: false, keyOsd: false, phoneClip: false, screenshot: false, battery: false, usage: false, summary: false, printer: false, remotePower: false, altTab: false, screenView: false, screenCard: false,
  shortcutCard: false, scriptNotice: false, news: false, phoneInbox: false, held: false, quiet: false,
}

test('o cartão é o de menor prioridade, no notch e no dock; some em jogo, silêncio e Modo fino', () => {
  for (const layout of ['notch', 'dock']) {
    const on = { ...NONE, layout, news: true }
    assert.equal(resolveSurface(on).card, 'news', layout)
    for (const flag of [{ request: 'permission' }, { meeting: true }, { shortcutCard: true }, { scriptNotice: true }, { screenCard: true }, { held: true }, { open: true }, { keyOsd: true }]) {
      assert.notEqual(resolveSurface({ ...on, ...flag }).card, 'news', layout + JSON.stringify(flag))
    }
    for (const flag of [{ game: true }, { quiet: true }, { thin: true }]) assert.equal(resolveSurface({ ...on, ...flag }).card, null, layout + JSON.stringify(flag))
  }
  for (const flag of ['battery', 'usage', 'summary', 'printer']) assert.equal(resolveSurface({ ...NONE, news: true, [flag]: true }).card, flag)
  assert.deepEqual(pendingCards({ ...NONE, news: true, meeting: true, battery: true }), ['meeting', 'battery', 'news'])
})

test('"Os dois": só no notch. Tamanho do cartão, e o mouse em cima não abre o painel', () => {
  const s = resolveSurfaces({ ...NONE, layout: 'both', news: true }, 'notch', 'notch')
  assert.deepEqual([s.notch.card, s.dock.card, cardOwner('news', 'dock')], ['news', null, 'notch'])
  assert.deepEqual([SIZES.news.w, SIZES.news.h], [520, 54])
  assert.ok(NO_AUTO_OPEN.includes('news'))
})

test('a busca dos Ajustes acha "O que mudou" em Sobre', () => {
  for (const query of ['o que mudou', 'novidades']) assert.ok(searchSettings(query).entries.some((e) => e.id === 'about.news' && e.page === 'about'), query)
})

test('notas da release: grupos em negrito, onde fica e o sistema entre parênteses', () => {
  const md = newsMarkdown([{ grupo: 'A', texto: 'Um', onde: 'Ajustes › Geral', so: 'windows' }, { grupo: 'B', texto: 'Dois' }, { grupo: 'A', texto: 'Três', so: 'linux' }])
  assert.equal(md, '**A**\n- Um (Ajustes › Geral; só no Windows)\n- Três (só no Linux)\n\n**B**\n- Dois')
})

test('notas da release: toda versão do arquivo gera o corpo, com as linhas de instalar que o workflow procura', () => {
  const wanted = [...WORKFLOW.matchAll(/grep -q '([^']+)'/g)].map((m) => m[1])
  assert.equal(wanted.length, 2)
  for (const v of FILE.versoes) {
    const body = releaseBody(MODEL, FILE, 'v' + v.versao)
    assert.ok(body.startsWith(`## Notch 2.0 v${v.versao}\n`), body.slice(0, 60))
    for (const line of wanted) assert.ok(body.includes(line), line)
    for (const i of v.itens) assert.ok(body.includes('- ' + i.texto), i.texto)
    assert.doesNotMatch(body, /X\.Y\.Z|<!--|notas-release/)
  }
  assert.equal(releaseBody(MODEL.replace(/\n/g, '\r\n'), FILE, VERSION), releaseBody(MODEL, FILE, VERSION), 'modelo em CRLF (Avell)')
})

test('notas da release: versão sem itens, sem versão ou modelo sem a marca = erro', () => {
  assert.throws(() => releaseBody(MODEL, FILE, 'v9.9.9'), /não tem novidades/)
  assert.throws(() => releaseBody(MODEL, { versoes: [{ versao: '1.0.0', itens: [] }] }, '1.0.0'), /não tem novidades/)
  for (const bad of [undefined, '', 'v1']) assert.throws(() => releaseBody(MODEL, FILE, bad), /diga a versão/)
  assert.throws(() => releaseBody(MODEL.replace('<!-- novidades -->', ''), FILE, VERSION), /está sem/)
})

test('workflow: a tag sem novidades falha, e só quando o arquivo existe', () => {
  const step = WORKFLOW.slice(WORKFLOW.indexOf('A versão tem novidades escritas'), WORKFLOW.indexOf('  ui-dist:'))
  assert.match(step, /if \[ ! -f "\$f" \]; then .*exit 0; fi\n\s+node scripts\/notas-release\.mjs "\$TAG"/)
})
