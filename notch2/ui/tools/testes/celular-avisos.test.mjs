// Celular › Avisos que não se perdem (parte 1): nível do service worker, aviso de teste, pushsubscriptionchange (o sw.js de verdade), `wantPush` por note,
// sincronização ao abrir (nunca pede permissão, quem desligou não é religado, inscrição perdida é trocada) e os textos do cartão de Ajustes.
// Tudo com navegador, service worker e ponte de mentira: nenhum push de verdade, nenhuma rede.
// Rodar (em notch2/ui): node --test tools/testes/celular-avisos.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const logic = await import('../../src/phone/phone-logic.ts')
const store = await import('../../src/phone/panel-store.ts')
const swNotes = await import('../../src/phone/sw-notes.ts')
const swUpdate = await import('../../src/phone/sw-update.ts')
const pushLib = await import('../../src/phone/panel-push.ts')

const SW_SOURCE = readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
const HOST = '127.0.0.1:47630'
const TOKEN = 'T'.repeat(30)
const NOTE_ID = 'abcd1234'
const VAPID = Buffer.alloc(65, 7).toString('base64url')
const b64u = (bytes) => Buffer.from(bytes).toString('base64url')
const flush = () => new Promise((resolve) => setImmediate(resolve))

// ---------- o sw.js de verdade ----------

/** IndexedDB de mentira só com o que o sw.js lê: store `notes` com `getAll` */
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

/** O sw.js num escopo dado, com notes guardados, fetch e pushManager de mentira */
function loadSw({ scope = `http://${HOST}/`, notes = [], fetchImpl, subscribe } = {}) {
  const shown = []
  const handlers = {}
  const calls = { fetch: [], subscribe: [] }
  const self = {
    opened: null,
    addEventListener: (type, fn) => (handlers[type] = fn),
    skipWaiting() {},
    clients: { claim() {}, matchAll: async () => [], openWindow: async (url) => (self.opened = url) },
    registration: {
      scope,
      showNotification: async (title, options) => shown.push({ title, ...options }),
      pushManager: { subscribe: async (opts) => (calls.subscribe.push(opts), subscribe ? subscribe(opts) : fakeSub('NOVA')) },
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
  return { self, shown, handlers, calls, run }
}

const note = (extra = {}) => ({ id: NOTE_ID, host: HOST, label: 'Avell', token: TOKEN, ...extra })
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Inscrição de mentira (o que o PushManager devolve) */
function fakeSub(tail = 'X', key = null) {
  return { endpoint: `https://fcm.googleapis.com/fcm/send/${tail}`, options: { applicationServerKey: key }, toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'P'.repeat(87), auth: 'A'.repeat(22) } } }, async unsubscribe() { return true } }
}

test('sw.js: PUSH_LEVEL 3 e resposta ao { t: "level" } pela porta (sem porta ou outro tipo de mensagem não faz nada)', async () => {
  const sw = loadSw()
  assert.match(SW_SOURCE, /^const PUSH_LEVEL = 3$/m)
  const replies = []
  sw.handlers.message({ data: { t: 'level' }, ports: [{ postMessage: (m) => replies.push(m) }] })
  assert.deepEqual(replies, [{ level: 3 }])
  sw.handlers.message({ data: { t: 'outra' }, ports: [{ postMessage: (m) => replies.push(m) }] })
  sw.handlers.message({ data: { t: 'level' }, ports: [] })
  sw.handlers.message({ data: null, ports: [{ postMessage: (m) => replies.push(m) }] })
  sw.handlers.message({})
  assert.equal(replies.length, 1)
})

test('página x service worker: askSwLevel pergunta de verdade, sem resposta ou resposta ruim vale 1', async () => {
  const sw = loadSw()
  const real = { postMessage: (data, ports) => sw.handlers.message({ data, ports }) }
  assert.equal(await pushLib.askSwLevel(real), 3, 'o service worker deste código responde 3')
  assert.equal(await pushLib.askSwLevel(null), 1)
  assert.equal(await pushLib.askSwLevel({ postMessage() {} }, 15), 1, 'versão antiga: sem handler, sem resposta em 1 s (aqui 15 ms)')
  assert.equal(await pushLib.askSwLevel({ postMessage() { throw new Error('x') } }), 1)
  for (const level of ['2', 0, 100, 1.5, null, {}]) assert.equal(await pushLib.askSwLevel({ postMessage: (_d, ports) => ports[0].postMessage({ level }) }), 1, `level=${JSON.stringify(level)}`)
})

