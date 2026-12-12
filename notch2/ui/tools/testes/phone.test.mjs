// Celular (parte 1): lógica pura dos Ajustes (lib/phone.ts), da PWA (phone/phone-logic.ts), QR e o ajuste phone.enabled
// Rodar (em notch2/ui): node --test tools/testes/phone.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const phone = await import('../../src/lib/phone.ts')
const logic = await import('../../src/phone/phone-logic.ts')
const control = await import('../../src/phone/control-logic.ts')
const { qrShape } = await import('../../src/lib/qr.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { navPages, SETTING_IDS } = await import('../../src/lib/settings-pages.ts')
const { searchSettings } = await import('../../src/lib/settings-index.ts')

const good = {
  available: true,
  state: {
    tailscale: 'ok',
    serve: 'ok',
    url: 'https://avell.tail1234.ts.net',
    pairing: { url: 'https://avell.tail1234.ts.net/#parear=abc', expiresAt: '2026-12-11T12:05:00.000Z' },
    devices: [{ id: '0123456789abcdef', name: 'Xiaomi', createdAt: '2026-12-11T12:00:00.000Z', seenAt: '2026-12-11T12:00:00.000Z' }],
  },
}

test('parsePhoneMessage: mensagem boa, ruim e indisponível', () => {
  const info = phone.parsePhoneMessage(good)
  assert.equal(info.available, true)
  assert.equal(info.state.devices.length, 1)
  assert.equal(info.state.pairing.url.startsWith('https://'), true)
  assert.equal(phone.parsePhoneMessage({ available: false, reason: 'off', state: null }).reason, 'off')
  assert.equal(phone.parsePhoneMessage({ available: false, reason: 'lixo' }).reason, 'starting')
  assert.equal(phone.parsePhoneMessage({ available: true, state: null }).available, false)
  const bad = phone.parsePhoneMessage({ available: true, state: { tailscale: 'x', serve: 'y', url: 'http://sem-https', pairing: { url: 'javascript:alert(1)', expiresAt: 'x' }, devices: [{ id: '../x' }, 'lixo', null] } })
  assert.equal(bad.state.tailscale, 'error')
  assert.equal(bad.state.serve, 'missing')
  assert.equal(bad.state.url, null)
  assert.equal(bad.state.pairing, null)
  assert.deepEqual(bad.state.devices, [])
})

test('parsePhoneMessage: no máximo 5 aparelhos e nome limpo em 40', () => {
  const devices = Array.from({ length: 8 }, (_, i) => ({ id: String(i).repeat(16).slice(0, 16), name: 'n'.repeat(90), createdAt: '', seenAt: '' }))
  const info = phone.parsePhoneMessage({ available: true, state: { ...good.state, devices } })
  assert.equal(info.state.devices.length, 5)
  assert.equal(info.state.devices[0].name.length, 40)
})

test('phoneStatusText e canPair: cada estado diz uma coisa e só "ok" libera o QR', () => {
  const info = (o) => phone.parsePhoneMessage({ available: true, state: { ...good.state, pairing: null, ...o } })
  assert.equal(phone.phoneStatusText(phone.EMPTY_PHONE, false).tone, 'idle')
  assert.equal(phone.phoneStatusText({ available: false, reason: 'node', state: null }, true).tone, 'bad')
  assert.equal(phone.phoneStatusText({ available: false, reason: 'error', state: null }, true).tone, 'bad')
  assert.equal(phone.phoneStatusText({ available: false, reason: 'starting', state: null }, true).tone, 'idle')
  assert.equal(phone.phoneStatusText(info({ tailscale: 'missing' }), true).tone, 'bad')
  assert.equal(phone.phoneStatusText(info({ tailscale: 'stopped' }), true).tone, 'warn')
  assert.equal(phone.phoneStatusText(info({ serve: 'missing' }), true).tone, 'warn')
  assert.equal(phone.phoneStatusText(info({}), true).tone, 'ok')
  assert.equal(phone.canPair(info({})), true)
  assert.equal(phone.canPair(info({ serve: 'missing' })), false)
  assert.equal(phone.canPair(info({ tailscale: 'stopped' })), false)
  assert.equal(phone.canPair(info({ url: null })), false)
  assert.equal(phone.canPair(phone.EMPTY_PHONE), false)
})

test('contagem regressiva e "visto"', () => {
  const t0 = Date.parse('2026-12-11T12:00:00Z')
  assert.equal(phone.pairingSecondsLeft('2026-12-11T12:05:00Z', t0), 300)
  assert.equal(phone.pairingSecondsLeft('2026-12-11T11:00:00Z', t0), 0)
  assert.equal(phone.pairingSecondsLeft('lixo', t0), 0)
  assert.equal(phone.formatCountdown(247), '4:07')
  assert.equal(phone.formatCountdown(-3), '0:00')
  assert.equal(phone.seenText('2026-12-11T11:59:30Z', t0), 'visto agora')
  assert.equal(phone.seenText('2026-12-11T11:55:00Z', t0), 'visto há 5 min')
  assert.equal(phone.seenText('2026-12-11T09:00:00Z', t0), 'visto há 3 h')
  assert.equal(phone.seenText('2026-12-07T12:00:00Z', t0), 'visto há 4 dias')
  assert.equal(phone.seenText('', t0), '')
})

test('comando do serve: só a tailnet (sem funnel), porta da ponte', () => {
  assert.match(phone.SERVE_COMMAND, /serve --bg --https=443 http:\/\/127\.0\.0\.1:47630$/)
  assert.ok(!/funnel/i.test(phone.SERVE_COMMAND))
})

test('QR: gera módulos para o endereço de pareamento', () => {
  const url = 'https://avell.tail1234.ts.net/#parear=' + 'A'.repeat(22)
  const shape = qrShape(url)
  assert.ok(shape.size >= 29 && shape.size <= 57, `tamanho ${shape.size}`)
  assert.ok(shape.path.startsWith('M') && shape.path.length > 500)
  assert.equal(qrShape(url).path, shape.path, 'determinístico')
})

test('PWA: fragmento de pareamento só no formato da ponte', () => {
  assert.equal(logic.parsePairHash('#parear=' + 'abcDEF123_-xyz0123456789'), 'abcDEF123_-xyz0123456789')
  for (const h of ['', '#', '#parear=', '#parear=curto', '#parear=<script>alert(1)</script>', '#outro=' + 'a'.repeat(22), '#parear=' + 'a'.repeat(22) + '&x=1', '#parear=' + 'a'.repeat(200)]) assert.equal(logic.parsePairHash(h), null, h)
})

test('PWA: nome do aparelho e erros', () => {
  assert.equal(logic.guessDeviceName('Mozilla/5.0 (Linux; Android 14; 2201123G Build/UKQ1) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'), '2201123G')
  assert.equal(logic.guessDeviceName('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'), 'Celular')
  assert.equal(logic.guessDeviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'iPhone')
  assert.equal(logic.errorKind(0, 'state'), 'network')
  assert.equal(logic.errorKind(401, 'state'), 'revoked')
  assert.equal(logic.errorKind(401, 'pair'), 'code')
  assert.equal(logic.errorKind(429, 'pair'), 'rate')
  assert.equal(logic.errorKind(409, 'pair'), 'limit')
  assert.equal(logic.errorKind(403, 'state'), 'owner')
  assert.equal(logic.errorKind(500, 'state'), 'server')
  assert.match(logic.ERROR_TEXT.revoked, /Conecte de novo pelo QR do notch/)
})

test('PWA: parseState aceita o corpo da ponte e descarta o resto', () => {
  const ok = logic.parseState({ pc: { name: 'AVELL' }, notch: { alive: true }, gameMode: true, claude: { sessions: [{ project: 'p', state: 'waiting', title: 't', extra: 'x' }, { project: 'q', state: 'estranho', title: 1 }] } })
  assert.equal(ok.gameMode, true)
  assert.deepEqual(ok.claude.sessions, [{ project: 'p', state: 'waiting', title: 't' }, { project: 'q', state: 'done', title: '' }])
  for (const bad of [null, 'x', {}, { pc: {}, notch: {}, claude: {} }, { pc: { name: 'a' }, notch: {}, claude: { sessions: 'x' } }]) assert.equal(logic.parseState(bad), null)
})

test('ajuste phone.enabled: padrão desligado, só booleano true liga, página Celular na coluna', () => {
  assert.equal(DEFAULT_SETTINGS.phone.enabled, false)
  assert.equal(normalizeSettings({}).phone.enabled, false)
  assert.equal(normalizeSettings({ phone: { enabled: true } }).phone.enabled, true)
  assert.equal(normalizeSettings({ phone: { enabled: 'sim' } }).phone.enabled, false)
  assert.ok(navPages([]).some((p) => p.id === 'phone'))
  assert.ok(!navPages(['phone']).some((p) => p.id === 'phone'))
  for (const id of ['phone.enabled', 'phone.status', 'phone.pair', 'phone.devices']) assert.ok(SETTING_IDS.includes(id))
})

test('busca: "qr" e "celular" achados com a capacidade; sem ela somem', () => {
  const all = () => true
  const none = (c) => c !== 'phone'
  assert.ok(searchSettings('qr', [], all).entries.some((e) => e.id === 'phone.pair'))
  assert.ok(searchSettings('celular', [], all).entries.some((e) => e.id === 'phone.enabled'))
  assert.equal(searchSettings('qr', [], none).entries.some((e) => e.id === 'phone.pair'), false)
})

// ---------- Celular (parte 2): pedidos do Claude e push na PWA ----------

const baseRequest = { id: 'sess-1-abc', project: 'meu-proj', conversation: 'Conversa', tool: 'Bash', title: 'Rodando comando', target: 'ls -la', kind: 'permission', origin: 'terminal-vscode', createdAt: '2026-12-11T12:00:00.000Z', answerable: true }
const questionRequest = { ...baseRequest, id: 'sess-1-q', kind: 'question', questions: [{ question: 'Qual banco?', header: 'Banco', multiple: false, options: [{ label: 'Oracle', description: 'o de sempre' }, { label: 'Postgres', description: '' }] }, { question: 'Extras?', header: '', multiple: true, options: [{ label: 'Docker', description: '' }, { label: 'CI', description: '' }] }] }
const stateWith = (requests) => ({ pc: { name: 'AVELL' }, notch: { alive: true }, gameMode: false, claude: { sessions: [], requests } })

test('PWA: parseState traz os pedidos e a ponte antiga (sem requests) vira lista vazia', () => {
  const st = logic.parseState(stateWith([baseRequest, questionRequest]))
  assert.deepEqual(st.claude.requests.map((r) => [r.id, r.kind, r.answerable, r.questions.length]), [['sess-1-abc', 'permission', true, 0], ['sess-1-q', 'question', true, 2]])
  assert.equal(st.claude.requests[0].target, 'ls -la')
  assert.deepEqual(logic.parseState({ pc: { name: 'a' }, notch: {}, claude: { sessions: [] } }).claude.requests, [])
})

test('PWA: parseRequests descarta o que não bate (id, tipo, pergunta sem opção) e limita tamanhos e quantidade', () => {
  const bad = [null, 'x', 5, { ...baseRequest, id: '../x' }, { ...baseRequest, id: 'a b' }, { ...baseRequest, id: '' }, { ...baseRequest, kind: 'outro' }, { ...baseRequest, kind: 'question', questions: [] }, { ...baseRequest, kind: 'question', questions: [{ question: 'Q', options: [] }] }, { ...baseRequest, id: 'x'.repeat(65) }]
  assert.deepEqual(logic.parseRequests(bad), [])
  assert.deepEqual(logic.parseRequests('lixo'), [])
  const long = logic.parseRequests([{ ...baseRequest, target: 'x'.repeat(900), title: 'T'.repeat(500), answerable: 'sim' }])[0]
  assert.equal(long.target.length, 300)
  assert.equal(long.title.length, 120)
  assert.equal(long.answerable, false, 'só true literal libera os botões')
  assert.equal(logic.parseRequests(Array.from({ length: 30 }, (_, i) => ({ ...baseRequest, id: `p-${i}` }))).length, 10)
  // pergunta em pedido que não é pergunta é ignorada
  assert.deepEqual(logic.parseRequests([{ ...baseRequest, questions: questionRequest.questions }])[0].questions, [])
})

test('PWA: escolhas de pergunta por índice (simples troca, múltipla liga e desliga) e quando libera "Responder"', () => {
  const [single, multi] = logic.parseRequests([questionRequest])[0].questions
  assert.deepEqual(logic.togglePick(single, [], 1), [1])
  assert.deepEqual(logic.togglePick(single, [1], 0), [0], 'simples: a nova escolha troca a antiga')
  assert.deepEqual(logic.togglePick(single, [0], 0), [0], 'simples: tocar na escolhida não desmarca')
  assert.deepEqual(logic.togglePick(multi, [], 1), [1])
  assert.deepEqual(logic.togglePick(multi, [1], 0), [0, 1], 'múltipla: ordenada')
  assert.deepEqual(logic.togglePick(multi, [0, 1], 0), [1], 'múltipla: tocar de novo desmarca')
  assert.deepEqual(logic.togglePick(single, [0], 9), [0], 'índice fora das opções não faz nada')
  const qs = logic.parseRequests([questionRequest])[0].questions
  assert.equal(logic.canSubmitAnswers(qs, [[], []]), false)
  assert.equal(logic.canSubmitAnswers(qs, [[0], []]), false)
  assert.equal(logic.canSubmitAnswers(qs, [[0], [1]]), true)
  assert.equal(logic.canSubmitAnswers(qs, [[0]]), false)
  assert.equal(logic.canSubmitAnswers(qs, [[5], [0]]), false)
  assert.equal(logic.canSubmitAnswers([], []), false)
})

test('PWA: erros da resposta ao pedido em palavras (já respondido, notch fechado, revogado)', () => {
  assert.equal(logic.answerErrorKind(0, null), 'network')
  assert.equal(logic.answerErrorKind(401, 'token'), 'revoked')
  assert.equal(logic.answerErrorKind(403, 'dono'), 'owner')
  assert.equal(logic.answerErrorKind(409, 'sumiu'), 'gone')
  assert.equal(logic.answerErrorKind(409, 'indisponivel'), 'unavailable')
  assert.equal(logic.answerErrorKind(400, 'resposta'), 'invalid')
  assert.equal(logic.answerErrorKind(500, undefined), 'server')
  assert.match(logic.ERROR_TEXT.gone, /já foi respondido/)
  assert.match(logic.ERROR_TEXT.unavailable, /Modo Jogo/)
})

test('PWA: "há X" do pedido, rótulos e fragmento do toque no aviso', () => {
  const t0 = Date.parse('2026-12-11T12:00:30Z')
  assert.equal(logic.requestAgeText('2026-12-11T12:00:25Z', t0), 'agora')
  assert.equal(logic.requestAgeText('2026-12-11T12:00:00Z', t0), 'há 30 s')
  assert.equal(logic.requestAgeText('2026-12-11T11:57:30Z', t0), 'há 3 min')
  assert.equal(logic.requestAgeText('2026-12-11T10:00:30Z', t0), 'há 2 h')
  assert.equal(logic.requestAgeText('2026-12-11T12:05:00Z', t0), 'agora', 'relógio adiantado não vira negativo')
  assert.equal(logic.requestAgeText('lixo', t0), '')
  assert.equal(logic.KIND_LABEL.permission, 'Pede permissão')
  assert.deepEqual(logic.parseRequestHash('#pedido'), { id: '' })
  assert.deepEqual(logic.parseRequestHash('#pedido=sess-1-abc'), { id: 'sess-1-abc' })
  for (const h of ['', '#', '#pedido=', '#pedido=../x', '#pedido=a b', '#pedidos', '#parear=' + 'a'.repeat(22), '#pedido=' + 'a'.repeat(65)]) assert.equal(logic.parseRequestHash(h), null, h)
  assert.equal(logic.parsePairHash('#pedido'), null)
})

test('PWA: chave VAPID em bytes e de volta; estado do aviso por aparelho', () => {
  const key = 'BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs'
  const bytes = logic.urlBase64ToBytes(key)
  assert.equal(bytes.length, 65)
  assert.equal(bytes[0], 4)
  assert.equal(logic.bytesToUrlBase64(bytes), key)
  assert.equal(logic.bytesToUrlBase64(bytes.buffer), key)
  assert.equal(logic.bytesToUrlBase64(null), '')
  for (const bad of ['', 'curta', 'tem espaço' + 'a'.repeat(20), '<script>' + 'a'.repeat(20), 'a'.repeat(300)]) assert.equal(logic.urlBase64ToBytes(bad), null, bad)
  const s = (supported, permission, subscribed) => logic.pushStatus({ supported, permission, subscribed })
  assert.equal(s(false, 'default', false), 'unsupported')
  assert.equal(s(true, 'unsupported', false), 'unsupported')
  assert.equal(s(true, 'denied', true), 'denied')
  assert.equal(s(true, 'default', false), 'off')
  assert.equal(s(true, 'granted', false), 'off', 'permissão dada mas sem inscrição: dá para ligar')
  assert.equal(s(true, 'granted', true), 'on')
  for (const status of ['unsupported', 'denied', 'off', 'on']) assert.ok(logic.PUSH_TEXT[status].length > 20)
})

test('PWA: service worker mostra só projeto e contagem, nunca ferramenta ou alvo', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const source = readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
  const shown = []
  const handlers = {}
  const registration = { scope: 'https://maquina.falsa.ts.net/', showNotification: async (title, options) => shown.push({ title, ...options }) }
  const self = { addEventListener: (type, fn) => (handlers[type] = fn), skipWaiting() {}, clients: { claim() {}, matchAll: async () => [], openWindow: async (url) => (self.opened = url) }, registration }
  new Function('self', source)(self)
  const push = async (json) => {
    let waited
    handlers.push({ data: { json: () => json }, waitUntil: (p) => (waited = p) })
    await waited
    return shown.at(-1)
  }
  assert.deepEqual((await push({ t: 'claude', n: 1, p: 'meu-proj' })).body, 'meu-proj: um pedido esperando você')
  assert.equal((await push({ t: 'claude', n: 3, p: 'meu-proj' })).body, '3 pedidos esperando você')
  assert.equal((await push({ t: 'claude', n: 1, p: '' })).body, 'Um pedido esperando você')
  const weird = await push({ t: 'claude', n: 'muitos', p: 'x'.repeat(100), alvo: 'SEGREDO', ferramenta: 'Bash' })
  assert.ok(!JSON.stringify(weird).includes('SEGREDO') && !JSON.stringify(weird).includes('Bash'))
  assert.ok(weird.body.length < 70)
  assert.equal(weird.title, 'Claude precisa de você')
  assert.equal(weird.tag, 'claude')
  // payload ilegível ainda mostra o aviso (userVisibleOnly)
  let waited
  handlers.push({ data: { json: () => { throw new Error('x') } }, waitUntil: (p) => (waited = p) })
  await waited
  assert.equal(shown.at(-1).title, 'Claude precisa de você')
  // clique: sem janela aberta abre /#pedido no escopo; com a janela aberta, foca e avisa
  const closed = []
  handlers.notificationclick({ notification: { close: () => closed.push(1) }, waitUntil: (p) => (waited = p) })
  await waited
  assert.equal(self.opened, 'https://maquina.falsa.ts.net/#pedido')
  const messages = []
  self.clients.matchAll = async () => [{ url: 'https://maquina.falsa.ts.net/', focus: async () => messages.push('focus'), postMessage: (m) => messages.push(m) }]
  handlers.notificationclick({ notification: { close: () => closed.push(1) }, waitUntil: (p) => (waited = p) })
  await waited
  assert.deepEqual(messages, [{ t: 'pedido' }, 'focus'])
  assert.equal(closed.length, 2)
})

