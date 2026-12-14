// Celular › Mandar link e arquivo (parte 2 de 2): do PC para o celular. Textos e parse do arquivo no PC (lib/phone-transfer.ts), a regra de soltar arquivo na
// pílula/dock (lib/file-drop.ts), o transporte que leva o arquivo ao host (lib/transport.ts), a lógica pura da PWA (phone/download-logic.ts), as chamadas
// da PWA à ponte (phone-api.ts), o push { t: 'file' } do service worker e o que o código nunca faz com o arquivo, o nome e o caminho.
// Rodar (em notch2/ui): node --test tools/testes/envio-arquivo.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const transfer = await import('../../src/lib/phone-transfer.ts')
const drop = await import('../../src/lib/file-drop.ts')
const logic = await import('../../src/phone/phone-logic.ts')
const dl = await import('../../src/phone/download-logic.ts')
const { MIRROR_KIND, RELAY_KIND } = await import('../../src/lib/remote.ts')

const ID = '0123456789abcdef0123456789abcdef'
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const code = (rel) => read(rel).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')

// ---------- PC: o que o host manda (phoneTransfer com out.kind 'file') ----------

test('phoneTransfer: o arquivo chega com estado, nome e tamanho; o texto continua igual', () => {
  const out = { kind: 'file', state: 'waiting', name: 'relatorio.pdf', size: 1_572_864 }
  assert.deepEqual(transfer.parseTransferMessage({ out, inbox: [] }).out, out)
  assert.deepEqual(transfer.parseTransferMessage({ out: { kind: 'file', state: 'downloading', name: 'a.zip', size: 10, by: 'Xiaomi' } }).out, { kind: 'file', state: 'downloading', name: 'a.zip', size: 10, by: 'Xiaomi' })
  assert.deepEqual(transfer.parseTransferMessage({ out: { kind: 'file', state: 'refused', reason: 'protegido', name: '', size: 0 } }).out, { kind: 'file', state: 'refused', reason: 'protegido', size: 0 })
  // sem "kind", o que vier é texto (como antes)
  assert.deepEqual(transfer.parseTransferMessage({ out: { state: 'taken', by: 'X' } }).out, { kind: 'clip', state: 'taken', by: 'X' })
  // cada lado só tem os seus estados: texto não "baixa" nem "cancela"; arquivo não "lê"
  assert.equal(transfer.parseTransferMessage({ out: { kind: 'clip', state: 'downloading' } }).out, null)
  assert.equal(transfer.parseTransferMessage({ out: { kind: 'clip', state: 'canceled' } }).out, null)
  assert.equal(transfer.parseTransferMessage({ out: { kind: 'file', state: 'reading' } }).out, null)
  // tamanho fora do limite, quebrado ou negativo não entra; nome longo é cortado
  for (const size of [-1, 'x', NaN, Infinity, transfer.FILE_MAX + 1]) assert.equal(transfer.parseTransferMessage({ out: { kind: 'file', state: 'waiting', name: 'a', size } }).out.size, undefined, String(size))
  assert.equal(transfer.parseTransferMessage({ out: { kind: 'file', state: 'waiting', name: 'n'.repeat(500), size: 1 } }).out.name.length, 120)
  assert.equal(transfer.FILE_MAX, 100 * 1024 * 1024)
})

test('phoneTransfer: o parse nunca deixa passar um caminho (a interface só conhece o nome)', () => {
  const info = transfer.parseTransferMessage({ out: { kind: 'file', state: 'waiting', name: 'a.pdf', size: 5, path: 'C:\\SEGREDO-PASTA\\a.pdf', fullPath: 'C:\\SEGREDO-PASTA\\a.pdf' }, path: 'C:\\SEGREDO-PASTA' })
  assert.ok(!JSON.stringify(info).includes('SEGREDO'))
})