test('push { t: "test" }: "Aviso de teste" sem projeto, pedido nem texto de sessão, tag própria; o toque abre o painel', async () => {
  const root = loadSw({ notes: [note()] })
  await root.run('push', { data: { json: () => ({ t: 'test', p: 'SEGREDO', id: 'perm-1', n: 5 }) } })
  const shown = root.shown.at(-1)
  assert.equal(shown.title, 'Avell · Aviso de teste')
  assert.equal(shown.body, 'Os avisos deste note estão chegando')
  assert.equal(shown.tag, 'test')
  assert.deepEqual(shown.data, { kind: 'test' })
  assert.ok(!shown.actions, 'sem Permitir/Negar')
  assert.ok(!JSON.stringify(shown).includes('SEGREDO') && !JSON.stringify(shown).includes('perm-1'))
  // sem note guardado: título sem nome
  const bare = loadSw()
  await bare.run('push', { data: { json: () => ({ t: 'test' }) } })
  assert.equal(bare.shown.at(-1).title, 'Aviso de teste')
  // note fora do painel: tag por note
  const other = loadSw({ scope: `http://${HOST}/n/${NOTE_ID}/`, notes: [note()] })
  await other.run('push', { data: { json: () => ({ t: 'test' }) } })
  assert.equal(other.shown.at(-1).tag, `test-${NOTE_ID}`)
  // o teste não troca o aviso do Claude nem o de "terminou"
  await root.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: 'proj' }) } })
  assert.equal(root.shown.at(-1).tag, 'claude')
  // toque: só o painel
  await root.run('notificationclick', { notification: { close() {}, data: { kind: 'test' } } })
  assert.equal(root.self.opened, `http://${HOST}/`)
  await other.run('notificationclick', { notification: { close() {}, data: { kind: 'test', id: 'perm-1' } }, action: 'allow' })
  assert.equal(other.self.opened, `http://${HOST}/#nota=${NOTE_ID}`, 'o aviso de teste não responde pedido nenhum')
  assert.equal(other.calls.fetch.length, 0)
})

test('pushsubscriptionchange: recria com a mesma chave e entrega à ponte (Bearer do note, nível 3, sem cookie nem redirecionamento)', async () => {
  const key = Buffer.alloc(65, 9)
  const sw = loadSw({ notes: [note({ wantPush: true })], fetchImpl: async () => json({ ok: true }) })
  await sw.run('pushsubscriptionchange', { oldSubscription: { options: { applicationServerKey: key.buffer.slice(key.byteOffset, key.byteOffset + key.length) } } })
  assert.equal(sw.calls.subscribe.length, 1)
  assert.equal(sw.calls.subscribe[0].userVisibleOnly, true)
  assert.deepEqual(Buffer.from(sw.calls.subscribe[0].applicationServerKey), key, 'a mesma chave da inscrição velha')
  assert.equal(sw.calls.fetch.length, 1)
  const call = sw.calls.fetch[0]
  assert.equal(call.url, `http://${HOST}/api/push/subscribe`)
  assert.equal(call.init.method, 'POST')
  assert.equal(call.init.headers.Authorization, `Bearer ${TOKEN}`)
  assert.equal(call.init.credentials, 'omit')
  assert.equal(call.init.redirect, 'error')
  assert.deepEqual(JSON.parse(call.init.body), { endpoint: 'https://fcm.googleapis.com/fcm/send/NOVA', keys: { p256dh: 'P'.repeat(87), auth: 'A'.repeat(22) }, v: 3 })

  // o navegador não entrega a chave da velha: pede à ponte (GET /api/push/key) e inscreve com ela
  const fromBridge = loadSw({ notes: [note({ wantPush: true })], fetchImpl: async (url) => (url.endsWith('/api/push/key') ? json({ key: VAPID }) : json({ ok: true })) })
  await fromBridge.run('pushsubscriptionchange', { oldSubscription: null })
  assert.equal(fromBridge.calls.fetch[0].url, `http://${HOST}/api/push/key`)
  assert.deepEqual(Buffer.from(fromBridge.calls.subscribe[0].applicationServerKey), Buffer.from(VAPID, 'base64url'))
  assert.equal(fromBridge.calls.fetch[1].url, `http://${HOST}/api/push/subscribe`)

  // o navegador já trouxe a inscrição nova (Firefox): só entrega, sem inscrever de novo
  const given = loadSw({ notes: [note({ wantPush: true })], fetchImpl: async () => json({ ok: true }) })
  await given.run('pushsubscriptionchange', { newSubscription: fakeSub('DADA') })
  assert.equal(given.calls.subscribe.length, 0)
  assert.equal(JSON.parse(given.calls.fetch[0].init.body).endpoint, 'https://fcm.googleapis.com/fcm/send/DADA')

  // wantPush ausente (quem ligou antes desta versão) também recria
  const old = loadSw({ notes: [note()], fetchImpl: async () => json({ ok: true }) })
  await old.run('pushsubscriptionchange', { oldSubscription: { options: { applicationServerKey: key.buffer } } })
  assert.equal(old.calls.subscribe.length, 1)
})