// ---------- Celular (parte 3): painel com todos os notes ----------

const store = await import('../../src/phone/panel-store.ts')
const api = await import('../../src/phone/phone-api.ts')

const TOKEN_A = 'A'.repeat(43)
const TOKEN_B = 'B'.repeat(43)
const CODE = 'Xk3pQ9vLz2mN8rTdA5bYcw'
const PANEL = 'avell.tail1234.ts.net'

/** localStorage de mentira */
const fakeStorage = (initial = {}) => {
  const data = new Map(Object.entries(initial))
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => void data.set(k, String(v)), removeItem: (k) => void data.delete(k) }
}
const ids = (...list) => { let i = 0; return () => Uint8Array.from(list[i++ % list.length]) }
const tailnetNote = (o = {}) => ({ id: 'aaaa1111', kind: 'tailnet', host: PANEL, label: 'Avell', pcName: 'AVELL', token: TOKEN_A, deviceId: '0123456789abcdef', deviceName: 'Xiaomi', addedAt: '2026-12-11T12:00:00.000Z', ...o })

test('painel: endereço de note só <máquina>.<tailnet>.ts.net (443 ou 8443) ou 127.0.0.1:<porta>; sufixo da tailnet', () => {
  for (const ok of ['avell.tail1234.ts.net', 'thinkpad.tail1234.ts.net:8443', '127.0.0.1:47630', '127.0.0.1:1']) assert.equal(logic.isNoteHost(ok), true, ok)
  for (const bad of ['', 'evil.com', 'avell.tail1234.ts.net:444', 'avell.tail1234.ts.net:443', 'tail1234.ts.net', 'x.avell.tail1234.ts.net', 'avell.tail1234.ts.net.mal.com', 'AVELL.tail1234.ts.net', 'avell.tail1234.ts.net/x', '127.0.0.1', '127.0.0.1:0', '127.0.0.1:99999', 'localhost:47630', 'user@avell.tail1234.ts.net', null, 5]) assert.equal(logic.isNoteHost(bad), false, String(bad))
  assert.equal(logic.hostTailnet('avell.tail1234.ts.net:8443'), 'tail1234.ts.net')
  assert.equal(logic.hostTailnet('127.0.0.1:47631'), '127.0.0.1')
  assert.equal(logic.hostTailnet('evil.com'), null)
  assert.equal(logic.hostLabel('avell.tail1234.ts.net'), 'avell')
})

