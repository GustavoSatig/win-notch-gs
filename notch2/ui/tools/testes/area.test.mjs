// Celular › Área de transferência (texto nos dois sentidos, sempre por botão): textos e parse do PC (lib/phone-transfer.ts), lógica pura da PWA
// (phone/clipboard-logic.ts), chamadas da PWA à ponte (phone-api.ts), o push { t: 'clip' } do service worker e o que a página nunca faz com o texto.
// Rodar (em notch2/ui): node --test tools/testes/area.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const transfer = await import('../../src/lib/phone-transfer.ts')
const clip = await import('../../src/phone/clipboard-logic.ts')
const logic = await import('../../src/phone/phone-logic.ts')
const { MIRROR_KIND, RELAY_KIND } = await import('../../src/lib/remote.ts')

const ID = '0123456789abcdef'
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')

// ---------- PC: o que o host manda (phoneTransfer) ----------

test('phoneTransfer: o parse aceita o formato do host e descarta o resto', () => {
  const info = transfer.parseTransferMessage({
    out: { kind: 'clip', state: 'taken', by: 'Xiaomi 2201123G' },
    inbox: [{ id: ID, kind: 'clip', at: '2026-12-12T12:00:00.000Z', length: 123 }],
  })
  assert.deepEqual(info, { out: { kind: 'clip', state: 'taken', by: 'Xiaomi 2201123G' }, inbox: [{ id: ID, kind: 'clip', at: '2026-12-12T12:00:00.000Z', length: 123 }] })
  assert.deepEqual(transfer.parseTransferMessage({ out: null, inbox: [] }), { out: null, inbox: [] })
  // lixo vira "sem envio" e "caixa vazia"
  for (const raw of [{}, { out: 'x', inbox: 'y' }, { out: { state: 'abc' }, inbox: [null, 1, 'z'] }, { out: [], inbox: {} }]) assert.deepEqual(transfer.parseTransferMessage(raw), { out: null, inbox: [] }, JSON.stringify(raw))
  // recusa com motivo; motivo desconhecido não passa
  assert.deepEqual(transfer.parseTransferMessage({ out: { kind: 'clip', state: 'refused', reason: 'sensivel' } }).out, { kind: 'clip', state: 'refused', reason: 'sensivel' })
  assert.equal(transfer.parseTransferMessage({ out: { kind: 'clip', state: 'refused', reason: 'inventado' } }).out.reason, undefined)
  // caixa: id fora do formato, tamanho absurdo ou quebrado não entram; no máximo 10
  const many = Array.from({ length: 14 }, (_, i) => ({ id: (i + 1).toString(16).padStart(16, '0'), kind: 'clip', at: '2026-12-12T12:00:00.000Z', length: 5 }))
  assert.equal(transfer.parseTransferMessage({ inbox: many }).inbox.length, 10)
  const bad = [{ id: 'ZZ', length: 5 }, { id: ID, length: -1 }, { id: ID, length: 20001 }, { id: ID, length: 1.5 }, { id: ID, length: '5' }]
  assert.deepEqual(transfer.parseTransferMessage({ inbox: bad }).inbox, [])
})

test('phoneTransfer: o parse nunca deixa passar um texto, mesmo que o host (ou alguém) mande um campo a mais', () => {
  const info = transfer.parseTransferMessage({ out: { kind: 'clip', state: 'waiting', text: 'SEGREDO-AREA' }, inbox: [{ id: ID, kind: 'clip', at: 'x', length: 4, text: 'SEGREDO-AREA' }], text: 'SEGREDO-AREA' })
  assert.ok(!JSON.stringify(info).includes('SEGREDO'))
})

