// Celular › Aviso some quando já foi respondido (parte 6): o push { t: 'clear', r } no sw.js de verdade (os três caminhos), o nível 3 entregue à ponte ao ativar,
// e a limpeza da bandeja que o app faz a cada resumo (notice-cleanup.ts). Tudo com navegador, service worker e ponte de mentira: nenhum push de verdade, nenhuma rede.
// Rodar (em notch2/ui): node --test tools/testes/celular-some.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const cleanup = await import('../../src/phone/notice-cleanup.ts')

const SW_SOURCE = readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
const HOST = '127.0.0.1:47630'
const TOKEN = 'T'.repeat(30)
const NOTE_ID = 'abcd1234'
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const flush = () => new Promise((resolve) => setImmediate(resolve))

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

/** Notificação da bandeja de mentira: guarda se foi fechada */
const tray = (tag, data, extra = {}) => ({ tag, data, closed: false, close() { this.closed = true }, ...extra })

/** O sw.js num escopo dado. `tray`: o que há na bandeja deste registro; `sub`: a inscrição de push do aparelho */
function loadSw({ scope = 'http://' + HOST + '/', notes = [], shown = [], fetchImpl, sub = null, notificationsError = false } = {}) {
  const out = []
  const handlers = {}
  const calls = { fetch: [] }
  const self = {
    addEventListener: (type, fn) => (handlers[type] = fn),
    skipWaiting() {},
    clients: { claim() {}, matchAll: async () => [], openWindow: async () => {} },
    registration: {
      scope,
      showNotification: async (title, options) => out.push({ title, ...options }),
      getNotifications: async () => {
        if (notificationsError) throw new Error('sem bandeja')
        return shown
      },
      pushManager: { getSubscription: async () => sub },
    },
    indexedDB: fakeIndexedDb(notes),
    fetch: async (url, init) => {
      calls.fetch.push({ url: String(url), init })
      if (!fetchImpl) throw new TypeError('sem rede')
      return fetchImpl(String(url), init)
    },
  }
  new Function('self', SW_SOURCE)(self)
  const run = async (name, event) => {
    let waited
    handlers[name]({ waitUntil: (p) => (waited = p), ...event })
    await waited
  }
  return { self, out, handlers, calls, run }
}

const note = (extra = {}) => ({ id: NOTE_ID, host: HOST, label: 'Avell', token: TOKEN, ...extra })
const pushClear = (sw, r) => sw.run('push', { data: { json: () => ({ t: 'clear', r }) } })
const fakeSub = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/X', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'P'.repeat(87), auth: 'A'.repeat(22) } } } })

// ---------- o push 'clear' no service worker ----------

test("push 'clear': há outro aviso na bandeja = o do pedido só é fechado (nenhum aviso novo)", async () => {
  const claude = tray('claude', { id: 'perm-1', r: 'perm-1' })
  const done = tray('done-abc', { kind: 'done', s: '0123456789abcdef' })
  const sw = loadSw({ notes: [note()], shown: [claude, done] })
  await pushClear(sw, 'perm-1')
  assert.equal(claude.closed, true)
  assert.equal(done.closed, false, 'o "terminou" não é tocado')
  assert.equal(sw.out.length, 0)
})

test("push 'clear': era o único aviso = troca em silêncio por \"Respondido no PC\", sem botões, na mesma tag, com o nome do note", async () => {
  const claude = tray('claude', { id: 'perm-1', r: 'perm-1' })
  const sw = loadSw({ notes: [note()], shown: [claude] })
  await pushClear(sw, 'perm-1')
  assert.equal(sw.out.length, 1)
  const shown = sw.out[0]
  assert.equal(shown.title, 'Avell · Claude precisa de você')
  assert.equal(shown.body, 'Respondido no PC')
  assert.equal(shown.tag, 'claude', 'a mesma tag: troca o aviso do pedido')
  assert.equal(shown.silent, true)
  assert.equal(shown.renotify, false)
  assert.ok(!shown.actions, 'sem Permitir/Negar')
  assert.deepEqual(shown.data, { id: '', r: 'perm-1' }, 'tocar nele abre o pedido (que o app mostra como já respondido)')
  assert.equal(claude.closed, false, 'quem troca é a tag, não o close')
})