test('painel: noteUrl só monta /api/... de host de note (o token nunca vai para outro endereço)', () => {
  assert.equal(logic.noteUrl('avell.tail1234.ts.net', '/api/state'), 'https://avell.tail1234.ts.net/api/state')
  assert.equal(logic.noteUrl('thinkpad.tail1234.ts.net:8443', '/api/push/subscribe'), 'https://thinkpad.tail1234.ts.net:8443/api/push/subscribe')
  assert.equal(logic.noteUrl('127.0.0.1:47630', '/api/state'), 'http://127.0.0.1:47630/api/state')
  for (const path of ['/', '/index.html', 'api/state', '/api/../x', '/api/state?x=1', '//evil.com/api/state', 'https://evil.com/api/state', '/api/state#x', '/api/a b']) assert.equal(logic.noteUrl('avell.tail1234.ts.net', path), null, path)
  for (const host of ['evil.com', 'avell.tail1234.ts.net@evil.com', 'avell.tail1234.ts.net/evil', '']) assert.equal(logic.noteUrl(host, '/api/state'), null, host)
})

test('painel: parsePairLink aceita só o link do QR da mesma tailnet; formato, rede e repetido em palavras', () => {
  const link = (host, hash = `#parear=${CODE}`, proto = 'https') => `${proto}://${host}/${hash}`
  assert.deepEqual(logic.parsePairLink(link('thinkpad.tail1234.ts.net'), PANEL), { ok: true, host: 'thinkpad.tail1234.ts.net', code: CODE })
  assert.deepEqual(logic.parsePairLink(`  ${link('thinkpad.tail1234.ts.net:8443')}\n`, PANEL), { ok: true, host: 'thinkpad.tail1234.ts.net:8443', code: CODE }, 'espaços em volta e a porta 8443')
  assert.deepEqual(logic.parsePairLink('HTTPS://ThinkPad.Tail1234.TS.net/#parear=' + CODE, PANEL), { ok: true, host: 'thinkpad.tail1234.ts.net', code: CODE }, 'caixa do host')
  assert.deepEqual(logic.parsePairLink(link('127.0.0.1:47631', undefined, 'http'), '127.0.0.1:47630'), { ok: true, host: '127.0.0.1:47631', code: CODE }, 'teste local: painel e note em 127.0.0.1')
  for (const bad of ['', '   ', 'texto qualquer', 'javascript:alert(1)', link('thinkpad.tail1234.ts.net', ''), link('thinkpad.tail1234.ts.net', '#parear=curto'), link('thinkpad.tail1234.ts.net', `#parear=${CODE}&x=1`), link('thinkpad.tail1234.ts.net', `#pedido=${CODE}`), 'https://thinkpad.tail1234.ts.net/x#parear=' + CODE, 'https://thinkpad.tail1234.ts.net/?a=1#parear=' + CODE, 'https://user:senha@thinkpad.tail1234.ts.net/#parear=' + CODE, link('thinkpad.tail1234.ts.net', undefined, 'http'), link('thinkpad.tail1234.ts.net:444'), link('evil.com'), link('thinkpad.tail1234.ts.net.mal.com'), 'https://thinkpad.tail1234.ts.net/#parear=' + CODE + 'x'.repeat(400)]) {
    const r = logic.parsePairLink(bad, PANEL)
    assert.equal(r.ok, false, bad)
    assert.equal(r.error, 'formato', bad)
  }
  // outra tailnet, ou endereço local com o painel num ts.net (e o contrário)
  assert.deepEqual(logic.parsePairLink(link('thinkpad.taily.ts.net'), PANEL), { ok: false, error: 'rede' })
  assert.deepEqual(logic.parsePairLink(link('127.0.0.1:47631', undefined, 'http'), PANEL), { ok: false, error: 'rede' })
  assert.deepEqual(logic.parsePairLink(link('thinkpad.tail1234.ts.net'), '127.0.0.1:47630'), { ok: false, error: 'rede' })
  // note que já está no painel: devolve host e código para "Conectar de novo"
  assert.deepEqual(logic.parsePairLink(link('thinkpad.tail1234.ts.net'), PANEL, ['thinkpad.tail1234.ts.net']), { ok: false, error: 'repetido', host: 'thinkpad.tail1234.ts.net', code: CODE })
  for (const kind of ['formato', 'rede', 'repetido']) assert.ok(logic.LINK_ERROR_TEXT[kind].length > 20)
})