test('textos do arquivo: tamanho, rótulo e linha de estado de cada estado, mais as recusas', () => {
  assert.equal(transfer.sizeText(0), '0 B')
  assert.equal(transfer.sizeText(850), '850 B')
  assert.equal(transfer.sizeText(12 * 1024), '12 KB')
  assert.equal(transfer.sizeText(1.5 * 1024 * 1024), '1,5 MB')
  assert.equal(transfer.sizeText(100 * 1024 * 1024), '100 MB')
  assert.equal(transfer.fileLabel({ name: 'relatorio.pdf', size: 1.5 * 1024 * 1024 }), 'relatorio.pdf (1,5 MB)')
  assert.equal(transfer.fileLabel({ name: 'a'.repeat(60) + '.pdf', size: 1024 }, 20), 'a'.repeat(15) + '….pdf (1 KB)')
  assert.equal(transfer.fileLabel({}), 'arquivo')
  const f = (out, age) => transfer.fileLine({ kind: 'file', name: 'a.pdf', size: 2048, ...out }, age)
  assert.deepEqual(transfer.fileLine(null), { text: transfer.FILE_IDLE_LINE, tone: 'idle' })
  assert.deepEqual(transfer.fileLine({ kind: 'clip', state: 'waiting' }), { text: transfer.FILE_IDLE_LINE, tone: 'idle' }, 'o texto não mexe na linha do arquivo')
  assert.deepEqual(f({ state: 'waiting' }), { text: 'Esperando o celular baixar a.pdf (2 KB)', tone: 'busy' })
  assert.deepEqual(f({ state: 'downloading', by: 'Xiaomi' }), { text: 'Xiaomi está baixando a.pdf (2 KB)', tone: 'busy' })
  assert.deepEqual(f({ state: 'taken', by: 'Xiaomi' }, 1000), { text: 'Xiaomi baixou a.pdf (2 KB)', tone: 'ok' })
  assert.deepEqual(f({ state: 'expired' }, 1000), { text: 'Venceu (10 min). Mande de novo se ainda precisar.', tone: 'warn' })
  assert.deepEqual(f({ state: 'canceled' }, 1000), { text: 'Cancelado. O link foi apagado.', tone: 'warn' })
  // baixado e venceu voltam ao repouso depois de 10 min; cancelado e recusa depois de 6 s; esperando e baixando não envelhecem
  assert.equal(f({ state: 'taken' }, transfer.OUT_STALE_MS + 1).tone, 'idle')
  assert.equal(f({ state: 'expired' }, transfer.OUT_STALE_MS + 1).tone, 'idle')
  assert.equal(f({ state: 'canceled' }, transfer.REFUSED_SHOW_MS + 1).tone, 'idle')
  assert.equal(f({ state: 'refused', reason: 'pasta' }, transfer.REFUSED_SHOW_MS + 1).tone, 'idle')
  assert.equal(f({ state: 'waiting' }, 999_999_999).tone, 'busy')
  assert.equal(f({ state: 'downloading' }, 999_999_999).tone, 'busy')
})

test('recusas do arquivo: cada motivo tem texto, "grande" fala de 100 MB e o texto da área não é trocado', () => {
  const f = (reason) => transfer.fileLine({ kind: 'file', state: 'refused', reason, name: 'a', size: 1 }, 0)
  assert.equal(f('grande').text, 'O arquivo passa de 100 MB. Não mandei.')
  for (const reason of ['pasta', 'link', 'protegido', 'sem-leitura', 'sem-aparelho', 'desligada', 'ocupado']) {
    const line = f(reason)
    assert.equal(line.tone, 'warn', reason)
    assert.equal(line.text, transfer.REFUSAL_TEXT[reason], reason)
    assert.ok(line.text.length > 10 && line.text.length < 70, reason)
  }
  assert.equal(transfer.fileLine({ kind: 'file', state: 'refused' }, 0).text, 'Não mandei.')
  // o texto copiado continua dizendo "20 000 caracteres" para o mesmo motivo
  assert.equal(transfer.outLine({ kind: 'clip', state: 'refused', reason: 'grande' }, 0).text, 'O texto tem mais de 20 000 caracteres. Não mandei.')
})