test("push 'clear': o aviso do pedido já não estava na bandeja = \"Respondido no PC\", em silêncio (todo push mostra um aviso)", async () => {
  const sw = loadSw({ notes: [note()], shown: [] })
  await pushClear(sw, 'perm-1')
  assert.equal(sw.out.length, 1)
  assert.equal(sw.out[0].body, 'Respondido no PC')
  assert.equal(sw.out[0].silent, true)
  // sem o note guardado: sem nome, mas sai do mesmo jeito
  const bare = loadSw({ shown: [] })
  await pushClear(bare, 'perm-1')
  assert.equal(bare.out[0].title, 'Claude precisa de você')
})

test("push 'clear': o aviso é o da tag do pedido (r ou id); outro pedido, r fora do formato ou bandeja ilegível trocam por \"Respondido no PC\" (nunca fica sem aviso)", async () => {
  // casa pelo id do único pedido mesmo quando o r é outro
  const byId = tray('claude', { id: 'perm-1', r: 'perm-2' })
  const other = tray('clip', { kind: 'clip' })
  const sw = loadSw({ notes: [note()], shown: [byId, other] })
  await pushClear(sw, 'perm-1')
  assert.equal(byId.closed, true)
  assert.equal(sw.out.length, 0)
  // o aviso da bandeja é de outro pedido: não é fechado; sai o "Respondido no PC" na mesma tag
  const different = tray('claude', { id: '', r: 'perm-9' })
  const b = loadSw({ notes: [note()], shown: [different] })
  await pushClear(b, 'perm-1')
  assert.equal(different.closed, false)
  assert.equal(b.out.length, 1)
  assert.equal(b.out[0].body, 'Respondido no PC')
  // r fora do formato (ou ausente)
  for (const r of ['', 'a b', '../x', 7, null, undefined, 'x'.repeat(65)]) {
    const c = loadSw({ notes: [note()], shown: [tray('claude', { id: '', r: 'perm-1' })] })
    await pushClear(c, r)
    assert.equal(c.out.length, 1, 'r=' + JSON.stringify(r))
    assert.equal(c.out[0].body, 'Respondido no PC')
    assert.deepEqual(c.out[0].data, { id: '' }, 'sem r válido: só o aviso, sem destino')
  }
  // a bandeja não responde
  const broken = loadSw({ notes: [note()], notificationsError: true })
  await pushClear(broken, 'perm-1')
  assert.equal(broken.out.length, 1)
  // note fora do painel: tag por note, e só os avisos deste registro
  const scoped = loadSw({ scope: 'http://' + HOST + '/n/' + NOTE_ID + '/', notes: [note()], shown: [tray('claude-' + NOTE_ID, { id: 'perm-1', r: 'perm-1' })] })
  await pushClear(scoped, 'perm-1')
  assert.equal(scoped.out[0].tag, 'claude-' + NOTE_ID)
})

test("push 'clear': o resto do aviso de pedido não mudou (pedido comum, terminou, teste) e o toque no \"Respondido no PC\" abre o pedido", async () => {
  const sw = loadSw({ notes: [note()] })
  await sw.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: 'proj', id: 'perm-1', r: 'perm-1' }) } })
  assert.equal(sw.out.at(-1).body, 'proj: um pedido esperando você')
  assert.deepEqual(sw.out.at(-1).actions.map((a) => a.action), ['allow', 'deny'])
  await sw.run('push', { data: { json: () => ({ t: 'test' }) } })
  assert.equal(sw.out.at(-1).title, 'Avell · Aviso de teste')
  // tocar no "Respondido no PC": abre o pedido r (hash #pedido=<r>), sem responder nada
  const fetched = sw.calls.fetch.length
  let opened = null
  sw.self.clients.openWindow = async (url) => (opened = url)
  await sw.run('notificationclick', { notification: { close() {}, data: { id: '', r: 'perm-1' } } })
  assert.equal(opened, 'http://' + HOST + '/#pedido=perm-1')
  assert.equal(sw.calls.fetch.length, fetched, 'o toque não responde nem consulta nada')
})