test('textos: tamanho, cartão de 3 s e linha de estado dos quatro estados mais a recusa', () => {
  assert.equal(transfer.lengthText(1), '1 caractere')
  assert.equal(transfer.lengthText(0), '0 caracteres')
  assert.equal(transfer.lengthText(123), '123 caracteres')
  assert.equal(transfer.lengthText(12345), '12 345 caracteres')
  assert.equal(transfer.clipCardText({ length: 123 }), 'Texto do celular copiado · 123 caracteres')
  assert.equal(transfer.CLIP_CARD_MS, 3000)
  const line = (out, age) => transfer.outLine(out, age)
  assert.deepEqual(line(null), { text: transfer.IDLE_LINE, tone: 'idle' })
  assert.deepEqual(line({ kind: 'clip', state: 'reading' }), { text: 'Lendo o texto copiado…', tone: 'busy' })
  assert.deepEqual(line({ kind: 'clip', state: 'waiting' }), { text: 'Esperando o celular…', tone: 'busy' })
  assert.deepEqual(line({ kind: 'clip', state: 'taken', by: 'Xiaomi' }, 1000), { text: 'Copiado no Xiaomi', tone: 'ok' })
  assert.equal(line({ kind: 'clip', state: 'taken' }, 0).text, 'Copiado no celular')
  assert.deepEqual(line({ kind: 'clip', state: 'expired' }, 1000), { text: 'Venceu (2 min). Mande de novo se ainda precisar.', tone: 'warn' })
  // "copiado" e "venceu" voltam ao repouso depois de 10 min; a recusa depois de 6 s
  assert.equal(line({ kind: 'clip', state: 'taken', by: 'X' }, transfer.OUT_STALE_MS + 1).tone, 'idle')
  assert.equal(line({ kind: 'clip', state: 'expired' }, transfer.OUT_STALE_MS + 1).tone, 'idle')
  assert.equal(line({ kind: 'clip', state: 'refused', reason: 'vazio' }, 5000).tone, 'warn')
  assert.equal(line({ kind: 'clip', state: 'refused', reason: 'vazio' }, transfer.REFUSED_SHOW_MS + 1).tone, 'idle')
  // esperando não envelhece sozinho (o host decide quando vence)
  assert.equal(line({ kind: 'clip', state: 'waiting' }, 999_999_999).tone, 'busy')
})

test('recusas: cada motivo do host tem um texto, em português, sem jargão', () => {
  // os cinco do texto mais os do arquivo (pasta, link, protegido, sem-leitura, ocupado): tools/testes/envio-arquivo.test.mjs
  assert.deepEqual(Object.keys(transfer.REFUSAL_TEXT).sort(), ['desligada', 'grande', 'link', 'ocupado', 'pasta', 'protegido', 'sem-aparelho', 'sem-leitura', 'sensivel', 'vazio'])
  for (const [reason, text] of Object.entries(transfer.REFUSAL_TEXT)) {
    assert.ok(text.length > 10 && text.length < 70, reason)
    assert.equal(transfer.outLine({ kind: 'clip', state: 'refused', reason }, 0).text, text)
  }
  assert.equal(transfer.REFUSAL_TEXT.sensivel, 'O app marcou o texto como senha. Não mandei.')
  assert.equal(transfer.outLine({ kind: 'clip', state: 'refused' }, 0).text, 'Não mandei.')
})

test('ponto do botão do notch: só enquanto espera o celular pegar', () => {
  assert.equal(transfer.outDot(null), null)
  assert.equal(transfer.outDot({ kind: 'clip', state: 'taken' }), null)
  assert.equal(transfer.outDot({ kind: 'clip', state: 'refused' }), null)
  assert.equal(transfer.outDot({ kind: 'clip', state: 'waiting' }).label, 'Esperando o celular pegar o texto')
})

test('cartão do notch: só o que chegou agora ganha cartão, uma vez, e a caixa velha de uma interface que reabriu não repete', () => {
  const now = Date.parse('2026-12-12T12:00:10.000Z')
  const at = (secondsAgo) => new Date(now - secondsAgo * 1000).toISOString()
  const item = (id, secondsAgo) => ({ id, kind: 'clip', at: at(secondsAgo), length: 7 })
  const seen = new Set()
  assert.equal(transfer.freshInboxItem([item(ID, 1)], seen, now).id, ID)
  assert.equal(transfer.freshInboxItem([item(ID, 1)], seen, now), null, 'o mesmo id não repete')
  assert.equal(transfer.freshInboxItem([item('aaaaaaaaaaaaaaaa', 1), item(ID, 3)], seen, now).id, 'aaaaaaaaaaaaaaaa', 'o novo ganha, o já visto não')
  // caixa velha (a interface reabriu com itens de 5 min atrás): marca como vistos, nenhum cartão
  const old = new Set()
  assert.equal(transfer.freshInboxItem([item('bbbbbbbbbbbbbbbb', 300), item('cccccccccccccccc', 400)], old, now), null)
  assert.ok(old.has('bbbbbbbbbbbbbbbb') && old.has('cccccccccccccccc'))
  assert.equal(transfer.freshInboxItem([{ id: ID, kind: 'clip', at: 'não é data', length: 1 }], new Set(), now), null)
})