test('painel: hash do endereço (#nota=, #pedido) e id do note pelo escopo do service worker', () => {
  assert.deepEqual(logic.parseNoteHash('#pedido'), { note: null, request: '' })
  assert.deepEqual(logic.parseNoteHash('#pedido=sess-1-abc'), { note: null, request: 'sess-1-abc' })
  assert.deepEqual(logic.parseNoteHash('#nota=abcd1234'), { note: 'abcd1234', request: null })
  assert.deepEqual(logic.parseNoteHash('#nota=abcd1234&pedido'), { note: 'abcd1234', request: '' })
  assert.deepEqual(logic.parseNoteHash('#nota=abcd1234&pedido=sess-1-abc'), { note: 'abcd1234', request: 'sess-1-abc' })
  for (const h of ['', '#', '#nota=', '#nota=ABCD1234', '#nota=ab', '#nota=abcd1234&x=1', '#nota=abcd1234&pedido=../x', '#nota=abcd1234&pedidos', '#parear=' + CODE, '#nota=' + 'a'.repeat(17)]) assert.equal(logic.parseNoteHash(h), null, h)
  assert.equal(logic.scopeToNoteId('https://avell.tail1234.ts.net/n/abcd1234/'), 'abcd1234')
  for (const s of ['https://avell.tail1234.ts.net/', 'https://avell.tail1234.ts.net/n/abcd1234', 'https://avell.tail1234.ts.net/n/ABCD1234/', 'https://avell.tail1234.ts.net/n/ab/', 'lixo', '']) assert.equal(logic.scopeToNoteId(s), null, s)
})

