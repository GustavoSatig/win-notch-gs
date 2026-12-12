// Celular › Mandar link e arquivo (parte 1): o Compartilhar do Android. Link dentro do `text`, escolha de note só com o que responde, registro vencido,
// limites de arquivo, o service worker (POST ./compartilhar -> IndexedDB -> 303) e o cartão do PC (parse da lista, link primeiro, arquivo 5 s).
// Rodar (em notch2/ui): node --test tools/testes/compartilhar.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

globalThis.window = globalThis.window ?? {}
const share = await import('../../src/phone/share-logic.ts')
const inbox = await import('../../src/lib/phone-inbox.ts')
const surface = await import('../../src/lib/surface.ts')

test('link dentro do text (o Android manda assim): vira link; texto comum continua texto', () => {
  assert.equal(share.extractLink({ url: 'https://youtu.be/abc' }), 'https://youtu.be/abc')
  assert.equal(share.extractLink({ text: 'https://youtu.be/abc?t=1' }), 'https://youtu.be/abc?t=1')
  assert.equal(share.extractLink({ title: 'Vídeo legal', text: 'Vídeo legal\nhttps://youtu.be/abc' }), 'https://youtu.be/abc')
  assert.equal(share.extractLink({ text: 'olha isso https://a.com/x' }), 'https://a.com/x')
  assert.equal(share.extractLink({ text: 'dois https://a.com/1 e https://a.com/2' }), null, 'dois endereços = texto')
  assert.equal(share.extractLink({ text: 'só um texto qualquer' }), null)
  for (const ruim of ['javascript:alert(1)', 'file:///C:/x', 'ms-settings:display', 'http://u:p@a.com/', 'https://a.com/' + 'b'.repeat(2050)]) assert.equal(share.extractLink({ url: ruim }), null, ruim.slice(0, 20))
})

test('planShare: arquivo > link > texto; 5 arquivos, 100 MB cada, o resto fica de fora', () => {
  const f = (name, size = 10) => ({ name, size, type: '' })
  assert.deepEqual(share.planShare({ title: '', text: '', url: 'https://a.com/', files: [] }), { kind: 'link', url: 'https://a.com/' })
  assert.deepEqual(share.planShare({ title: '', text: 'oi', url: '', files: [] }), { kind: 'text', text: 'oi' })
  assert.deepEqual(share.planShare({ title: 'só título', text: '', url: '', files: [] }), { kind: 'text', text: 'só título' })
  assert.deepEqual(share.planShare({ title: '', text: '  ', url: '', files: [] }), { kind: 'empty' })
  const files = Array.from({ length: 7 }, (_, i) => f(`f${i}.jpg`))
  const plan = share.planShare({ title: '', text: 'https://a.com/', url: '', files })
  assert.deepEqual([plan.kind, plan.files, plan.extra], ['files', [0, 1, 2, 3, 4], 2], 'arquivo vence o link e só 5 vão')
  const big = share.planShare({ title: '', text: '', url: '', files: [f('grande.mp4', share.MAX_FILE_BYTES + 1), f('ok.jpg', share.MAX_FILE_BYTES)] })
  assert.deepEqual([big.files, big.tooBig], [[1], ['grande.mp4']])
  assert.deepEqual(share.planShare({ title: '', text: '', url: '', files: [f('g.mp4', share.MAX_FILE_BYTES + 1)] }).files, [])
})

test('registro vencido: 30 min; relógio no futuro também não vale', () => {
  const now = 1_000_000_000
  assert.equal(share.pendingExpired(now - 5 * 60_000, now), false)
  assert.equal(share.pendingExpired(now - 31 * 60_000, now), true)
  assert.equal(share.pendingExpired(now + 10 * 60_000, now), true)
  assert.equal(share.pendingExpired(Number.NaN, now), true)
})

test('escolha de note: só os que responderam ok (e que têm conexão)', () => {
  const tail = (id) => ({ id, kind: 'tailnet', host: `${id}.t.ts.net`, label: id, pcName: id, token: 't', deviceId: '', deviceName: '', addedAt: '' })
  const notes = [tail('aaaaaa'), tail('bbbbbb'), { id: 'cccccc', kind: 'offline', label: 'x', addedAt: '' }, tail('dddddd')]
  const chosen = share.choosableNotes(notes, { aaaaaa: 'ok', bbbbbb: 'network', cccccc: 'ok', dddddd: undefined })
  assert.deepEqual(chosen.map((n) => n.id), ['aaaaaa'])
})