test('a linha do texto ignora o arquivo (e o botão de cancelar só existe com o arquivo esperando)', () => {
  assert.deepEqual(transfer.outLine({ kind: 'file', state: 'waiting', name: 'a', size: 1 }), { text: transfer.IDLE_LINE, tone: 'idle' })
  assert.equal(transfer.fileActive({ kind: 'file', state: 'waiting' }), true)
  assert.equal(transfer.fileActive({ kind: 'file', state: 'downloading' }), true)
  for (const state of ['taken', 'expired', 'canceled', 'refused']) assert.equal(transfer.fileActive({ kind: 'file', state }), false, state)
  assert.equal(transfer.fileActive({ kind: 'clip', state: 'waiting' }), false)
  assert.equal(transfer.fileActive(null), false)
})

test('ponto do botão do notch: vale também para o arquivo esperando o celular baixar', () => {
  assert.equal(transfer.outDot({ kind: 'file', state: 'waiting' }).label, 'Esperando o celular baixar o arquivo')
  assert.equal(transfer.outDot({ kind: 'file', state: 'downloading' }).label, 'Esperando o celular baixar o arquivo')
  for (const state of ['taken', 'expired', 'canceled', 'refused']) assert.equal(transfer.outDot({ kind: 'file', state }), null, state)
  assert.equal(transfer.outDot({ kind: 'clip', state: 'waiting' }).label, 'Esperando o celular pegar o texto')
})

test('espelho do notch no celular: as três mensagens de arquivo são "drop" (o celular nunca manda arquivo do PC) e phoneTransfer segue "skip"', () => {
  for (const type of ['phoneSendFile', 'phoneSendPick', 'phoneSendCancel']) assert.equal(RELAY_KIND[type], 'drop', type) // RELAY_KIND = interface -> host
  assert.equal(MIRROR_KIND.phoneTransfer, 'skip') // MIRROR_KIND = host -> interface (o out.kind 'file' também nunca vai ao celular pelo espelho)
})

// ---------- PC: soltar arquivo na pílula ou no dock ----------

test('soltar arquivo: só com transporte que leva arquivo, ponte de pé, aparelho pareado e fora do Modo Jogo', () => {
  const ok = { canSend: true, bridgeOk: true, devices: 1, game: false }
  assert.equal(drop.fileDropAllowed(ok), true)
  assert.equal(drop.fileDropAllowed({ ...ok, canSend: false }), false, 'Electron e celular não levam arquivo')
  assert.equal(drop.fileDropAllowed({ ...ok, bridgeOk: false }), false, 'ponte parada: sem realce')
  assert.equal(drop.fileDropAllowed({ ...ok, devices: 0 }), false, 'nenhum aparelho pareado: sem realce')
  assert.equal(drop.fileDropAllowed({ ...ok, game: true }), false, 'Modo Jogo: sem realce')
  assert.equal(drop.carriesFiles(['text/plain', 'Files']), true)
  assert.equal(drop.carriesFiles(['text/plain', 'text/uri-list']), false, 'texto e link arrastados não valem')
  assert.equal(drop.carriesFiles(null), false)
  assert.equal(drop.carriesFiles(undefined), false)
  assert.equal(drop.FILE_DROP_HINT, 'Soltar para mandar ao celular')
  assert.equal(drop.FILE_DROP_SELECTOR, '[data-file-drop]')
})