test('painel: estados do card em palavras, resumo do Claude e data', () => {
  assert.equal(logic.cardStateFromError('network'), 'network')
  assert.equal(logic.cardStateFromError('revoked'), 'revoked')
  assert.equal(logic.cardStateFromError('owner'), 'owner')
  assert.equal(logic.cardStateFromError('server'), 'error')
  assert.equal(logic.CARD_TEXT.network, 'Fora de alcance (desligado ou sem Tailscale)')
  assert.equal(logic.CARD_TEXT.owner, 'Conta do Tailscale diferente')
  assert.equal(logic.CARD_TEXT.offline, 'Sem Tailscale (PC da empresa)')
  assert.match(logic.CARD_TEXT.revoked, /Conecte de novo/)
  const s = (state) => ({ project: 'p', title: '', state })
  assert.equal(logic.claudeSummary([]), 'Nenhuma sessão do Claude aberta')
  assert.equal(logic.claudeSummary([s('working'), s('working'), s('waiting'), s('done')]), '1 esperando você · 2 trabalhando · 1 pronto')
  assert.equal(logic.claudeSummary([s('done'), s('done')]), '2 prontos')
  assert.equal(logic.dateText('2026-12-11T15:00:00.000Z').length, 10)
  assert.equal(logic.dateText('lixo'), '')
  assert.equal(logic.dateText(''), '')
})

test('painel: lista guardada no aparelho — JSON quebrado vira vazio, formato ruim é descartado, sem id nem endereço repetido, até 8', () => {
  assert.deepEqual(store.parsePanel(null), [])
  assert.deepEqual(store.parsePanel('{nao'), [])
  assert.deepEqual(store.parsePanel('[]'), [])
  assert.deepEqual(store.parsePanel(JSON.stringify({ v: 2, notes: [tailnetNote()] })), [], 'versão desconhecida')
  assert.deepEqual(store.parsePanel(JSON.stringify({ v: 1, notes: 'x' })), [])
  const raw = JSON.stringify({
    v: 1,
    notes: [
      tailnetNote(),
      tailnetNote({ id: 'bbbb2222' }), // endereço repetido
      tailnetNote({ id: 'aaaa1111', host: 'thinkpad.tail1234.ts.net' }), // id repetido
      tailnetNote({ id: 'cccc3333', host: 'evil.com' }),
      tailnetNote({ id: 'dddd4444', host: 'b.tail1234.ts.net', token: 'curto' }),
      tailnetNote({ id: 'ee', host: 'c.tail1234.ts.net' }), // id curto
      { id: 'ffff6666', kind: 'estranho' },
      null,
      'texto',
      { id: 'gggg7777', kind: 'offline', label: '  Think<Pad>\n ', addedAt: '2026-12-11T12:00:00.000Z', token: 'NAO-GUARDA' },
      tailnetNote({ id: 'hhhh8888', host: 'd.tail1234.ts.net', deviceId: '../x', label: '', pcName: 'P'.repeat(200) }),
    ],
  })
  const notes = store.parsePanel(raw)
  assert.deepEqual(notes.map((n) => n.id), ['aaaa1111', 'gggg7777', 'hhhh8888'])
  assert.equal(notes[1].kind, 'offline')
  assert.equal(notes[1].label, 'Think Pad')
  assert.ok(!('token' in notes[1]), 'note sem Tailscale não guarda token')
  assert.equal(notes[2].deviceId, '', 'id de aparelho fora do formato vira vazio')
  assert.equal(notes[2].label, 'd', 'sem nome: o primeiro rótulo do endereço')
  assert.equal(notes[2].pcName.length, 60)
  const many = Array.from({ length: 12 }, (_, i) => tailnetNote({ id: `nnnn000${(i + 1).toString(16)}`.slice(0, 8), host: `m${i}.tail1234.ts.net` }))
  assert.equal(store.parsePanel(JSON.stringify({ v: 1, notes: many })).length, 8)
})

test('painel: migração do token da parte 1 vira o note do endereço aberto e as chaves antigas somem', () => {
  const s = fakeStorage({ [store.LEGACY_TOKEN_KEY]: TOKEN_A, [store.LEGACY_PC_KEY]: 'AVELL' })
  const notes = store.loadPanel(s, PANEL, { now: () => Date.parse('2026-12-11T12:00:00Z'), random: ids([0xde, 0xad, 0xbe, 0xef]) })
  assert.equal(notes.length, 1)
  assert.deepEqual({ ...notes[0] }, { id: 'deadbeef', kind: 'tailnet', host: PANEL, label: 'AVELL', pcName: 'AVELL', token: TOKEN_A, deviceId: '', deviceName: '', addedAt: '2026-12-11T12:00:00.000Z' })
  assert.equal(s.data.has(store.LEGACY_TOKEN_KEY), false)
  assert.equal(s.data.has(store.LEGACY_PC_KEY), false)
  assert.equal(JSON.parse(s.data.get(store.PANEL_KEY)).notes[0].token, TOKEN_A)
  // segunda abertura: nada muda
  assert.deepEqual(store.loadPanel(s, PANEL).map((n) => n.id), ['deadbeef'])
  // token velho em formato ruim ou endereço que não é de note: some sem virar note
  const bad = fakeStorage({ [store.LEGACY_TOKEN_KEY]: 'curto' })
  assert.deepEqual(store.loadPanel(bad, PANEL), [])
  assert.equal(bad.data.has(store.LEGACY_TOKEN_KEY), false)
  const wrongHost = fakeStorage({ [store.LEGACY_TOKEN_KEY]: TOKEN_A })
  assert.deepEqual(store.loadPanel(wrongHost, 'evil.com'), [])
  // já existe note desse endereço: não duplica
  const dup = fakeStorage({ [store.PANEL_KEY]: JSON.stringify({ v: 1, notes: [tailnetNote({ token: TOKEN_B })] }), [store.LEGACY_TOKEN_KEY]: TOKEN_A })
  assert.deepEqual(store.loadPanel(dup, PANEL).map((n) => n.token), [TOKEN_B])
  // sem armazenamento que grave: as chaves velhas ficam (a migração repete na próxima)
  const broken = { ...fakeStorage({ [store.LEGACY_TOKEN_KEY]: TOKEN_A }), setItem() { throw new Error('cheio') } }
  assert.equal(store.loadPanel(broken, PANEL).length, 1)
  assert.equal(broken.getItem(store.LEGACY_TOKEN_KEY), TOKEN_A)
})