test('espelho do notch no celular: phoneTransfer é "skip" (nunca vai ao celular) e phoneClipSend é "drop" (o celular não pode mandar)', () => {
  assert.equal(MIRROR_KIND.phoneTransfer, 'skip')
  assert.equal(RELAY_KIND.phoneClipSend, 'drop')
})

// ---------- celular: lógica pura ----------

test('faixa: GET /api/clipboard só vira faixa com id, tamanho e hora no formato da ponte', () => {
  assert.deepEqual(clip.parseClipInfo({ id: ID, length: 123, createdAt: '2026-12-12T12:00:00.000Z' }), { id: ID, length: 123, createdAt: '2026-12-12T12:00:00.000Z' })
  for (const raw of [null, undefined, 'x', [], {}, { id: 'ZZ', length: 5 }, { id: ID }, { id: ID, length: 0 }, { id: ID, length: 20001 }, { id: ID, length: 1.5 }, { id: ID, length: '5' }]) assert.equal(clip.parseClipInfo(raw), null, JSON.stringify(raw))
  assert.ok(!JSON.stringify(clip.parseClipInfo({ id: ID, length: 5, createdAt: 'x', text: 'SEGREDO-AREA' })).includes('SEGREDO'))
  assert.equal(clip.stripTitle({ length: 123 }), 'Texto do PC (123 caracteres)')
  assert.equal(clip.stripTitle({ length: 1 }), 'Texto do PC (1 caractere)')
})

test('erros da área de transferência: status e erro da ponte viram uma frase, e todo motivo tem texto', () => {
  const k = clip.clipErrorKind
  assert.equal(k(0, null), 'network')
  assert.equal(k(401, null), 'revoked')
  assert.equal(k(403, null), 'owner')
  assert.equal(k(410, 'sumiu'), 'gone')
  assert.equal(k(413, null), 'big')
  assert.equal(k(429, null), 'rate')
  assert.equal(k(504, 'sem-resposta'), 'noanswer')
  assert.equal(k(400, 'texto'), 'invalid')
  assert.equal(k(400, 'pedido'), 'server')
  assert.equal(k(409, 'fechado'), 'closed')
  assert.equal(k(409, 'desligada'), 'off')
  assert.equal(k(409, 'falhou'), 'failed')
  assert.equal(k(500, null), 'server')
  for (const kind of ['network', 'revoked', 'owner', 'gone', 'closed', 'off', 'failed', 'rate', 'big', 'invalid', 'noanswer', 'server']) assert.ok(clip.CLIP_ERROR_TEXT[kind].length > 10, kind)
})

test('mandar para o PC: a mesma regra da ponte (sem NUL, não vazio, até 20 000 com o fim de linha do Windows como um)', () => {
  assert.equal(clip.sendProblem('oi'), null)
  assert.equal(clip.sendProblem('a'.repeat(20000)), null)
  assert.equal(clip.sendProblem('a'.repeat(20001)), 'grande')
  assert.equal(clip.sendProblem('a'.repeat(19999) + '\r\n'), null)
  assert.equal(clip.sendProblem(''), 'vazio')
  assert.equal(clip.sendProblem('  \n\t '), 'vazio')
  assert.equal(clip.sendProblem('a\u0000b'), 'invalido')
  for (const problem of ['vazio', 'grande', 'invalido']) assert.ok(clip.SEND_PROBLEM_TEXT[problem])
})

test('copiar com a promessa do texto: só onde o navegador tem ClipboardItem e clipboard.write', () => {
  assert.equal(clip.canCopyWithPromise({ ClipboardItem: function () {}, clipboard: { write() {} } }), true)
  assert.equal(clip.canCopyWithPromise({ ClipboardItem: undefined, clipboard: { write() {} } }), false)
  assert.equal(clip.canCopyWithPromise({ ClipboardItem: function () {}, clipboard: null }), false)
  assert.equal(clip.canCopyWithPromise({ ClipboardItem: function () {}, clipboard: {} }), false)
  assert.equal(clip.canCopyWithPromise({}), false)
})

test('descartar: o id descartado não volta a aparecer nesta página', () => {
  const info = { id: ID, length: 5, createdAt: '' }
  assert.equal(clip.visibleClip(info, new Set()), info)
  assert.equal(clip.visibleClip(info, new Set([ID])), null)
  assert.equal(clip.visibleClip(null, new Set()), null)
})