test('transporte: só o WebView2 leva arquivo ao host (postMessageWithAdditionalObjects); Electron e navegador não', async () => {
  const transport = await import('../../src/lib/transport.ts')
  const posted = []
  const files = [{ name: 'a.pdf' }]
  const webview = { postMessage: (m) => posted.push(['msg', m]), postMessageWithAdditionalObjects(m, objs) { posted.push(['files', m, objs, this === webview]) }, addEventListener() {}, removeEventListener() {} }
  globalThis.window = { chrome: { webview } }
  const wv = transport.detectTransport()
  assert.equal(wv.kind, 'webview2')
  assert.equal(typeof wv.sendFiles, 'function')
  wv.sendFiles({ type: 'phoneSendFile' }, files)
  assert.deepEqual(posted, [['files', { type: 'phoneSendFile' }, files, true]])
  // WebView2 antigo, sem o método: sem sendFiles (o realce nem aparece)
  globalThis.window = { chrome: { webview: { postMessage() {}, addEventListener() {}, removeEventListener() {} } } }
  assert.equal(transport.detectTransport().sendFiles, undefined)
  // Electron e navegador sem host
  globalThis.window = { notchHost: { send() {}, subscribe: () => () => {} } }
  const el = transport.detectTransport()
  assert.equal(el.kind, 'electron')
  assert.equal(el.sendFiles, undefined)
  globalThis.window = {}
  const none = transport.detectTransport()
  assert.equal(none.kind, 'none')
  assert.equal(none.sendFiles, undefined)
  delete globalThis.window
})

// ---------- celular: lógica pura ----------

test('lista do PC: GET /api/outbox só vira faixa com id, nome e tamanho no formato da ponte (até 3)', () => {
  const item = { id: ID, name: 'relatorio.pdf', size: 1_572_864, expiresAt: '2026-12-14T12:10:00.000Z' }
  assert.deepEqual(dl.parseOutbox({ items: [item] }), [item])
  assert.deepEqual(dl.parseOutbox({ items: [] }), [])
  for (const raw of [null, undefined, 'x', [], {}, { items: 'x' }, { items: [null, 1, 'z'] }]) assert.deepEqual(dl.parseOutbox(raw), [], JSON.stringify(raw))
  const bad = [{ ...item, id: 'ZZ' }, { ...item, id: 'a'.repeat(16) }, { ...item, name: '' }, { ...item, name: 5 }, { ...item, size: -1 }, { ...item, size: 'x' }, { ...item, size: transfer.FILE_MAX + 1 }]
  assert.deepEqual(dl.parseOutbox({ items: bad }), [])
  assert.equal(dl.parseOutbox({ items: Array.from({ length: 6 }, (_, i) => ({ ...item, id: String(i).repeat(32) })) }).length, 3)
  // nada além do formato (um caminho a mais não passa)
  assert.ok(!JSON.stringify(dl.parseOutbox({ items: [{ ...item, path: 'C:\\SEGREDO-PASTA\\a.pdf' }] })).includes('SEGREDO'))
  assert.equal(dl.fileTitle({ name: 'a.pdf', size: 2048 }), 'a.pdf (2 KB)')
})

test('descartar e progresso: o id descartado some desta página; a porcentagem é inteira e sem total vira barra sem número', () => {
  const a = { id: 'a'.repeat(32), name: 'a', size: 1, expiresAt: '' }
  const b = { id: 'b'.repeat(32), name: 'b', size: 1, expiresAt: '' }
  assert.deepEqual(dl.visibleFiles([a, b], new Set()), [a, b])
  assert.deepEqual(dl.visibleFiles([a, b], new Set([a.id])), [b])
  assert.equal(dl.progressPercent(50, 200), 25)
  assert.equal(dl.progressPercent(199, 200), 99)
  assert.equal(dl.progressPercent(300, 200), 100)
  assert.equal(dl.progressPercent(0, 200), 0)
  assert.equal(dl.progressPercent(5, 0), null)
  assert.equal(dl.progressPercent(5, NaN), null)
})