test('painel: adicionar (mesmo endereço troca o acesso), sem Tailscale, limite de 8, remover e renomear', () => {
  const deps = (...n) => ({ now: () => Date.parse('2026-12-11T12:00:00Z'), random: ids(...n) })
  let r = store.addTailnetNote([], { host: PANEL, token: TOKEN_A, pcName: 'AVELL', deviceId: '0123456789abcdef', deviceName: ' Xiaomi\n2201 ' }, deps([1, 2, 3, 4]))
  assert.ok(r.ok)
  assert.equal(r.id, '01020304')
  assert.equal(r.notes[0].deviceName, 'Xiaomi 2201')
  assert.equal(r.notes[0].label, 'AVELL')
  const renamed = store.renameNote(r.notes, r.id, '  Casa  ')
  assert.equal(renamed[0].label, 'Casa')
  assert.equal(store.renameNote(renamed, r.id, '   ')[0].label, PANEL.split('.')[0], 'nome vazio volta ao padrão')
  assert.equal(store.renameNote(renamed, 'inexistente', 'x')[0].label, 'Casa')
  // conectar de novo: mesmo endereço, mesmo id e nome, token novo
  const again = store.addTailnetNote(renamed, { host: PANEL, token: TOKEN_B, pcName: '', deviceId: '', deviceName: 'Outro' }, deps([9, 9, 9, 9]))
  assert.ok(again.ok && again.id === r.id && again.notes.length === 1)
  assert.equal(again.notes[0].token, TOKEN_B)
  assert.equal(again.notes[0].label, 'Casa')
  assert.equal(again.notes[0].pcName, 'AVELL')
  // sem Tailscale
  const off = store.addOfflineNote(again.notes, 'ThinkPad', deps([5, 6, 7, 8]))
  assert.ok(off.ok)
  assert.deepEqual({ ...off.notes[1] }, { id: '05060708', kind: 'offline', label: 'ThinkPad', addedAt: '2026-12-11T12:00:00.000Z' })
  assert.equal(store.addOfflineNote(off.notes, '  ', deps([1, 1, 1, 1]))?.notes?.[2]?.label, 'PC sem Tailscale')
  // id repetido: sorteia de novo
  const dupId = store.addOfflineNote(off.notes, 'Outro', { random: ids([5, 6, 7, 8], [10, 11, 12, 13]) })
  assert.equal(dupId.id, '0a0b0c0d')
  // limite de 8
  let list = []
  for (let i = 0; i < 8; i++) list = store.addTailnetNote(list, { host: `m${i}.tail1234.ts.net`, token: TOKEN_A, pcName: '', deviceId: '', deviceName: '' }, { random: ids([i + 1, 0, 0, 0]) }).notes
  assert.equal(list.length, store.MAX_NOTES)
  assert.deepEqual(store.addTailnetNote(list, { host: 'novo.tail1234.ts.net', token: TOKEN_A, pcName: '', deviceId: '', deviceName: '' }), { ok: false, error: 'limite' })
  assert.deepEqual(store.addOfflineNote(list, 'x'), { ok: false, error: 'limite' })
  assert.equal(store.addTailnetNote(list, { host: 'm3.tail1234.ts.net', token: TOKEN_B, pcName: '', deviceId: '', deviceName: '' }).ok, true, 'trocar o acesso de um existente vale mesmo cheio')
  assert.equal(store.removeNote(list, list[0].id).length, 7)
  assert.equal(store.panelNote(list, 'm2.tail1234.ts.net').host, 'm2.tail1234.ts.net')
  assert.equal(store.panelNote(list, 'outro.tail1234.ts.net'), undefined)
  // ida e volta pelo armazenamento
  const s = fakeStorage()
  assert.equal(store.savePanel(s, list), true)
  assert.deepEqual(store.loadPanel(s, PANEL).map((n) => n.id), list.map((n) => n.id))
  assert.match(store.MAX_NOTES_TEXT, /8 notes/)
})

test('painel: o token de um note só vai para o endereço dele (cliente HTTP com fetch falso)', async () => {
  const calls = []
  const realFetch = globalThis.fetch
  const realWindow = globalThis.window
  globalThis.window = { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) }
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    const ok = (status, body) => ({ status, json: async () => body })
    if (String(url).endsWith('/api/state')) return ok(200, { pc: { name: 'B' }, notch: { alive: true }, gameMode: false, claude: { sessions: [], requests: [] } })
    if (String(url).endsWith('/api/pair')) return ok(200, { token: TOKEN_B, deviceId: '0123456789abcdef', pcName: 'B' })
    if (String(url).endsWith('/api/device')) return ok(204, null)
    return ok(401, null)
  }
  try {
    const a = { host: PANEL, token: TOKEN_A }
    const b = { host: 'thinkpad.tail1234.ts.net', token: TOKEN_B }
    assert.equal((await api.fetchState(b)).ok, true)
    assert.equal((await api.fetchState(a)).ok, true)
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/state')
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN_B}`)
    assert.equal(calls[1].url, `https://${PANEL}/api/state`)
    assert.equal(calls[1].init.headers.Authorization, `Bearer ${TOKEN_A}`)
    for (const c of calls) {
      assert.equal(c.init.credentials, 'omit')
      assert.equal(c.init.redirect, 'error')
      assert.equal(c.init.referrerPolicy, 'no-referrer')
      assert.equal(c.init.cache, 'no-store')
      assert.ok(c.init.signal, 'tem tempo limite')
      assert.ok(!JSON.stringify(c.init.headers).includes(c.url.includes('thinkpad') ? TOKEN_A : TOKEN_B), 'nunca o token do outro note')
    }
    // pareamento sem token, no endereço do QR
    const paired = await api.pair('thinkpad.tail1234.ts.net', CODE, 'Xiaomi')
    assert.deepEqual(paired, { ok: true, data: { token: TOKEN_B, pcName: 'B', deviceId: '0123456789abcdef' } })
    assert.equal(calls.at(-1).init.headers.Authorization, undefined)
    // remover do painel: 204 e 401 valem como removido
    assert.equal((await api.removeDevice(b)).ok, true)
    assert.equal(calls.at(-1).init.method, 'DELETE')
    // endereço que não é de note: nenhuma chamada, nenhum token enviado
    const before = calls.length
    assert.deepEqual(await api.fetchState({ host: 'evil.com', token: TOKEN_A }), { ok: false, error: 'network' })
    assert.deepEqual(await api.pair('evil.com', CODE, 'x'), { ok: false, error: 'network' })
    assert.equal(calls.length, before)
    // sem resposta (rede): "network"; remover sem resposta não conta como removido
    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch')
    }
    assert.deepEqual(await api.fetchState(b), { ok: false, error: 'network' })
    assert.deepEqual(await api.removeDevice(b), { ok: false, error: 'network' })
  } finally {
    globalThis.fetch = realFetch
    globalThis.window = realWindow
  }
})