test('toque no aviso: #area e #nota=<id>&area só abrem o note (sem pedido), e o resto do endereço segue igual', () => {
  assert.deepEqual(logic.parseNoteHash('#area'), { note: null, request: null })
  assert.deepEqual(logic.parseNoteHash('#nota=abcd1234&area'), { note: 'abcd1234', request: null })
  assert.deepEqual(logic.parseNoteHash('#nota=abcd1234&pedido'), { note: 'abcd1234', request: '' })
  assert.deepEqual(logic.parseNoteHash('#pedido=sess-1'), { note: null, request: 'sess-1' })
  for (const h of ['#area=1', '#areas', '#area&x', '#nota=abcd1234&area=1', '#nota=abcd1234&areas', '#nota=abcd1234&area&pedido', '#nota=ABCD1234&area', '#nota=&area']) assert.equal(logic.parseNoteHash(h), null, h)
})

// ---------- celular: as chamadas à ponte ----------

test('chamadas da PWA: GET /api/clipboard e POST take/clipboard levam só o Bearer, o corpo certo e nunca o texto na URL', async () => {
  const calls = []
  let reply = { status: 204, json: null }
  globalThis.window = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout }
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return { status: reply.status, json: async () => { if (reply.json === null) throw new Error('sem corpo'); return reply.json } }
  }
  const api = await import('../../src/phone/phone-api.ts')
  const note = { host: '127.0.0.1:47630', token: 'TOKEN-DE-TESTE' }

  reply = { status: 204, json: null }
  assert.deepEqual(await api.fetchClip(note), { ok: true, data: null })
  reply = { status: 200, json: { id: ID, length: 12, createdAt: '2026-12-12T12:00:00.000Z' } }
  assert.deepEqual(await api.fetchClip(note), { ok: true, data: { id: ID, length: 12, createdAt: '2026-12-12T12:00:00.000Z' } })
  reply = { status: 401, json: { error: 'x' } }
  assert.deepEqual(await api.fetchClip(note), { ok: false, error: 'revoked' })
  assert.equal(calls[0].url, 'http://127.0.0.1:47630/api/clipboard')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer TOKEN-DE-TESTE')
  assert.equal(calls[0].init.method, undefined)

  reply = { status: 200, json: { text: 'linha 1\nlinha 2' } }
  assert.deepEqual(await api.takeClip(note, ID), { ok: true, text: 'linha 1\nlinha 2' })
  assert.equal(calls.at(-1).url, 'http://127.0.0.1:47630/api/clipboard/take')
  assert.equal(calls.at(-1).init.method, 'POST')
  assert.deepEqual(JSON.parse(calls.at(-1).init.body), { id: ID })
  reply = { status: 410, json: { error: 'sumiu' } }
  assert.deepEqual(await api.takeClip(note, ID), { ok: false, error: 'gone' })
  reply = { status: 200, json: { naoTemTexto: 1 } }
  assert.deepEqual(await api.takeClip(note, ID), { ok: false, error: 'server' })

  reply = { status: 200, json: { ok: true } }
  assert.deepEqual(await api.sendClip(note, 'SEGREDO-AREA'), { ok: true })
  const sent = calls.at(-1)
  assert.equal(sent.url, 'http://127.0.0.1:47630/api/clipboard')
  assert.equal(sent.init.method, 'POST')
  assert.deepEqual(JSON.parse(sent.init.body), { text: 'SEGREDO-AREA' })
  assert.ok(!sent.url.includes('SEGREDO'), 'o texto nunca vai na URL')
  for (const c of calls) {
    assert.equal(c.init.credentials, 'omit')
    assert.equal(c.init.referrerPolicy, 'no-referrer')
    assert.equal(c.init.redirect, 'error')
  }
  for (const [status, body, error] of [[409, { error: 'fechado' }, 'closed'], [409, { error: 'desligada' }, 'off'], [409, { error: 'falhou' }, 'failed'], [413, { error: 'x' }, 'big'], [429, { error: 'limite' }, 'rate'], [504, { error: 'sem-resposta' }, 'noanswer'], [400, { error: 'texto' }, 'invalid']]) {
    reply = { status, json: body }
    assert.deepEqual(await api.sendClip(note, 'oi'), { ok: false, error }, String(status))
  }
  // sem resposta: rede
  globalThis.fetch = async () => {
    throw new Error('sem rede')
  }
  assert.deepEqual(await api.sendClip(note, 'oi'), { ok: false, error: 'network' })
  // note fora da lista de endereços: nem chama
  assert.deepEqual(await api.fetchClip({ host: 'qualquer.com', token: 'T' }), { ok: false, error: 'network' })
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