test('erros do download: status e erro da ponte viram uma frase, e todo motivo tem texto', () => {
  const k = dl.downloadErrorKind
  assert.equal(k(0, null), 'network')
  assert.equal(k(401, null), 'revoked')
  assert.equal(k(403, null), 'owner')
  assert.equal(k(410, 'sumiu'), 'gone')
  assert.equal(k(429, null), 'rate')
  assert.equal(k(409, 'ocupado'), 'busy')
  assert.equal(k(409, 'mudou'), 'changed')
  assert.equal(k(409, 'jogo'), 'game')
  assert.equal(k(409, 'fechado'), 'closed')
  assert.equal(k(409, 'outra'), 'gone')
  assert.equal(k(500, null), 'server')
  for (const kind of ['network', 'revoked', 'owner', 'busy', 'changed', 'gone', 'game', 'closed', 'rate', 'memory', 'server']) assert.ok(dl.DOWNLOAD_ERROR_TEXT[kind].length > 10, kind)
  assert.equal(dl.downloadedText('a.pdf'), 'Baixado: a.pdf. Procure na pasta Downloads do celular.')
})

test('toque no aviso: #arquivo e #nota=<id>&arquivo só abrem o note (sem pedido) e o resto do endereço segue igual', () => {
  assert.deepEqual(logic.parseNoteHash('#arquivo'), { note: null, request: null })
  assert.deepEqual(logic.parseNoteHash('#nota=abcd1234&arquivo'), { note: 'abcd1234', request: null })
  assert.deepEqual(logic.parseNoteHash('#area'), { note: null, request: null })
  assert.deepEqual(logic.parseNoteHash('#nota=abcd1234&pedido'), { note: 'abcd1234', request: '' })
  for (const h of ['#arquivo=1', '#arquivos', '#arquivo&x', '#nota=abcd1234&arquivo=1', '#nota=abcd1234&arquivos', '#nota=abcd1234&arquivo&pedido', '#nota=ABCD1234&arquivo', '#nota=&arquivo']) assert.equal(logic.parseNoteHash(h), null, h)
})

// ---------- celular: as chamadas à ponte ----------