/** Service worker do arquivo de verdade com um escopo dado (raiz = note do painel; ./n/<id>/ = outro note) */
async function loadSw(scope) {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const source = readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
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

test('painel: service worker de outro note usa o escopo ./n/<id>/ — aviso separado por note e toque que abre o note certo', async () => {
  const note = await loadSw('https://avell.tail1234.ts.net/n/abcd1234/')
  await note.run('push', { data: { json: () => ({ t: 'claude', n: 2, p: 'meu-proj' }) } })
  assert.equal(note.shown.at(-1).tag, 'claude-abcd1234', 'um aviso por note: não troca o do note do painel')
  assert.equal(note.shown.at(-1).body, '2 pedidos esperando você')
  assert.equal(note.shown.at(-1).title, 'Claude precisa de você')
  // toque sem janela aberta: abre o painel (raiz) já no note certo
  await note.run('notificationclick', { notification: { close() {} } })
  assert.equal(note.self.opened, 'https://avell.tail1234.ts.net/#nota=abcd1234&pedido')
  assert.deepEqual(logic.parseNoteHash(new URL(note.self.opened).hash), { note: 'abcd1234', request: '' })
  // com a janela do painel aberta: foca e diz de qual note foi o toque
  const messages = []
  note.self.clients.matchAll = async () => [
    { url: 'https://avell.tail1234.ts.net/', focus: async () => messages.push('focus'), postMessage: (m) => messages.push(m) },
    { url: 'https://outro.site/', focus: async () => messages.push('errado'), postMessage: () => messages.push('errado') },
  ]
  await note.run('notificationclick', { notification: { close() {} } })
  assert.deepEqual(messages, [{ t: 'pedido', note: 'abcd1234' }, 'focus'])
  // o service worker do note do painel (raiz) segue como na parte 2
  const root = await loadSw('https://avell.tail1234.ts.net/')
  await root.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: '' }) } })
  assert.equal(root.shown.at(-1).tag, 'claude')
  await root.run('notificationclick', { notification: { close() {} } })
  assert.equal(root.self.opened, 'https://avell.tail1234.ts.net/#pedido')
  // o escopo que o app registra e o que o service worker lê são o mesmo: scopeToNoteId concorda
  assert.equal(logic.scopeToNoteId('https://avell.tail1234.ts.net/n/abcd1234/'), 'abcd1234')
})

test('Ajustes › Celular: PC sem Tailscale diz como aparece no painel e que não se instala na empresa', () => {
  assert.match(phone.NO_TAILSCALE_HINT, /fora da rede/)
  assert.match(phone.NO_TAILSCALE_HINT, /não instale o Tailscale/)
  assert.ok(!/funnel/i.test(phone.NO_TAILSCALE_HINT))
})

// ---------- Celular › Controlar o PC (parte 4) ----------

const PC_OK = {
  pc: { cpu: 12, ram: 48, battery: { pct: 81, plugged: true, charging: true }, volume: 35, muted: false, micMuted: false, powerMode: 'balanced', avell: { mode: 'Balance', busy: false }, gameBusy: false },
  problem: null,
  claude: { accounts: [{ plan: 'Max 20x', windows: [{ id: '5h', label: '5 h', used: 42.3, resetsAt: '2026-12-12T15:00:00.000Z' }, { id: 'semana', label: 'Semana', used: 18, resetsAt: null }] }] },
}

test('parsePc: estado bom, problema do PC, cota e o que não bate com o formato', () => {
  const ok = control.parsePc(PC_OK)
  assert.equal(ok.problem, null)
  assert.deepEqual(ok.pc.battery, { pct: 81, plugged: true, charging: true })
  assert.deepEqual([ok.pc.cpu, ok.pc.ram, ok.pc.volume, ok.pc.muted, ok.pc.micMuted, ok.pc.powerMode, ok.pc.avell.mode], [12, 48, 35, false, false, 'balanced', 'Balance'])
  assert.deepEqual(ok.accounts[0].windows.map((w) => [w.id, w.used, w.resetsAt]), [['5h', 42.3, '2026-12-12T15:00:00.000Z'], ['semana', 18, null]])
  // notch fechado: sem estado, com o problema, e a cota continua
  const closed = control.parsePc({ pc: null, problem: 'fechado', claude: PC_OK.claude })
  assert.deepEqual([closed.pc, closed.problem, closed.accounts.length], [null, 'fechado', 1])
  for (const problem of ['desligada', 'sem-resposta', 'host']) assert.equal(control.parsePc({ pc: null, problem, claude: { accounts: [] } }).problem, problem)
  // formato quebrado
  for (const bad of [null, undefined, 5, 'x', [], {}, { pc: null, problem: null }, { pc: null, problem: 'texto-livre' }, { pc: 'x', problem: null }]) assert.equal(control.parsePc(bad), null, JSON.stringify(bad))
  // campos fora da faixa viram null, nada de campo desconhecido
  const odd = control.parsePc({ pc: { cpu: 101, ram: -1, battery: { pct: 200 }, volume: 35.4, muted: 'sim', micMuted: null, powerMode: 'turbo', avell: { mode: 'Hack', busy: 'sim' }, gameBusy: 1, segredo: 'X' }, problem: null, claude: { accounts: [{ plan: 'A'.repeat(40), windows: [{ id: 'estranha', used: 5 }, { id: '5h', used: 'muito' }, { id: '5h', used: 250, resetsAt: 'ontem' }] }, { plan: '', windows: [] }, 'lixo'] } })
  assert.deepEqual(odd.pc, { cpu: null, ram: null, battery: null, volume: 35, muted: null, micMuted: null, powerMode: null, avell: { mode: null, busy: false }, gameBusy: false })
  assert.equal(JSON.stringify(odd).includes('segredo'), false)
  assert.deepEqual(odd.accounts, [{ plan: 'A'.repeat(24), windows: [{ id: '5h', label: '5h', used: 100, resetsAt: null }] }])
  // sem Avell e sem bateria (desktop)
  const desk = control.parsePc({ pc: { ...PC_OK.pc, battery: null, avell: null }, problem: null, claude: {} })
  assert.deepEqual([desk.pc.battery, desk.pc.avell, desk.accounts], [null, null, []])
})

test('controlErrorKind: cada resposta de erro vira uma frase em palavras', () => {
  const k = control.controlErrorKind
  assert.equal(k(0, null), 'network')
  assert.equal(k(401, { error: 'token' }), 'revoked')
  assert.equal(k(403, { error: 'dono' }), 'owner')
  assert.equal(k(409, 'fechado'), 'closed')
  assert.equal(k(409, 'desligada'), 'off')
  assert.equal(k(409, 'jogo'), 'game')
  assert.equal(k(409, 'modulo'), 'module')
  assert.equal(k(409, 'falhou'), 'failed')
  assert.equal(k(409, 'qualquer-outra'), 'failed')
  assert.equal(k(429, 'limite'), 'limit')
  assert.equal(k(504, 'velho'), 'timeout')
  assert.equal(k(504, 'sem-resposta'), 'timeout')
  assert.equal(k(400, 'confirmacao'), 'invalid')
  assert.equal(k(413, 'grande'), 'invalid')
  assert.equal(k(502, 'host'), 'server')
  assert.equal(k(500, 'interno'), 'server')
  for (const kind of ['revoked', 'network', 'owner', 'closed', 'off', 'game', 'module', 'failed', 'limit', 'timeout', 'invalid', 'server']) {
    assert.ok(control.CONTROL_ERROR_TEXT[kind].length > 10, kind)
    assert.ok(!/^(error|erro|undefined)/i.test(control.CONTROL_ERROR_TEXT[kind]), kind)
  }
  for (const p of ['fechado', 'desligada', 'sem-resposta', 'host']) assert.ok(control.PROBLEM_TEXT[p].length > 10, p)
  assert.match(control.CONTROL_ERROR_TEXT.off, /Ajustes › Sobre/)
  assert.match(control.CONTROL_ERROR_TEXT.game, /Modo Jogo/)
})

