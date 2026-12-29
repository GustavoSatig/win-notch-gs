// Celular › Tocar no aviso abre o lugar certo (parte 2): o sw.js de verdade guarda `r`/`s` no aviso e os usa na URL e na mensagem do toque; endereços novos e antigos
// (`#pedido=`, `#sessao=`); o destino do toque (pedido aberto, "já saiu", ponte antiga, sessão); GET /api/notice no cliente; e a tabela de títulos da ponte igual à do app.
// Tudo com navegador, service worker e ponte de mentira: nenhuma rede.
// Rodar (em notch2/ui): node --test tools/testes/celular-toque.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const logic = await import('../../src/phone/phone-logic.ts')
const api = await import('../../src/phone/phone-api.ts')
const require = createRequire(import.meta.url)
const noticeText = require('../../../phone/notice-text.js')

const SW_SOURCE = readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
const HOST = '127.0.0.1:47630'
const TOKEN = 'T'.repeat(30)
const NOTE_ID = 'abcd1234'
const S = '0123456789abcdef'

function fakeIndexedDb(notes) {
  return {
    open() {
      const req = {}
      setTimeout(() => {
        req.result = { objectStoreNames: { contains: () => true }, transaction: () => ({ objectStore: () => ({ getAll: () => { const all = {}; setTimeout(() => { all.result = notes; all.onsuccess?.() }); return all } }) }), close() {} }
        req.onsuccess?.()
      })
      return req
    },
  }
}

function loadSw({ scope = `http://${HOST}/`, notes = [{ id: NOTE_ID, host: HOST, label: 'Avell', token: TOKEN }], fetchImpl } = {}) {
  const shown = []
  const handlers = {}
  const self = {
    opened: null,
    addEventListener: (type, fn) => (handlers[type] = fn),
    skipWaiting() {},
    clients: { claim() {}, matchAll: async () => [], openWindow: async (url) => (self.opened = url) },
    registration: { scope, showNotification: async (title, options) => shown.push({ title, ...options }), pushManager: {} },
    indexedDB: fakeIndexedDb(notes),
    fetch: async (url, init) => (fetchImpl ? fetchImpl(String(url), init) : Promise.reject(new TypeError('sem rede'))),
  }
  new Function('self', SW_SOURCE)(self)
  const run = async (name, event) => {
    let waited
    handlers[name]({ waitUntil: (p) => (waited = p), ...event })
    await waited
  }
  return { self, shown, run }
}
const push = (payload) => ({ data: { json: () => payload } })
const click = (data, extra = {}) => ({ notification: { close() {}, data }, ...extra })
/** Com o app aberto: guarda o que o sw.js manda à página */
function withOpenApp(sw) {
  const messages = []
  sw.self.clients.matchAll = async () => [{ url: sw.self.registration.scope.replace(/n\/[a-z0-9]+\/$/, ''), focus: async () => messages.push('focus'), postMessage: (m) => messages.push(m) }]
  return messages
}

// ---------- service worker ----------

test('push de pedido: `r` (id opaco) vai para os dados do aviso; sem `r`, ou com `r` fora do formato, o aviso é o de sempre', async () => {
  const sw = loadSw()
  await sw.run('push', push({ t: 'claude', n: 2, p: 'proj', r: 'perm-9-abc' }))
  assert.deepEqual(sw.shown.at(-1).data, { id: '', r: 'perm-9-abc' })
  assert.equal(sw.shown.at(-1).body, '2 pedidos esperando você', 'o texto de hoje não muda nesta parte')
  assert.ok(!sw.shown.at(-1).actions)
  await sw.run('push', push({ t: 'claude', n: 1, p: 'proj', id: 'perm-1-abc', r: 'perm-1-abc' }))
  assert.deepEqual(sw.shown.at(-1).data, { id: 'perm-1-abc', r: 'perm-1-abc' })
  assert.deepEqual(sw.shown.at(-1).actions.map((a) => a.action), ['allow', 'deny'])
  await sw.run('push', push({ t: 'claude', n: 1, p: 'proj', id: 'perm-1-abc' }))
  assert.deepEqual(sw.shown.at(-1).data, { id: 'perm-1-abc' }, 'ponte antiga: sem r')
  for (const r of ['../x', 7, 'a'.repeat(65), '', null, 'a b']) {
    await sw.run('push', push({ t: 'claude', n: 1, p: 'proj', r }))
    assert.deepEqual(sw.shown.at(-1).data, { id: '' }, `r=${JSON.stringify(r)}`)
  }
})