test('chamadas da PWA: GET /api/outbox e GET /api/outbox/<id> levam só o Bearer; nada de nome ou caminho na URL', async () => {
  const calls = []
  let reply = { status: 200, json: { items: [] } }
  globalThis.window = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout }
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return reply.make ? reply.make() : { status: reply.status, json: async () => { if (reply.json === null) throw new Error('sem corpo'); return reply.json } }
  }
  const api = await import('../../src/phone/phone-api.ts')
  const note = { host: '127.0.0.1:47630', token: 'TOKEN-DE-TESTE' }

  assert.deepEqual(await api.fetchOutbox(note), { ok: true, data: [] })
  reply = { status: 200, json: { items: [{ id: ID, name: 'a.pdf', size: 10, expiresAt: 'x' }] } }
  assert.deepEqual(await api.fetchOutbox(note), { ok: true, data: [{ id: ID, name: 'a.pdf', size: 10, expiresAt: 'x' }] })
  reply = { status: 401, json: { error: 'x' } }
  assert.deepEqual(await api.fetchOutbox(note), { ok: false, error: 'revoked' })
  assert.equal(calls[0].url, 'http://127.0.0.1:47630/api/outbox')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer TOKEN-DE-TESTE')

  // download: aos pedaços, com progresso, e entrega o Blob inteiro
  const bytes = new Uint8Array(1000).map((_, i) => i % 251)
  const stream = (chunks, total) => ({
    status: 200,
    headers: { get: (name) => ({ 'Content-Length': String(total), 'Content-Type': 'application/pdf' })[name] ?? null },
    body: { getReader: () => { let i = 0; return { read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: undefined }) } } },
  })
  reply = { make: () => stream([bytes.slice(0, 400), bytes.slice(400, 1000)], 1000) }
  const progress = []
  const done = await api.downloadOutbox(note, ID, (r, t) => progress.push([r, t]))
  assert.equal(done.ok, true)
  assert.deepEqual(progress, [[400, 1000], [1000, 1000]])
  assert.equal(done.blob.size, 1000)
  assert.equal(done.blob.type, 'application/pdf')
  const sent = calls.at(-1)
  assert.equal(sent.url, `http://127.0.0.1:47630/api/outbox/${ID}`)
  assert.equal(sent.init.headers.Authorization, 'Bearer TOKEN-DE-TESTE')
  assert.equal(sent.init.credentials, 'omit')
  assert.equal(sent.init.referrerPolicy, 'no-referrer')
  assert.equal(sent.init.redirect, 'error')
  // cortou no meio: nada de arquivo pela metade
  reply = { make: () => stream([bytes.slice(0, 400)], 1000) }
  assert.deepEqual(await api.downloadOutbox(note, ID, () => {}), { ok: false, error: 'network' })
  // erros da ponte
  for (const [status, body, error] of [[409, { error: 'ocupado' }, 'busy'], [409, { error: 'mudou' }, 'changed'], [409, { error: 'jogo' }, 'game'], [409, { error: 'fechado' }, 'closed'], [410, { error: 'sumiu' }, 'gone'], [401, { error: 'x' }, 'revoked'], [429, { error: 'limite' }, 'rate'], [500, null, 'server']]) {
    reply = { status, json: body }
    assert.deepEqual(await api.downloadOutbox(note, ID, () => {}), { ok: false, error }, String(status))
  }
  // id fora do formato e note fora da lista de endereços: nem chama
  const before = calls.length
  assert.deepEqual(await api.downloadOutbox(note, '../../etc/passwd', () => {}), { ok: false, error: 'gone' })
  assert.deepEqual(await api.downloadOutbox({ host: 'qualquer.com', token: 'T' }, ID, () => {}), { ok: false, error: 'gone' })
  assert.equal(calls.length, before)
  // sem resposta: rede
  globalThis.fetch = async () => {
    throw new Error('sem rede')
  }
  assert.deepEqual(await api.downloadOutbox(note, ID, () => {}), { ok: false, error: 'network' })
  assert.deepEqual(await api.fetchOutbox(note), { ok: false, error: 'network' })
  for (const c of calls) {
    assert.equal(c.init.credentials, 'omit')
    assert.equal(c.init.redirect, 'error')
  }
  delete globalThis.window
  delete globalThis.fetch
})

// ---------- celular: o aviso (push) ----------

async function loadSw(scope) {
  const source = read('../../phone-public/sw.js')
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

test('push { t: "file" }: aviso "Arquivo do PC" sem nome nem tamanho, tag própria por note, e os outros avisos não são trocados', async () => {
  const root = await loadSw('https://avell.tail1234.ts.net/')
  await root.run('push', { data: { json: () => ({ t: 'file', name: 'SEGREDO-NOME.pdf', size: 123456, path: 'C:\\SEGREDO-PASTA', n: 99 }) } })
  const shown = root.shown.at(-1)
  assert.equal(shown.title, 'Arquivo do PC')
  assert.equal(shown.body, 'Toque para baixar')
  assert.equal(shown.tag, 'file')
  assert.deepEqual(shown.data, { kind: 'file' })
  assert.ok(!JSON.stringify(shown).includes('SEGREDO') && !JSON.stringify(shown).includes('123456') && !JSON.stringify(shown).includes('99'), 'nada do payload vai para o aviso')
  assert.ok(!shown.actions, 'sem botões: o arquivo só se baixa dentro do app')
  await root.run('push', { data: { json: () => ({ t: 'clip' }) } })
  assert.equal(root.shown.at(-1).tag, 'clip', 'o aviso do texto continua com a tag dele')
  await root.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: 'proj' }) } })
  assert.equal(root.shown.at(-1).tag, 'claude')
  const other = await loadSw('https://avell.tail1234.ts.net/n/abcd1234/')
  await other.run('push', { data: { json: () => ({ t: 'file' }) } })
  assert.equal(other.shown.at(-1).tag, 'file-abcd1234')
  assert.equal(other.shown.at(-1).title, 'Arquivo do PC')
})