test('clampVolume, batteryText, resetsInText e usageTone', () => {
  assert.deepEqual([-5, 0, 33.4, 33.6, 100, 140, NaN, Infinity].map(control.clampVolume), [0, 0, 33, 34, 100, 100, 0, 0])
  assert.equal(control.batteryText({ pct: 81, plugged: true, charging: true }), '81% · na tomada, carregando')
  assert.equal(control.batteryText({ pct: 100, plugged: true, charging: false }), '100% · na tomada')
  assert.equal(control.batteryText({ pct: 20, plugged: false, charging: false }), '20% · na bateria')
  const now = Date.parse('2026-12-12T12:00:00Z')
  const at = (ms) => new Date(now + ms).toISOString()
  assert.equal(control.resetsInText(at(30e3), now), '1 min')
  assert.equal(control.resetsInText(at(12 * 60e3), now), '12 min')
  assert.equal(control.resetsInText(at(130 * 60e3), now), '2 h 10 min')
  assert.equal(control.resetsInText(at(5 * 3600e3 + 5 * 60e3), now), '5 h 05 min')
  assert.equal(control.resetsInText(at(28 * 3600e3), now), '1 d 4 h')
  assert.equal(control.resetsInText(at(-1000), now), '')
  assert.equal(control.resetsInText(null, now), '')
  assert.equal(control.resetsInText('lixo', now), '')
  assert.deepEqual([0, 69.9, 70, 89.9, 90, 100].map(control.usageTone), ['ok', 'ok', 'warn', 'warn', 'high', 'high'])
})

test('ações da PWA existem na lista da ponte e no api.ps1 (nada fora da lista branca)', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const here = (p) => fileURLToPath(new URL(p, import.meta.url))
  const bridge = readFileSync(here('../../../phone/actions.js'), 'utf8')
  const host = readFileSync(here('../../../host/api.ps1'), 'utf8')
  const ui = readFileSync(here('../../src/phone/control-logic.ts'), 'utf8')
  const typeBlock = ui.slice(ui.indexOf('export type ControlAction'), ui.indexOf('export interface ActionBody'))
  const actions = [...typeBlock.matchAll(/'([\w.]+)'/g)].map((m) => m[1])
  assert.ok(actions.length >= 15, String(actions.length))
  for (const id of actions) {
    assert.ok(bridge.includes(`['${id}',`), `${id} falta na lista da ponte`)
    assert.ok(host.includes(`'${id}'`), `${id} falta no api.ps1`)
    assert.ok(!id.startsWith('notch.'), id)
  }
  // o painel de energia, do Avell, de Modo Jogo, mídia e som: tudo que a tela oferece está no tipo
  const screen = readFileSync(here('../../src/phone/control.tsx'), 'utf8')
  for (const id of ['media.previous', 'media.playPause', 'media.next', 'sound.muteToggle', 'sound.volume', 'mic.muteToggle', 'game.on', 'game.off', 'windows.lock']) assert.ok(screen.includes(id), id)
  assert.ok(screen.includes('confirm: true'), 'ligar o Modo Jogo manda a confirmação')
  assert.ok(!/game\.toggle/.test(screen), 'a tela nunca usa o toggle (liga sem perguntar)')
})

test('controlar o PC: cliente HTTP manda só o corpo da lista e o token só ao endereço do note (fetch falso)', async () => {
  const calls = []
  const realFetch = globalThis.fetch
  const realWindow = globalThis.window
  globalThis.window = { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) }
  /** @type {{ status: number, body: unknown }} */
  let reply = { status: 200, body: { ok: true } }
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return { status: reply.status, json: async () => reply.body }
  }
  const note = { host: 'thinkpad.tail1234.ts.net', token: 'T'.repeat(43) }
  try {
    // estado do PC
    reply = { status: 200, body: PC_OK }
    const pc = await api.fetchPc(note)
    assert.equal(pc.ok, true)
    assert.equal(pc.data.pc.cpu, 12)
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/pc')
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${note.token}`)
    reply = { status: 200, body: { lixo: true } }
    assert.deepEqual(await api.fetchPc(note), { ok: false, error: 'server' })
    reply = { status: 401, body: { error: 'token' } }
    assert.deepEqual(await api.fetchPc(note), { ok: false, error: 'revoked' })
    reply = { status: 403, body: { error: 'dono' } }
    assert.deepEqual(await api.fetchPc(note), { ok: false, error: 'owner' })

    // ação: POST com o corpo exato; confirmação só no Modo Jogo
    calls.length = 0
    reply = { status: 200, body: { ok: true } }
    assert.deepEqual(await api.sendAction(note, { action: 'sound.volume', value: 40 }), { ok: true })
    assert.deepEqual(await api.sendAction(note, { action: 'game.on', confirm: true }), { ok: true })
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/action')
    assert.equal(calls[0].init.method, 'POST')
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json')
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${note.token}`)
    assert.deepEqual(JSON.parse(calls[0].init.body), { action: 'sound.volume', value: 40 })
    assert.deepEqual(JSON.parse(calls[1].init.body), { action: 'game.on', confirm: true })
    for (const c of calls) {
      assert.equal(c.init.credentials, 'omit')
      assert.equal(c.init.redirect, 'error')
      assert.equal(c.init.referrerPolicy, 'no-referrer')
    }

    // erros em palavras
    const err = async (status, body) => {
      reply = { status, body }
      const r = await api.sendAction(note, { action: 'media.next' })
      assert.equal(r.ok, false)
      return r.error
    }
    assert.equal(await err(409, { error: 'fechado' }), 'closed')
    assert.equal(await err(409, { error: 'desligada' }), 'off')
    assert.equal(await err(409, { error: 'jogo' }), 'game')
    assert.equal(await err(429, { error: 'limite' }), 'limit')
    assert.equal(await err(504, { error: 'sem-resposta' }), 'timeout')
    assert.equal(await err(401, { error: 'token' }), 'revoked')
    assert.equal(await err(502, { error: 'host' }), 'server')
    // nada do corpo do erro vai parar na tela: o resultado só tem o tipo
    reply = { status: 409, body: { error: 'jogo', texto: 'SEGREDO' } }
    assert.deepEqual(await api.sendAction(note, { action: 'media.next' }), { ok: false, error: 'game' })

    // endereço que não é de note: nenhuma chamada, nenhum token enviado
    const before = calls.length
    assert.deepEqual(await api.sendAction({ host: 'evil.com', token: note.token }, { action: 'media.next' }), { ok: false, error: 'network' })
    assert.deepEqual(await api.fetchPc({ host: 'evil.com', token: note.token }), { ok: false, error: 'network' })
    assert.equal(calls.length, before)
  } finally {
    globalThis.fetch = realFetch
    globalThis.window = realWindow
  }
})