// ---------- nível 3 entregue à ponte ao ativar ----------

test('ativar com nível novo: a inscrição que a ponte dá como ligada (nível menor) passa a declarar o nível 3, com o Bearer do note', async () => {
  const posts = []
  const sw = loadSw({
    notes: [note({ wantPush: true })],
    sub: fakeSub(),
    fetchImpl: async (url, init) => {
      if (url.endsWith('/api/push/status')) return json({ state: 'on', level: 2, lastOkAt: null })
      posts.push({ url, init })
      return json({ ok: true })
    },
  })
  await sw.run('activate', {})
  await flush()
  await new Promise((r) => setTimeout(r, 150))
  assert.equal(posts.length, 1)
  assert.match(posts[0].url, /\/api\/push\/subscribe$/)
  assert.equal(posts[0].init.method, 'POST')
  assert.equal(posts[0].init.headers.Authorization, 'Bearer ' + TOKEN)
  assert.deepEqual(JSON.parse(posts[0].init.body), { endpoint: 'https://fcm.googleapis.com/fcm/send/X', keys: { p256dh: 'P'.repeat(87), auth: 'A'.repeat(22) }, v: 3 })
  assert.equal(posts[0].init.credentials, 'omit')
  assert.equal(posts[0].init.redirect, 'error')
})

test('ativar: nada a fazer quando já está no nível, a inscrição está "perdida", os avisos foram desligados, não há inscrição, token ou ponte', async () => {
  const cases = [
    ['já no nível 3', { notes: [note({ wantPush: true })], sub: fakeSub(), status: { state: 'on', level: 3 } }, 1],
    ['perdida: quem recria é o app, com inscrição nova', { notes: [note({ wantPush: true })], sub: fakeSub(), status: { state: 'lost', level: 2 } }, 1],
    ['desligou os avisos', { notes: [note({ wantPush: false })], sub: fakeSub(), status: { state: 'on', level: 2 } }, 0],
    ['sem inscrição neste aparelho', { notes: [note({ wantPush: true })], sub: null, status: { state: 'on', level: 2 } }, 0],
    ['sem token', { notes: [note({ token: '' })], sub: fakeSub(), status: { state: 'on', level: 2 } }, 0],
    ['note não guardado', { notes: [], sub: fakeSub(), status: { state: 'on', level: 2 } }, 0],
  ]
  for (const [name, setup, statusCalls] of cases) {
    const sw = loadSw({ ...setup, fetchImpl: async (url) => (url.endsWith('/api/push/status') ? json(setup.status) : json({ ok: true })) })
    await sw.run('activate', {})
    await new Promise((r) => setTimeout(r, 150))
    assert.equal(sw.calls.fetch.filter((c) => c.url.endsWith('/api/push/subscribe')).length, 0, name)
    assert.equal(sw.calls.fetch.filter((c) => c.url.endsWith('/api/push/status')).length, statusCalls, name)
  }
  // ponte fora do ar, 401 ou ponte antiga (404): quieto, nunca rejeita
  for (const fetchImpl of [undefined, async () => json({}, 401), async () => json({}, 404), async () => json('lixo')]) {
    const sw = loadSw({ notes: [note({ wantPush: true })], sub: fakeSub(), fetchImpl })
    await sw.run('activate', {})
    await new Promise((r) => setTimeout(r, 150))
    assert.equal(sw.calls.fetch.filter((c) => c.url.endsWith('/api/push/subscribe')).length, 0)
  }
})