test('toque no aviso de arquivo: abre #arquivo (ou #nota=<id>&arquivo) e, com o app aberto, foca e manda { t: "arquivo" }', async () => {
  const root = await loadSw('https://avell.tail1234.ts.net/')
  await root.run('notificationclick', { notification: { close() {}, data: { kind: 'file' } } })
  assert.equal(root.self.opened, 'https://avell.tail1234.ts.net/#arquivo')
  assert.deepEqual(logic.parseNoteHash(new URL(root.self.opened).hash), { note: null, request: null })
  const other = await loadSw('https://avell.tail1234.ts.net/n/abcd1234/')
  await other.run('notificationclick', { notification: { close() {}, data: { kind: 'file' } } })
  assert.equal(other.self.opened, 'https://avell.tail1234.ts.net/#nota=abcd1234&arquivo')
  const messages = []
  other.self.clients.matchAll = async () => [{ url: 'https://avell.tail1234.ts.net/', focus: async () => messages.push('focus'), postMessage: (m) => messages.push(m) }]
  await other.run('notificationclick', { notification: { close() {}, data: { kind: 'file' } } })
  assert.deepEqual(messages, [{ t: 'arquivo', note: 'abcd1234' }, 'focus'])
  // o toque nos outros avisos segue igual
  const clip = await loadSw('https://avell.tail1234.ts.net/')
  await clip.run('notificationclick', { notification: { close() {}, data: { kind: 'clip' } } })
  assert.equal(clip.self.opened, 'https://avell.tail1234.ts.net/#area')
})

// ---------- o que o código nunca faz com o arquivo, o nome e o caminho ----------

test('o arquivo e o caminho não vão para armazenamento, cache, console nem URL (leitura do código)', () => {
  const files = {
    'download.tsx': '../../src/phone/download.tsx',
    'download-logic.ts': '../../src/phone/download-logic.ts',
    'file-drop.ts': '../../src/lib/file-drop.ts',
    'use-drop-guard.ts': '../../src/hooks/use-drop-guard.ts',
    'file-drop-hint.tsx': '../../src/components/file-drop-hint.tsx',
    'phone-transfer.ts': '../../src/lib/phone-transfer.ts',
    'use-phone-transfer.ts': '../../src/hooks/use-phone-transfer.ts',
    'phone-send-card.tsx': '../../src/components/phone-send-card.tsx',
  }
  for (const [name, rel] of Object.entries(files)) {
    const source = code(rel)
    for (const banned of ['localStorage', 'sessionStorage', 'indexedDB', 'caches.', 'console.', 'document.cookie', 'navigator.sendBeacon']) assert.ok(!source.includes(banned), `${name} não pode usar ${banned}`)
    // a interface nunca lê o caminho: o host lê em AdditionalObjects
    for (const banned of ['webkitRelativePath', 'file.path', '.path)', 'FileReader', 'arrayBuffer(']) assert.ok(!source.includes(banned), `${name} não pode ler ${banned}`)
  }
  // soltar manda só a mensagem sem conteúdo e o arquivo ao WebView2 (o primeiro; o host também usa só um)
  const guard = code('../../src/hooks/use-drop-guard.ts')
  assert.ok(guard.includes("sendFiles({ type: 'phoneSendFile' }, [file])"))
  // o dock e a pílula são as únicas áreas que aceitam soltar, e o realce mora nos dois
  for (const rel of ['../../src/components/closed-pill.tsx', '../../src/components/dock-bar.tsx']) {
    const source = code(rel)
    assert.ok(source.includes('data-file-drop') && source.includes('<FileDropHint />'), rel)
  }
  assert.ok(!code('../../src/components/notch.tsx').includes('data-file-drop'), 'o painel aberto nunca aceita arquivo')
  // o guarda continua na janela toda e agora recebe o Modo Jogo
  assert.ok(code('../../src/components/notch.tsx').includes('useDropGuard(!game)'))
})