test('push de "terminou": `s` (16 hex) vai para os dados do aviso; fora do formato some', async () => {
  const sw = loadSw()
  await sw.run('push', push({ t: 'done', p: 'proj', s: S }))
  assert.deepEqual(sw.shown.at(-1).data, { kind: 'done', s: S })
  assert.equal(sw.shown.at(-1).body, 'proj')
  for (const s of ['XYZ', S.toUpperCase(), `${S}0`, 5, null]) {
    await sw.run('push', push({ t: 'done', p: 'proj', s }))
    assert.deepEqual(sw.shown.at(-1).data, { kind: 'done' }, `s=${JSON.stringify(s)}`)
  }
})

test('toque no aviso de pedido: abre `#pedido=<r>` (ou `#nota=<id>&pedido=<r>`) e, com o app aberto, manda { t: "pedido", note?, r }', async () => {
  const root = loadSw()
  await root.run('notificationclick', click({ id: '', r: 'perm-9-abc' }))
  assert.equal(root.self.opened, `http://${HOST}/#pedido=perm-9-abc`)
  assert.deepEqual(logic.parseNoteHash(new URL(root.self.opened).hash), { note: null, request: 'perm-9-abc' })
  const other = loadSw({ scope: `http://${HOST}/n/${NOTE_ID}/` })
  await other.run('notificationclick', click({ id: '', r: 'perm-9-abc' }))
  assert.equal(other.self.opened, `http://${HOST}/#nota=${NOTE_ID}&pedido=perm-9-abc`)
  assert.deepEqual(logic.parseNoteHash(new URL(other.self.opened).hash), { note: NOTE_ID, request: 'perm-9-abc' })
  const messages = withOpenApp(other)
  await other.run('notificationclick', click({ id: '', r: 'perm-9-abc' }))
  assert.deepEqual(messages, [{ t: 'pedido', note: NOTE_ID, r: 'perm-9-abc' }, 'focus'])
  const rootMessages = withOpenApp(root)
  await root.run('notificationclick', click({ id: '', r: 'perm-9-abc' }))
  assert.deepEqual(rootMessages, [{ t: 'pedido', r: 'perm-9-abc' }, 'focus'])
  // aviso antigo (sem r), r ruim: como sempre
  const old = loadSw({ scope: `http://${HOST}/n/${NOTE_ID}/` })
  await old.run('notificationclick', click({ id: '' }))
  assert.equal(old.self.opened, `http://${HOST}/#nota=${NOTE_ID}&pedido`)
  await old.run('notificationclick', click({ id: '', r: '../x' }))
  assert.equal(old.self.opened, `http://${HOST}/#nota=${NOTE_ID}&pedido`)
  const oldMessages = withOpenApp(old)
  await old.run('notificationclick', click({ id: '' }))
  assert.deepEqual(oldMessages, [{ t: 'pedido', note: NOTE_ID }, 'focus'])
})