test('ativar não espera a ponte: a ativação termina mesmo com a rede pendurada', async () => {
  const sw = loadSw({ notes: [note({ wantPush: true })], sub: fakeSub(), fetchImpl: () => new Promise(() => {}) })
  await Promise.race([sw.run('activate', {}), new Promise((_, reject) => setTimeout(() => reject(new Error('a ativação esperou a ponte')), 1000))])
})

// ---------- a limpeza que o app faz a cada resumo (notice-cleanup.ts) ----------

const NOW = 1_800_000_000_000
/** Registro de mentira com escopo e avisos (cada um com data e hora de quando foi mostrado) */
const registration = (scope, ...shown) => ({ scope, getNotifications: async () => shown })
const shownAt = (data, ageMs = 60_000) => ({ data, timestamp: NOW - ageMs, closed: false, close() { this.closed = true } })
const containerOf = (...registrations) => ({ getRegistrations: async () => registrations })

test('limpeza: avisos de pedido que já não estão abertos são fechados; os que ainda estão, os de outros tipos e os novos demais ficam', async () => {
  const gone = shownAt({ id: 'p1', r: 'p1' })
  const goneOnlyR = shownAt({ id: '', r: 'p2' })
  const stillOpen = shownAt({ id: 'p3', r: 'p3' })
  const openByLatest = shownAt({ id: '', r: 'p4' }) // o r é um pedido aberto
  const openById = shownAt({ id: 'p5', r: 'p6' }) // o id (o único) ainda está aberto
  const brandNew = shownAt({ id: 'p7', r: 'p7' }, 1000)
  const noIds = shownAt({ id: '' }) // push de vários pedidos de um app antigo (sem r): não se sabe qual é
  const done = shownAt({ kind: 'done', s: '0123456789abcdef' })
  const clip = shownAt({ kind: 'clip' })
  const test = shownAt({ kind: 'test' })
  const noData = shownAt(null)
  const noTime = { data: { id: 'p8', r: 'p8' }, closed: false, close() { this.closed = true } } // sem hora: vale como antigo
  const container = containerOf(registration('http://' + HOST + '/', gone, goneOnlyR, stillOpen, openByLatest, openById, brandNew, noIds, done, clip, test, noData, noTime))
  const closed = await cleanup.closeGoneRequestNotices({ id: NOTE_ID, panel: true }, new Set(['p3', 'p4', 'p5']), container, NOW)
  assert.equal(closed, 3)
  assert.deepEqual([gone, goneOnlyR, noTime].map((n) => n.closed), [true, true, true])
  for (const n of [stillOpen, openByLatest, openById, brandNew, noIds, done, clip, test, noData]) assert.equal(n.closed, false)
  // o aviso da própria limpeza ("Respondido no PC", sem kind, com r) também sai quando o app vê que o pedido não está aberto
  const cleared = shownAt({ id: '', r: 'p1' })
  assert.equal(await cleanup.closeGoneRequestNotices({ id: NOTE_ID, panel: true }, new Set(), containerOf(registration('http://' + HOST + '/', cleared)), NOW), 1)
  assert.equal(cleared.closed, true)
})