test('push { t: "clip" }: aviso "Texto do PC" sem conteúdo, tag própria por note, e o aviso do Claude não é trocado', async () => {
  const root = await loadSw('https://avell.tail1234.ts.net/')
  await root.run('push', { data: { json: () => ({ t: 'clip', text: 'SEGREDO-AREA', n: 99, length: 4 }) } })
  const shown = root.shown.at(-1)
  assert.equal(shown.title, 'Texto do PC')
  assert.equal(shown.body, 'Toque para copiar')
  assert.equal(shown.tag, 'clip')
  assert.deepEqual(shown.data, { kind: 'clip' })
  assert.ok(!JSON.stringify(shown).includes('SEGREDO') && !JSON.stringify(shown).includes('99'), 'nada do payload vai para o aviso')
  assert.ok(!shown.actions, 'sem botões: o texto só se copia dentro do app')
  await root.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: 'proj' }) } })
  assert.equal(root.shown.at(-1).tag, 'claude', 'o aviso do Claude continua com a tag dele')
  // outro note: tag e título por note
  const other = await loadSw('https://avell.tail1234.ts.net/n/abcd1234/')
  await other.run('push', { data: { json: () => ({ t: 'clip' }) } })
  assert.equal(other.shown.at(-1).tag, 'clip-abcd1234')
  assert.equal(other.shown.at(-1).title, 'Texto do PC')
  // payload nulo ou ilegível não quebra
  await root.run('push', { data: { json: () => null } })
  await root.run('push', { data: { json: () => { throw new Error('x') } } })
  assert.equal(root.shown.at(-1).title, 'Claude precisa de você')
})

test('toque no aviso de texto: abre #area (ou #nota=<id>&area) e, com o app aberto, foca e manda { t: "area" }', async () => {
  const root = await loadSw('https://avell.tail1234.ts.net/')
  await root.run('notificationclick', { notification: { close() {}, data: { kind: 'clip' } } })
  assert.equal(root.self.opened, 'https://avell.tail1234.ts.net/#area')
  assert.deepEqual(logic.parseNoteHash(new URL(root.self.opened).hash), { note: null, request: null })
  const other = await loadSw('https://avell.tail1234.ts.net/n/abcd1234/')
  await other.run('notificationclick', { notification: { close() {}, data: { kind: 'clip' } } })
  assert.equal(other.self.opened, 'https://avell.tail1234.ts.net/#nota=abcd1234&area')
  assert.deepEqual(logic.parseNoteHash(new URL(other.self.opened).hash), { note: 'abcd1234', request: null })
  const messages = []
  other.self.clients.matchAll = async () => [{ url: 'https://avell.tail1234.ts.net/', focus: async () => messages.push('focus'), postMessage: (m) => messages.push(m) }]
  await other.run('notificationclick', { notification: { close() {}, data: { kind: 'clip' } } })
  assert.deepEqual(messages, [{ t: 'area', note: 'abcd1234' }, 'focus'])
  // o toque no aviso do Claude segue igual
  const claude = await loadSw('https://avell.tail1234.ts.net/')
  await claude.run('notificationclick', { notification: { close() {}, data: { id: '' } } })
  assert.equal(claude.self.opened, 'https://avell.tail1234.ts.net/#pedido')
})

// ---------- o que a página nunca faz com o texto ----------

test('o texto da área de transferência não vai para armazenamento, cache, console nem URL (leitura do código)', () => {
  const files = { 'clipboard.tsx': read('../../src/phone/clipboard.tsx'), 'clipboard-logic.ts': read('../../src/phone/clipboard-logic.ts'), 'phone-transfer.ts': read('../../src/lib/phone-transfer.ts'), 'use-phone-transfer.ts': read('../../src/hooks/use-phone-transfer.ts'), 'phone-send-card.tsx': read('../../src/components/phone-send-card.tsx'), 'phone-clip-card.tsx': read('../../src/components/phone-clip-card.tsx') }
  for (const [name, source] of Object.entries(files)) {
    const code = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const banned of ['localStorage', 'sessionStorage', 'indexedDB', 'caches.', 'console.', 'document.cookie', 'navigator.sendBeacon']) assert.ok(!code.includes(banned), `${name} não pode usar ${banned}`)
  }
  // a ponte nunca devolve o texto no GET: o parse da faixa lê só id, tamanho e hora
  assert.ok(!/\.text\b/.test(read('../../src/phone/clipboard-logic.ts').replace(/\/\/.*$/gm, '')), 'a faixa não lê texto nenhum')
})