test('pushsubscriptionchange: quem desligou os avisos, note sem token ou fora do painel e qualquer falha não recriam nada nem estouram', async () => {
  const key = Buffer.alloc(65, 9).buffer
  const off = loadSw({ notes: [note({ wantPush: false })], fetchImpl: async () => json({}) })
  await off.run('pushsubscriptionchange', { oldSubscription: { options: { applicationServerKey: key } } })
  assert.equal(off.calls.subscribe.length + off.calls.fetch.length, 0, 'Desligar não é desfeito')
  const noToken = loadSw({ notes: [note({ token: '' })], fetchImpl: async () => json({}) })
  await noToken.run('pushsubscriptionchange', { oldSubscription: { options: { applicationServerKey: key } } })
  assert.equal(noToken.calls.subscribe.length + noToken.calls.fetch.length, 0)
  const unknown = loadSw({ notes: [], fetchImpl: async () => json({}) })
  await unknown.run('pushsubscriptionchange', { oldSubscription: { options: { applicationServerKey: key } } })
  assert.equal(unknown.calls.subscribe.length + unknown.calls.fetch.length, 0)
  // endereço que não é de note: o token nunca sai
  const stranger = loadSw({ notes: [note({ host: 'evil.example.com' })], fetchImpl: async () => json({}) })
  await stranger.run('pushsubscriptionchange', { oldSubscription: { options: { applicationServerKey: key } } })
  assert.equal(stranger.calls.fetch.length, 0)
  // sem rede e inscrição que falha: resolve em silêncio (a próxima abertura do app refaz)
  const dead = loadSw({ notes: [note()], fetchImpl: async () => Promise.reject(new TypeError('x')) })
  await dead.run('pushsubscriptionchange', { oldSubscription: { options: { applicationServerKey: key } } })
  const refused = loadSw({ notes: [note()], subscribe: () => Promise.reject(new DOMException('no', 'NotAllowedError')) })
  await refused.run('pushsubscriptionchange', { oldSubscription: { options: { applicationServerKey: key } } })
  assert.equal(refused.calls.fetch.length, 0)
})

test('os avisos de antes seguem iguais: pedido, "terminou" e o aviso de pedido com Permitir/Negar não mudaram com o nível 2', async () => {
  const root = loadSw({ notes: [note()] })
  await root.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: 'proj', id: 'perm-1' }) } })
  assert.equal(root.shown.at(-1).title, 'Avell · Claude precisa de você')
  assert.deepEqual(root.shown.at(-1).actions.map((a) => a.action), ['allow', 'deny'])
  await root.run('push', { data: { json: () => ({ t: 'done', p: 'proj' }) } })
  assert.equal(root.shown.at(-1).title, 'Avell · Claude terminou')
  await root.run('push', { data: { json: () => ({ t: 'desconhecido' }) } })
  assert.equal(root.shown.at(-1).body, 'Um pedido esperando você', 'SW novo ainda trata o tipo desconhecido como o antigo tratava')
})

// ---------- lógica do cartão ----------