test('limpeza: só os registros deste note (a raiz é o note do painel; ./n/<id>/ é o de cada outro note) e nunca falha', async () => {
  const rootNotice = shownAt({ id: 'p1', r: 'p1' })
  const mineNotice = shownAt({ id: 'p1', r: 'p1' })
  const otherNotice = shownAt({ id: 'p1', r: 'p1' })
  const container = containerOf(registration('http://' + HOST + '/', rootNotice), registration('http://' + HOST + '/n/' + NOTE_ID + '/', mineNotice), registration('http://' + HOST + '/n/zzzz9999/', otherNotice))
  // note que não é o do painel: só o registro ./n/<id>/ dele
  assert.equal(await cleanup.closeGoneRequestNotices({ id: NOTE_ID, panel: false }, new Set(), container, NOW), 1)
  assert.deepEqual([rootNotice.closed, mineNotice.closed, otherNotice.closed], [false, true, false])
  // note do painel: só a raiz (os registros de outros notes não são dele)
  mineNotice.closed = false
  assert.equal(await cleanup.closeGoneRequestNotices({ id: 'painel01', panel: true }, new Set(), container, NOW), 1)
  assert.deepEqual([rootNotice.closed, mineNotice.closed, otherNotice.closed], [true, false, false])
  assert.equal(cleanup.registrationBelongs('http://x/', { id: NOTE_ID, panel: true }), true)
  assert.equal(cleanup.registrationBelongs('http://x/', { id: NOTE_ID, panel: false }), false)
  assert.equal(cleanup.registrationBelongs('http://x/n/' + NOTE_ID + '/', { id: NOTE_ID, panel: false }), true)
  assert.equal(cleanup.registrationBelongs('http://x/n/outro1234/', { id: NOTE_ID, panel: true }), false)
  // sem service worker, registros que falham ou bandeja que falha: nada acontece
  assert.equal(await cleanup.closeGoneRequestNotices({ id: NOTE_ID, panel: true }, new Set(), undefined, NOW), 0)
  assert.equal(await cleanup.closeGoneRequestNotices({ id: NOTE_ID, panel: true }, new Set(), {}, NOW), 0)
  assert.equal(await cleanup.closeGoneRequestNotices({ id: NOTE_ID, panel: true }, new Set(), { getRegistrations: async () => { throw new Error('x') } }, NOW), 0)
  assert.equal(await cleanup.closeGoneRequestNotices({ id: NOTE_ID, panel: true }, new Set(), containerOf({ scope: 'http://' + HOST + '/', getNotifications: async () => { throw new Error('x') } }), NOW), 0)
})

test('limpeza: abrir a folha de uma sessão fecha só o aviso de "terminou" dela', async () => {
  const key = '0123456789abcdef'
  const mine = shownAt({ kind: 'done', s: key })
  const otherSession = shownAt({ kind: 'done', s: 'fedcba9876543210' })
  const group = shownAt({ kind: 'done', g: 5 })
  const request = shownAt({ id: 'p1', r: 'p1', s: key }) // não é aviso de "terminou"
  const elsewhere = shownAt({ kind: 'done', s: key })
  const container = containerOf(registration('http://' + HOST + '/', mine, otherSession, group, request), registration('http://' + HOST + '/n/zzzz9999/', elsewhere))
  assert.equal(await cleanup.closeSessionNotice({ id: NOTE_ID, panel: true }, key, container), 1)
  assert.deepEqual([mine, otherSession, group, request, elsewhere].map((n) => n.closed), [true, false, false, false, false])
  assert.equal(await cleanup.closeSessionNotice({ id: NOTE_ID, panel: true }, '', container), 0)
  assert.equal(await cleanup.closeSessionNotice({ id: NOTE_ID, panel: true }, key, undefined), 0)
})

test('limpeza: está ligada ao resumo do note aberto e ao estado da lista do painel (e nada do texto do aviso é lido)', () => {
  const read = (p) => readFileSync(fileURLToPath(new URL('../../src/phone/' + p, import.meta.url)), 'utf8')
  assert.match(read('phone-app.tsx'), /closeGoneRequestNotices\(\{ id, panel: host === window\.location\.host \}/)
  assert.match(read('phone-app.tsx'), /closeSessionNotice\(/)
  assert.match(read('panel-app.tsx'), /closeGoneRequestNotices\(\{ id: target\.id, panel: target\.host === window\.location\.host \}/)
  const source = read('notice-cleanup.ts')
  assert.ok(!/\.body\b|\.title\b/.test(source.replace(/\/\/.*$/gm, '')), 'a limpeza não lê título nem texto do aviso')
})