test('toque no aviso de "terminou": com `s` abre `#sessao=<s>` e manda { t: "done", note?, s }; sem `s` (ou no aviso de teste) só abre o painel', async () => {
  const root = loadSw()
  await root.run('notificationclick', click({ kind: 'done', s: S }))
  assert.equal(root.self.opened, `http://${HOST}/#sessao=${S}`)
  assert.deepEqual(logic.parseNoteHash(new URL(root.self.opened).hash), { note: null, request: null, session: S })
  const other = loadSw({ scope: `http://${HOST}/n/${NOTE_ID}/` })
  await other.run('notificationclick', click({ kind: 'done', s: S }))
  assert.equal(other.self.opened, `http://${HOST}/#nota=${NOTE_ID}&sessao=${S}`)
  assert.deepEqual(logic.parseNoteHash(new URL(other.self.opened).hash), { note: NOTE_ID, request: null, session: S })
  const messages = withOpenApp(other)
  await other.run('notificationclick', click({ kind: 'done', s: S }))
  await other.run('notificationclick', click({ kind: 'done' }))
  await other.run('notificationclick', click({ kind: 'test', s: S }))
  assert.deepEqual(messages, [{ t: 'done', note: NOTE_ID, s: S }, 'focus', { t: 'done', note: NOTE_ID }, 'focus', { t: 'done', note: NOTE_ID }, 'focus'])
  const closed = loadSw({ scope: `http://${HOST}/n/${NOTE_ID}/` })
  await closed.run('notificationclick', click({ kind: 'done', s: 'XYZ' }))
  assert.equal(closed.self.opened, `http://${HOST}/#nota=${NOTE_ID}`)
})

test('"Não deu: abra o app" (a resposta pelo aviso falhou) guarda o pedido: tocar nele abre o pedido que ficou esperando', async () => {
  const sw = loadSw({ fetchImpl: async () => new Response('{}', { status: 500 }) })
  await sw.run('notificationclick', click({ id: 'perm-1-abc', r: 'perm-1-abc' }, { action: 'allow' }))
  const failed = sw.shown.at(-1)
  assert.equal(failed.title, 'Não deu: abra o app')
  assert.deepEqual(failed.data, { id: '', r: 'perm-1-abc' })
  await sw.run('notificationclick', click(failed.data))
  assert.equal(sw.self.opened, `http://${HOST}/#pedido=perm-1-abc`)
})

// ---------- endereço, foco, destino ----------

test('endereços: os antigos seguem iguais e os de sessão só aceitam 16 hex', () => {
  const p = logic.parseNoteHash
  assert.deepEqual(p('#pedido'), { note: null, request: '' })
  assert.deepEqual(p('#pedido=perm-1'), { note: null, request: 'perm-1' })
  assert.deepEqual(p('#nota=abcd1234'), { note: 'abcd1234', request: null })
  assert.deepEqual(p('#nota=abcd1234&pedido'), { note: 'abcd1234', request: '' })
  assert.deepEqual(p('#nota=abcd1234&pedido=perm-1'), { note: 'abcd1234', request: 'perm-1' })
  assert.deepEqual(p('#area'), { note: null, request: null })
  assert.deepEqual(p('#nota=abcd1234&arquivo'), { note: 'abcd1234', request: null })
  assert.deepEqual(p(`#sessao=${S}`), { note: null, request: null, session: S })
  assert.deepEqual(p(`#nota=abcd1234&sessao=${S}`), { note: 'abcd1234', request: null, session: S })
  for (const bad of ['#sessao', '#sessao=', `#sessao=${S.toUpperCase()}`, `#sessao=${S}0`, '#sessao=zzzzzzzzzzzzzzzz', `#nota=abcd1234&sessao=${S}&pedido`, '#nota=abcd1234&sessao']) assert.equal(p(bad), null, bad)
})

test('foco: id vazio vale nenhum e cada toque leva o seq dele', () => {
  assert.deepEqual(logic.makeFocus('', null, 3), { request: null, session: null, seq: 3 })
  assert.deepEqual(logic.makeFocus('perm-1', undefined, 4), { request: 'perm-1', session: null, seq: 4 })
  assert.deepEqual(logic.makeFocus(null, S, 5), { request: null, session: S, seq: 5 })
})

const req = (id, extra = {}) => ({ id, project: 'p', conversation: '', tool: 'Bash', title: '', target: 'ls', kind: 'permission', questions: [], origin: '', createdAt: new Date().toISOString(), answerable: true, danger: '', cut: false, ...extra })
const open = (request) => ({ kind: 'request', state: 'open', n: 1, title: 'Rodar comando', line: 'ls', request })
const gone = (how) => ({ kind: 'request', state: 'gone', how })
const view = (over) => logic.resolveRequestFocus({ id: 'a', notice: null, summary: null, answered: false, seenInSummary: false, ...over })