test('parsePushInfo, deliveredText e os textos do teste (todo código da ponte tem uma frase em português)', () => {
  assert.deepEqual(logic.parsePushInfo({ state: 'on', level: 2, lastOkAt: '2026-12-29T12:00:00.000Z' }), { state: 'on', level: 2, lastOkAt: Date.UTC(2026, 11, 29, 12) })
  assert.deepEqual(logic.parsePushInfo({ state: 'lost', level: 7, lastOkAt: null }), { state: 'lost', level: 7, lastOkAt: null })
  assert.equal(logic.parsePushInfo({ state: 'off', level: 'x', lastOkAt: 'não é data' }).level, 1)
  assert.equal(logic.parsePushInfo({ state: 'off', level: 1, lastOkAt: 'não é data' }).lastOkAt, null)
  for (const bad of [null, 'x', 5, {}, { state: 'talvez' }]) assert.equal(logic.parsePushInfo(bad), null)
  const t0 = Date.UTC(2026, 11, 29, 12)
  assert.equal(logic.deliveredText(null, t0), 'Nenhum aviso entregue ainda.')
  assert.equal(logic.deliveredText(t0 - 20_000, t0), 'Última entrega há instantes.')
  assert.equal(logic.deliveredText(t0 + 60_000, t0), 'Última entrega há instantes.', 'hora no futuro vale agora')
  assert.equal(logic.deliveredText(t0 - 5 * 60_000, t0), 'Última entrega há 5 min.')
  assert.equal(logic.deliveredText(t0 - 3 * 3600_000, t0), 'Última entrega há 3 h.')
  assert.equal(logic.deliveredText(t0 - 50 * 3600_000, t0), 'Última entrega há 2 d.')

  const cases = [
    [200, undefined, 'sent'], [404, 'sem-inscricao', 'none'], [404, 'nao-achado', 'old-bridge'], [404, undefined, 'old-bridge'], [409, 'app-antigo', 'old-app'],
    [410, 'perdida', 'lost'], [429, 'espere', 'wait'], [502, 'envio', 'send'], [401, 'token', 'revoked'], [0, undefined, 'network'], [500, undefined, 'server'], [503, 'iniciando', 'server'],
  ]
  for (const [status, code, kind] of cases) assert.equal(logic.pushTestKind(status, code), kind, `${status} ${code}`)
  assert.equal(logic.PUSH_TEST_TEXT.sent, 'Mandei. Deve chegar em alguns segundos.')
  assert.equal(logic.PUSH_TEST_TEXT.lost, 'O Google encerrou a inscrição. Ligando de novo…')
  assert.equal(logic.PUSH_TEST_TEXT['old-bridge'], 'Atualize o notch no PC para testar.')
  assert.equal(logic.PUSH_TEST_TEXT['old-app'], 'Feche e abra o app uma vez para testar.')
  for (const kind of new Set(cases.map((c) => c[2]))) assert.ok(logic.PUSH_TEST_TEXT[kind].length > 10, kind)
})

// ---------- wantPush e noticeText guardados no celular ----------

const tailnet = (extra = {}) => ({ id: 'abcd1234', kind: 'tailnet', host: 'avell.tail1234.ts.net', label: 'Avell', pcName: 'Avell', token: TOKEN, deviceId: '', deviceName: '', addedAt: '', ...extra })

test('painel: wantPush e noticeText sobrevivem à leitura (só booleano); sem eles o note é o de sempre', () => {
  const read = (extra) => store.parsePanel(JSON.stringify({ v: 1, notes: [tailnet(extra)] }))[0]
  const plain = read({})
  assert.ok(!('wantPush' in plain) && !('noticeText' in plain), 'campo ausente continua ausente (ausente = ainda não decidido / ligado)')
  assert.equal(read({ wantPush: true }).wantPush, true)
  assert.equal(read({ wantPush: false }).wantPush, false)
  assert.equal(read({ noticeText: false }).noticeText, false)
  const junk = read({ wantPush: 'sim', noticeText: 1 })
  assert.ok(!('wantPush' in junk) && !('noticeText' in junk), 'o que não é booleano é descartado')
  // ida e volta pelo localStorage
  const memory = new Map()
  const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) }
  store.savePanel(storage, [tailnet({ wantPush: false, noticeText: false })])
  const again = store.loadPanel(storage, 'avell.tail1234.ts.net')[0]
  assert.equal(again.wantPush, false)
  assert.equal(again.noticeText, false)
})