test('erros em palavras: jogo, fechado, espaço, grande; nada de corpo cru', () => {
  assert.equal(share.shareErrorKind(409, 'jogo'), 'jogo')
  assert.equal(share.shareErrorKind(409, 'espaco'), 'espaco')
  assert.equal(share.shareErrorKind(413, 'grande'), 'grande')
  assert.equal(share.shareErrorKind(0, undefined), 'rede')
  assert.equal(share.shareErrorKind(404, 'nao-achado'), 'antigo')
  assert.equal(share.shareErrorKind(500, 'qualquer coisa'), 'falhou')
  for (const kind of Object.keys(share.SHARE_ERROR_TEXT)) assert.ok(share.SHARE_ERROR_TEXT[kind].length > 10, kind)
  assert.match(share.SHARE_ERROR_TEXT.jogo, /O PC está em jogo/)
})

/** IndexedDB falso: só o que o sw.js usa (open + createObjectStore + transaction.put) */
function fakeIndexedDB() {
  const data = new Map()
  let created = false
  return {
    data,
    open() {
      const request = {}
      queueMicrotask(() => {
        const db = {
          createObjectStore: () => (created = true),
          close() {},
          transaction: () => {
            const tx = { objectStore: () => ({ put: (value, key) => data.set(key, value) }) }
            queueMicrotask(() => tx.oncomplete?.())
            return tx
          },
        }
        request.result = db
        if (!created) request.onupgradeneeded?.()
        request.onsuccess?.()
      })
      return request
    },
  }
}

function loadSw(scope, extra = {}) {
  const source = fs.readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
  const handlers = {}
  const self = { addEventListener: (type, fn) => (handlers[type] = fn), skipWaiting() {}, clients: { claim() {}, matchAll: async () => [], openWindow: async () => {} }, registration: { scope, showNotification: async () => {} }, ...extra }
  new Function('self', 'indexedDB', 'Response', 'File', 'Headers', source)(self, extra.indexedDB, extra.Response ?? Response, extra.File ?? File, Headers)
  return { handlers }
}

test('service worker: só POST ./compartilhar passa; guarda no IndexedDB e responde 303 para a página', async () => {
  const idb = fakeIndexedDB()
  const { handlers } = loadSw('https://maquina.falsa.ts.net/', { indexedDB: idb })
  const body = new FormData()
  body.set('title', 'Vídeo')
  body.set('text', 'https://youtu.be/abc')
  body.append('files', new File(['abc'], 'foto.jpg', { type: 'image/jpeg' }))
  const request = new Request('https://maquina.falsa.ts.net/compartilhar', { method: 'POST', body })
  let answered
  handlers.fetch({ request, respondWith: (p) => (answered = p) })
  const res = await answered
  assert.equal(res.status, 303)
  assert.equal(res.headers.get('location'), 'https://maquina.falsa.ts.net/#compartilhar')
  const record = idb.data.get('one')
  assert.equal(record.title, 'Vídeo')
  assert.equal(record.text, 'https://youtu.be/abc')
  assert.equal(record.files.length, 1)
  assert.equal(record.files[0].name, 'foto.jpg')
  assert.ok(Number.isFinite(record.at))
  // outros POST (e o /api) continuam fora do service worker
  for (const [url, method] of [['https://maquina.falsa.ts.net/api/inbox/link', 'POST'], ['https://maquina.falsa.ts.net/outra', 'POST'], ['https://maquina.falsa.ts.net/compartilhar', 'GET']]) {
    let taken = false
    handlers.fetch({ request: new Request(url, { method, body: method === 'POST' ? 'x' : undefined }), respondWith: () => (taken = true) })
    assert.equal(taken, false, `${method} ${url}`)
  }
})

test('service worker: falha ao guardar = 303 para #compartilhar=erro; registro de outro note (./n/<id>/) não recebe', async () => {
  const broken = { open: () => { const r = {}; queueMicrotask(() => r.onerror?.()); return Object.assign(r, { error: new Error('x') }) } }
  const { handlers } = loadSw('https://maquina.falsa.ts.net/', { indexedDB: broken })
  const request = new Request('https://maquina.falsa.ts.net/compartilhar', { method: 'POST', body: new FormData() })
  let answered
  handlers.fetch({ request, respondWith: (p) => (answered = p) })
  assert.equal((await answered).headers.get('location'), 'https://maquina.falsa.ts.net/#compartilhar=erro')
  const other = loadSw('https://maquina.falsa.ts.net/n/abcdef12/', { indexedDB: fakeIndexedDB() })
  let taken = false
  other.handlers.fetch({ request: new Request('https://maquina.falsa.ts.net/n/abcdef12/compartilhar', { method: 'POST', body: new FormData() }), respondWith: () => (taken = true) })
  assert.equal(taken, false)
})

test('manifesto: share_target aponta para ./compartilhar com title, text, url e files', () => {
  const manifest = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../phone-public/manifest.webmanifest', import.meta.url)), 'utf8'))
  assert.deepEqual(manifest.share_target, { action: './compartilhar', method: 'POST', enctype: 'multipart/form-data', params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'files', accept: ['*/*'] }] } })
})