test('destino do pedido: sempre algo claro (cartão, "já saiu", ou carregando); vale o que chegar primeiro', () => {
  const a = req('a')
  assert.deepEqual(view({}), { kind: 'loading' })
  assert.deepEqual(view({ notice: open(a) }), { kind: 'request', request: a }, 'a consulta chegou antes do resumo: o cartão já aparece')
  assert.deepEqual(view({ summary: [a] }), { kind: 'request', request: a }, 'o resumo chegou antes da consulta')
  const newer = req('a', { target: 'mais novo' })
  assert.equal(view({ notice: open(a), summary: [newer] }).request.target, 'mais novo', 'o resumo é o mais novo')
  for (const how of ['phone', 'other', 'expired']) assert.deepEqual(view({ notice: gone(how) }), { kind: 'gone', how })
  assert.deepEqual(view({ notice: open(a), answered: true }), { kind: 'gone', how: 'phone' }, 'acabei de responder aqui')
  // consulta aberta, mas o resumo (novo) não o lista: se nunca o viu, vale a consulta; se já o viu, saiu
  assert.equal(view({ notice: open(a), summary: [] }).kind, 'request')
  assert.deepEqual(view({ notice: open(a), summary: [], seenInSummary: true }), { kind: 'gone', how: 'other' })
  // ponte antiga (404) ou consulta que falhou: só o resumo diz
  for (const notice of ['old', 'fail']) {
    assert.deepEqual(view({ notice }), { kind: 'loading' })
    assert.deepEqual(view({ notice, summary: [] }), { kind: 'gone', how: 'unknown' })
    assert.deepEqual(view({ notice, summary: [a] }), { kind: 'request', request: a })
  }
  assert.deepEqual(view({ summary: [] }), { kind: 'loading' }, 'o resumo diz que não está, mas a consulta ainda vai explicar como saiu')
})

test('textos do destino: cada "já saiu" tem a frase certa; a sessão diz o Remote Control', () => {
  assert.equal(logic.GONE_TEXT.phone, 'Você já respondeu isso pelo celular.')
  assert.equal(logic.GONE_TEXT.other, 'Já foi respondido no PC.')
  assert.equal(logic.GONE_TEXT.expired, 'O Claude parou de esperar aqui. Responda no PC ou no app do Claude.')
  assert.equal(logic.GONE_TEXT.unknown, 'Esse pedido não está mais esperando.')
  assert.match(logic.SESSION_CONTINUE_TEXT, /app do Claude \(Remote Control\)/)
  const now = Date.parse('2026-12-29T12:10:00Z')
  assert.equal(logic.endedText('2026-12-29T12:05:00Z', now), 'Terminou há 5 min')
  assert.equal(logic.endedText('2026-12-29T12:09:58Z', now), 'Terminou agora')
  assert.equal(logic.endedText(null, now), 'Terminou')
})

test('parseNotice: confere o corpo da ponte (fora do formato = null; campo de texto cortado)', () => {
  const full = { kind: 'request', state: 'open', n: 2, title: 'Rodar comando', line: 'ls', request: { ...req('a'), createdAt: '2026-12-29T12:00:00Z' } }
  const parsed = logic.parseNotice(full)
  assert.equal(parsed.state, 'open')
  assert.equal(parsed.n, 2)
  assert.equal(parsed.request.id, 'a')
  assert.equal(logic.parseNotice({ ...full, n: 'x' }).n, 1)
  assert.equal(logic.parseNotice({ ...full, title: 'x'.repeat(200) }).title.length, 60)
  assert.equal(logic.parseNotice({ ...full, request: { id: '../x' } }), null)
  assert.deepEqual(logic.parseNotice({ kind: 'request', state: 'gone', how: 'expired' }), gone('expired'))
  assert.deepEqual(logic.parseNotice({ kind: 'request', state: 'gone', how: 'qualquer' }), gone('other'))
  assert.deepEqual(logic.parseNotice({ kind: 'session', state: 'gone' }), { kind: 'session', state: 'gone' })
  assert.deepEqual(logic.parseNotice({ kind: 'session', state: 'open', project: 'p', title: 't', summary: 's', endedAt: '2026-12-29T12:00:00Z', error: true, working: false }), { kind: 'session', state: 'open', project: 'p', title: 't', summary: 's', endedAt: '2026-12-29T12:00:00Z', error: true, working: false })
  assert.equal(logic.parseNotice({ kind: 'session', state: 'open', endedAt: 'ontem' }).endedAt, null)
  for (const bad of [null, 'x', {}, { kind: 'outro' }, { kind: 'request', state: 'talvez' }, { kind: 'session', state: 'talvez' }]) assert.equal(logic.parseNotice(bad), null)
})