test('setWantPush muda só o note pedido e só quando muda; parear de novo no mesmo endereço guarda o wantPush', () => {
  const a = tailnet({ id: 'aaaaaaaa', host: 'a.tail1234.ts.net' })
  const b = tailnet({ id: 'bbbbbbbb', host: 'b.tail1234.ts.net', wantPush: true })
  const after = store.setWantPush([a, b], 'aaaaaaaa', true)
  assert.equal(after[0].wantPush, true)
  assert.equal(after[1], b, 'o outro note nem é copiado')
  assert.equal(store.setWantPush(after, 'bbbbbbbb', false)[1].wantPush, false)
  assert.equal(store.setWantPush([{ id: 'ooooooo1', kind: 'offline', label: 'x', addedAt: '' }], 'ooooooo1', true)[0].wantPush, undefined, 'note sem Tailscale não tem avisos')
  const repaired = store.addTailnetNote([b], { host: b.host, token: 'N'.repeat(30), pcName: 'Avell', deviceId: '', deviceName: '' })
  assert.equal(repaired.ok && repaired.notes[0].wantPush, true, 'conectar de novo mantém o que o aparelho decidiu')
})

test('registro do service worker: wantPush e noticeText só entram quando existem (o registro de antes não muda)', () => {
  const plain = swNotes.swNotes([tailnet()])
  assert.deepEqual(plain, [{ id: 'abcd1234', host: 'avell.tail1234.ts.net', label: 'Avell', token: TOKEN }])
  assert.deepEqual(swNotes.swNotes([tailnet({ wantPush: false, noticeText: false })]), [{ id: 'abcd1234', host: 'avell.tail1234.ts.net', label: 'Avell', token: TOKEN, wantPush: false, noticeText: false }])
  assert.deepEqual(swNotes.swNotes([{ id: 'ooooooo1', kind: 'offline', label: 'x', addedAt: '' }]), [])
})

// ---------- sincronização ao abrir ----------

/** Navegador e ponte de mentira para o panel-push.ts de verdade. `world` guarda o que aconteceu */
function installBrowser({ permission = 'granted', sub = null, level = 2, bridge = {} } = {}) {
  const world = { permission, sub, subscribed: [], unsubscribed: 0, asked: 0, fetched: [], bodies: [], bridge: { status: { state: 'off', level: 1, lastOkAt: null }, keyOk: true, ...bridge } }
  let n = 0
  const mkSub = (key) => {
    n += 1
    const s = fakeSub(`SUB${n}`, key)
    s.unsubscribe = async () => { world.unsubscribed++; if (world.sub === s) world.sub = null; return true }
    return s
  }
  if (sub) world.sub = mkSub(Buffer.from(VAPID, 'base64url')) // inscrição que já usa a chave da ponte
  const reg = {
    active: { postMessage: (data, ports) => { if (data.t === 'level') ports[0].postMessage({ level }) } },
    pushManager: {
      getSubscription: async () => world.sub,
      subscribe: async (opts) => { world.subscribed.push(opts); world.sub = mkSub(opts.applicationServerKey.buffer); return world.sub },
    },
  }
  const original = { window: globalThis.window, navigator: globalThis.navigator, Notification: globalThis.Notification, fetch: globalThis.fetch }
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  set('window', { location: { host: HOST, href: `http://${HOST}/` }, setTimeout, clearTimeout, PushManager: class {}, Notification: null })
  set('navigator', { serviceWorker: { getRegistration: async () => reg, ready: Promise.resolve(reg), register: async () => reg } })
  const NotificationFake = { requestPermission: async () => { world.asked++; return world.permission === 'granted' ? 'granted' : 'denied' } }
  Object.defineProperty(NotificationFake, 'permission', { get: () => world.permission })
  set('Notification', NotificationFake)
  set('fetch', async (url, init = {}) => {
    const path = new URL(url).pathname
    world.fetched.push(`${init.method || 'GET'} ${path}`)
    if (path === '/api/push/key') return world.bridge.keyOk ? json({ key: VAPID }) : new Response('x', { status: 503 })
    if (path === '/api/push/status') return json(world.bridge.status)
    if (path === '/api/push/subscribe') {
      if (init.method === 'POST') world.bodies.push(JSON.parse(init.body))
      return json({ ok: true })
    }
    return json({}, 404)
  })
  return { world, restore: () => { for (const [k, v] of Object.entries(original)) set(k, v) } }
}
const syncNote = (extra = {}) => ({ id: NOTE_ID, host: HOST, token: TOKEN, ...extra })