// ---------- o PC ----------

test('parsePhoneInbox: só item bem formado; link só http(s)', () => {
  const items = inbox.parsePhoneInbox({
    items: [
      { id: 'aaaaaaaaaaaaaaaa', kind: 'link', at: 5, host: 'exemplo.com', url: 'https://exemplo.com/x', state: 'asking' },
      { id: 'bbbbbbbbbbbbbbbb', kind: 'link', at: 5, host: 'x', url: 'javascript:alert(1)', state: 'asking' },
      { id: 'cccccccccccccccc', kind: 'file', at: 6, name: 'foto\n.jpg', size: 2048, risky: false, state: 'saved' },
      { id: 'x', kind: 'file', state: 'saved' },
      { id: 'dddddddddddddddd', kind: 'file', state: 'estranho' },
      null,
    ],
  })
  assert.deepEqual(items.map((i) => i.id), ['aaaaaaaaaaaaaaaa', 'cccccccccccccccc'])
  assert.equal(items[1].name, 'foto .jpg')
  assert.deepEqual(inbox.parsePhoneInbox({ items: 'x' }), [])
})

test('cartão: link esperando vence; arquivo dura 5 s desde que a interface viu; fechar some', () => {
  const link = { id: 'aaaaaaaaaaaaaaaa', kind: 'link', at: 1, host: 'a.com', url: 'https://a.com/', state: 'asking' }
  const file = { id: 'cccccccccccccccc', kind: 'file', at: 2, name: 'foto.jpg', size: 10, risky: false, state: 'saved' }
  const seen = new Map([[`${file.id}|saved`, 1000]])
  assert.equal(inbox.inboxCard([file, link], new Set(), seen, 1100).id, link.id, 'link primeiro')
  assert.equal(inbox.inboxCard([file], new Set(), seen, 1100).id, file.id)
  assert.equal(inbox.inboxCard([file], new Set(), seen, 1000 + inbox.INBOX_FILE_CARD_MS), null, '5 s depois some')
  assert.equal(inbox.inboxCard([file], new Set([file.id]), seen, 1100), null, 'fechado')
  assert.equal(inbox.inboxCard([{ ...link, state: 'dismissed' }], new Set(), new Map(), 1), null, 'link respondido não volta')
  assert.equal(inbox.inboxCard([{ ...file, state: 'receiving' }], new Set(), new Map([[`${file.id}|receiving`, 1000]]), 1100), null, 'recebendo ainda não é cartão')
})

test('textos do cartão: programa ou script guardado sem abrir; tamanho em MB', () => {
  assert.equal(inbox.formatBytes(2_200_000), '2,1 MB')
  assert.equal(inbox.formatBytes(340 * 1024), '340 KB')
  const risky = inbox.fileCardText({ id: 'x', kind: 'file', at: 0, name: 'a.bat', size: 5, risky: true, state: 'saved' })
  assert.equal(risky.sub, 'Programa ou script: guardado sem abrir')
  assert.equal(inbox.fileCardText({ id: 'x', kind: 'file', at: 0, name: 'foto.jpg', size: 2_200_000, risky: false, state: 'saved' }).title, 'Chegou do celular: foto.jpg')
  assert.equal(inbox.LINK_HEADLINE, 'Abrir link do celular?')
})

test('superfície: o cartão do celular fica abaixo dos pedidos do Claude e acima de "terminou", nos dois modos', () => {
  const base = {
    layout: 'notch', variant: { notch: 'neko', dock: 'neko' }, floating: false, dragging: false, game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
    open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, appPeek: false, request: 'none', done: 'none', meeting: false, sent: false, focusDone: false, keyOsd: false,
    battery: false, usage: false, summary: false, printer: false, remotePower: false, screenView: false, screenCard: false, phoneInbox: false,
  }
  for (const layout of ['notch', 'dock']) {
    const s = (over) => surface.resolveSurface({ ...base, layout, ...over })
    assert.equal(s({ phoneInbox: true }).card, 'phoneInbox', layout)
    assert.equal(s({ phoneInbox: true, request: 'permission' }).card, 'permission', 'pedido do Claude vence')
    assert.equal(s({ phoneInbox: true, done: 'next' }).card, 'phoneInbox', 'vence "terminou"')
    assert.equal(s({ phoneInbox: true, open: true }).card, 'panel', 'painel aberto vence')
    assert.equal(s({ phoneInbox: true, meeting: true }).card, 'phoneInbox')
  }
  assert.ok(surface.SELF_CARDS.includes('phoneInbox'), 'botões só respondem depois do tempo de armar')
})