// ---------- cliente ----------

test('fetchNotice: GET /api/notice com o Bearer, ?r= ou ?s=; 404 = ponte antiga; erro vira o erro de sempre', async () => {
  const original = { window: globalThis.window, fetch: globalThis.fetch }
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  set('window', { setTimeout, clearTimeout })
  const seen = []
  let reply = () => new Response(JSON.stringify({ kind: 'request', state: 'gone', how: 'other' }), { status: 200 })
  set('fetch', async (url, init) => (seen.push({ url: String(url), auth: init.headers.Authorization, cache: init.cache, credentials: init.credentials, redirect: init.redirect }), reply()))
  try {
    const note = { host: HOST, token: TOKEN }
    assert.deepEqual(await api.fetchNotice(note, { r: 'perm-1-abc' }), { ok: true, data: gone('other') })
    assert.deepEqual(seen[0], { url: `http://${HOST}/api/notice?r=perm-1-abc`, auth: `Bearer ${TOKEN}`, cache: 'no-store', credentials: 'omit', redirect: 'error' })
    reply = () => new Response(JSON.stringify({ kind: 'session', state: 'gone' }), { status: 200 })
    assert.equal((await api.fetchNotice(note, { s: S })).ok, true)
    assert.equal(seen[1].url, `http://${HOST}/api/notice?s=${S}`)
    reply = () => new Response('{}', { status: 404 })
    assert.deepEqual(await api.fetchNotice(note, { r: 'a' }), { ok: false, error: 'old' })
    reply = () => new Response('{}', { status: 401 })
    assert.deepEqual(await api.fetchNotice(note, { r: 'a' }), { ok: false, error: 'revoked' })
    reply = () => new Response('{"qualquer":1}', { status: 200 })
    assert.deepEqual(await api.fetchNotice(note, { r: 'a' }), { ok: false, error: 'server' })
    reply = () => { throw new TypeError('sem rede') }
    assert.deepEqual(await api.fetchNotice(note, { r: 'a' }), { ok: false, error: 'network' })
    assert.deepEqual(await api.fetchNotice({ host: 'outro.example.com', token: TOKEN }, { r: 'a' }), { ok: false, error: 'network' }, 'o token nunca vai a um endereço que não é de note')
  } finally {
    for (const [k, v] of Object.entries(original)) set(k, v)
  }
})

// ---------- ponte x app: a mesma tabela de títulos ----------

test('os títulos da ponte (notice-text.js) são os mesmos do app (requestHeading)', () => {
  const tools = [...Object.keys(noticeText.TOOL_HEADING), 'Desconhecida', 'mcp__claude-in-chrome__navigate', 'mcp__1a59c906-04da-521d-bda7-7f71b9f9e01c__batch', 'mcp__pasta_x__ler_arquivo', '']
  const titles = ['', 'Rodando comando', 'Compilar a interface', 'Usando Desconhecida', 'Título do hook']
  let checked = 0
  for (const kind of ['permission', 'question', 'queue', 'plan']) {
    for (const tool of tools) {
      for (const title of titles) {
        const input = { kind, tool, title }
        assert.equal(noticeText.heading(input).heading, logic.requestHeading(input).heading, JSON.stringify(input))
        checked++
      }
    }
  }
  assert.ok(checked > 100)
  // o detalhe do Bash (a descrição) é o que a ponte põe antes do comando
  assert.equal(noticeText.heading({ kind: 'permission', tool: 'Bash', title: 'Compilar a interface' }).detail, logic.requestHeading({ kind: 'permission', tool: 'Bash', title: 'Compilar a interface' }).detail)
})