test('sincronização: sem permissão concedida não faz nada e nunca pede permissão (nem para quem quer avisos)', async () => {
  for (const permission of ['default', 'denied']) {
    const { world, restore } = installBrowser({ permission })
    try {
      const result = await pushLib.syncPush(syncNote({ wantPush: true }))
      assert.deepEqual(result, { wantPush: true, sent: false })
      assert.equal(world.asked, 0, 'não pediu permissão')
      assert.equal(world.subscribed.length, 0)
      assert.deepEqual(world.fetched, [])
    } finally {
      restore()
    }
  }
})

test('sincronização: wantPush ausente migra quem já tem inscrição; quem nunca ligou fica como está', async () => {
  const withSub = installBrowser({ sub: true })
  try {
    const result = await pushLib.syncPush(syncNote())
    assert.deepEqual(result, { wantPush: true, sent: true })
    assert.equal(withSub.world.bodies.length, 1)
    assert.equal(withSub.world.bodies[0].v, 2, 'entrega a inscrição com o nível do service worker')
  } finally {
    withSub.restore()
  }
  const never = installBrowser({ sub: false })
  try {
    const result = await pushLib.syncPush(syncNote())
    assert.deepEqual(result, { wantPush: undefined, sent: false })
    assert.equal(never.world.subscribed.length, 0, 'nunca ligou: não cria inscrição')
    assert.deepEqual(never.world.fetched, [])
  } finally {
    never.restore()
  }
})

test('sincronização: quem quer avisos e perdeu a inscrição ganha outra; quem desligou não é religado ao abrir', async () => {
  const lost = installBrowser({ sub: false })
  try {
    const result = await pushLib.syncPush(syncNote({ wantPush: true }))
    assert.deepEqual(result, { wantPush: true, sent: true })
    assert.equal(lost.world.subscribed.length, 1)
    assert.deepEqual(Buffer.from(lost.world.subscribed[0].applicationServerKey), Buffer.from(VAPID, 'base64url'))
    assert.equal(lost.world.bodies.length, 1)
  } finally {
    lost.restore()
  }
  // Desligar: a inscrição sai daqui e da ponte; ao abrir, wantPush false não recria nada
  const off = installBrowser({ sub: true })
  try {
    await pushLib.disablePush(syncNote())
    assert.equal(off.world.sub, null)
    assert.ok(off.world.fetched.includes('DELETE /api/push/subscribe'))
    off.world.fetched.length = 0
    const result = await pushLib.syncPush(syncNote({ wantPush: false }))
    assert.deepEqual(result, { wantPush: false, sent: false })
    assert.equal(off.world.subscribed.length, 0)
    assert.deepEqual(off.world.fetched, [])
  } finally {
    off.restore()
  }
})

test('sincronização: a ponte diz "lost" (o Google encerrou): a inscrição velha sai e entra outra; ponte sem a rota segue como antes', async () => {
  const lost = installBrowser({ sub: true, bridge: { status: { state: 'lost', level: 2, lastOkAt: null } } })
  try {
    const first = lost.world.sub.endpoint
    const result = await pushLib.syncPush(syncNote({ wantPush: true }))
    assert.equal(result.sent, true)
    assert.equal(lost.world.unsubscribed, 1, 'a morta saiu')
    assert.equal(lost.world.subscribed.length, 1)
    assert.notEqual(lost.world.bodies[0].endpoint, first, 'a ponte recebe o endereço novo')
  } finally {
    lost.restore()
  }
  const fine = installBrowser({ sub: true })
  try {
    await pushLib.syncPush(syncNote({ wantPush: true }))
    assert.equal(fine.world.unsubscribed, 0, 'inscrição boa não é trocada à toa')
    assert.equal(fine.world.subscribed.length, 0)
    assert.equal(fine.world.bodies.length, 1, 'mas é entregue de novo à ponte')
  } finally {
    fine.restore()
  }
  const noKey = installBrowser({ sub: false, bridge: { keyOk: false } })
  try {
    assert.deepEqual(await pushLib.syncPush(syncNote({ wantPush: true })), { wantPush: true, sent: false })
    assert.equal(noKey.world.subscribed.length, 0, 'ponte fora do ar: nada é criado')
  } finally {
    noKey.restore()
  }
})

test('"Ativar avisos" sem permissão: pede (é um toque) e, negado, não cria inscrição; com ela entrega o nível do service worker', async () => {
  const denied = installBrowser({ permission: 'default' })
  try {
    assert.deepEqual(await pushLib.enablePush(syncNote()), { ok: false, reason: 'denied' })
    assert.equal(denied.world.asked, 1)
    assert.equal(denied.world.subscribed.length, 0)
  } finally {
    denied.restore()
  }
  const granted = installBrowser({ level: 1 })
  try {
    assert.deepEqual(await pushLib.enablePush(syncNote()), { ok: true })
    assert.equal(granted.world.bodies[0].v, 1, 'service worker antigo declara nível 1')
  } finally {
    granted.restore()
  }
})

test('syncAllPush: um note por vez, em ordem; a falha de um não para os outros; só avisa quando a decisão muda', async () => {
  const order = []
  const wants = []
  const notes = [{ id: 'a', host: 'h1', token: 't', wantPush: undefined }, { id: 'b', host: 'h2', token: 't', wantPush: true }, { id: 'c', host: 'h3', token: 't', wantPush: false }, { id: 'd', host: 'h4', token: 't' }]
  let running = 0
  let maxRunning = 0
  const sync = async (n) => {
    running++
    maxRunning = Math.max(maxRunning, running)
    order.push(n.id)
    await flush()
    running--
    if (n.id === 'b') throw new Error('falhou')
    return n.id === 'a' ? { wantPush: true, sent: true } : n.id === 'c' ? { wantPush: false, sent: false } : { wantPush: undefined, sent: false }
  }
  let pauses = 0
  await pushLib.syncAllPush(notes, (id, want) => wants.push([id, want]), sync, async () => void pauses++)
  assert.deepEqual(order, ['a', 'b', 'c', 'd'])
  assert.equal(maxRunning, 1, 'um por vez')
  assert.deepEqual(wants, [['a', true]], 'só a migração do "a" muda a decisão')
  assert.equal(pauses, 4, 'cede a vez à tela entre os notes')
  assert.equal(pushLib.syncDue(null, 1000), true)
  assert.equal(pushLib.syncDue(1000, 1000 + 3_600_000), false, 'exatamente 1 h ainda não')
  assert.equal(pushLib.syncDue(1000, 1000 + 3_600_001), true)
})

// ---------- registros ./n/<id>/ ----------

test('voltar à tela chama update() também nos registros dos outros notes (./n/<id>/), e só neles', async () => {
  const updated = []
  const reg = (scope) => ({ scope, update: async () => void updated.push(scope) })
  const root = reg('https://avell.tail1234.ts.net/')
  const nav = {
    serviceWorker: {
      getRegistrations: async () => [root, reg('https://avell.tail1234.ts.net/n/abcd1234/'), reg('https://avell.tail1234.ts.net/n/zz/'), reg('https://outra.tail1234.ts.net/n/abcd1234/'), reg('https://avell.tail1234.ts.net/outra/')],
    },
  }
  swUpdate.updateNoteWorkers(nav, root)
  await flush()
  await flush()
  assert.deepEqual(updated, ['https://avell.tail1234.ts.net/n/abcd1234/'])
  // navegador sem getRegistrations: não estoura
  swUpdate.updateNoteWorkers({ serviceWorker: {} }, root)
  // registerShell liga isso à volta da tela
  const handlers = {}
  const doc = { visibilityState: 'visible', addEventListener: (type, fn) => (handlers[type] = fn) }
  const calls = []
  const nav2 = {
    serviceWorker: {
      controller: null,
      addEventListener() {},
      register: async () => ({ scope: 'https://avell.tail1234.ts.net/', update: async () => void calls.push('raiz') }),
      getRegistrations: async () => [reg('https://avell.tail1234.ts.net/n/abcd1234/')],
    },
  }
  updated.length = 0
  swUpdate.registerShell(nav2, doc, () => {})
  await flush()
  await flush()
  handlers.visibilitychange()
  await flush()
  await flush()
  assert.deepEqual(calls, ['raiz'])
  assert.deepEqual(updated, ['https://avell.tail1234.ts.net/n/abcd1234/'])
})
