// Celular (parte 1): lógica pura dos Ajustes (lib/phone.ts), da PWA (phone/phone-logic.ts), QR e o ajuste phone.enabled
// Rodar (em notch2/ui): node --test tools/testes/phone.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const phone = await import('../../src/lib/phone.ts')
const logic = await import('../../src/phone/phone-logic.ts')
const control = await import('../../src/phone/control-logic.ts')
const battery = await import('../../src/phone/battery-logic.ts')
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
  assert.deepEqual(ok.claude.sessions, [{ project: 'p', state: 'waiting', title: 't', activity: null, since: null }, { project: 'q', state: 'done', title: '', activity: null, since: null }])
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
async function loadSw(scope, extra = {}) {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const source = readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
  const shown = []
  const handlers = {}
  const self = { opened: null, addEventListener: (type, fn) => (handlers[type] = fn), skipWaiting() {}, clients: { claim() {}, matchAll: async () => [], openWindow: async (url) => (self.opened = url) }, registration: { scope, showNotification: async (title, options) => shown.push({ title, ...options }) }, ...extra }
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

// ---------- Celular › Avisos do Claude mais claros e respondíveis ----------

const swSync = await import('../../src/phone/sw-notes.ts')

/** IndexedDB de mentira, só o que o sw.js e o sw-notes.ts usam: open (com upgrade), transaction com getAll/clear/put. A mesma instância serve à página (que grava) e ao SW (que lê) */
function fakeIndexedDb() {
  const data = new Map()
  const keys = new Map()
  const later = (fn) => setTimeout(fn, 0)
  const db = {
    objectStoreNames: { contains: (name) => data.has(name) },
    createObjectStore(name, options) {
      data.set(name, new Map())
      keys.set(name, options.keyPath)
      return {}
    },
    close() {},
    transaction(name) {
      const rows = data.get(name)
      const tx = { oncomplete: null, onerror: null, onabort: null, pending: 0 }
      const run = (compute) => {
        const req = { result: undefined, error: null, onsuccess: null, onerror: null }
        const result = compute()
        tx.pending++
        later(() => {
          req.result = result
          req.onsuccess?.({ target: req })
          if (--tx.pending === 0) later(() => tx.oncomplete?.())
        })
        return req
      }
      const store = {
        getAll: () => run(() => [...rows.values()].map((v) => structuredClone(v))),
        clear: () => run(() => void rows.clear()),
        put: (value) => run(() => void rows.set(value[keys.get(name)], structuredClone(value))),
      }
      tx.objectStore = () => store
      return tx
    },
  }
  return {
    data,
    open() {
      const req = { result: db, error: null, onupgradeneeded: null, onsuccess: null, onerror: null }
      later(() => {
        if (!data.has('notes')) req.onupgradeneeded?.({ target: req })
        req.onsuccess?.({ target: req })
      })
      return req
    },
  }
}

const THINKPAD = 'thinkpad.tail1234.ts.net'
const panelNotes = () => [
  tailnetNote({ id: 'aaaa1111', host: PANEL, label: 'Avell', token: TOKEN_A }),
  tailnetNote({ id: 'bbbb2222', host: THINKPAD, label: 'ThinkPad', token: TOKEN_B }),
  { id: 'cccc3333', kind: 'offline', label: 'PC da empresa', addedAt: '2026-12-11T12:00:00.000Z' },
]
const pushOf = (json) => ({ data: { json: () => json } })

test('avisos: o app guarda no IndexedDB só id, endereço, nome e token dos notes com conexão (o sem Tailscale não entra) e o service worker usa os mesmos nomes', async () => {
  assert.deepEqual(swSync.swNotes(panelNotes()), [
    { id: 'aaaa1111', host: PANEL, label: 'Avell', token: TOKEN_A },
    { id: 'bbbb2222', host: THINKPAD, label: 'ThinkPad', token: TOKEN_B },
  ])
  const idb = fakeIndexedDb()
  assert.equal(await swSync.syncSwNotes(panelNotes(), idb), true)
  assert.deepEqual([...idb.data.get('notes').keys()].sort(), ['aaaa1111', 'bbbb2222'])
  // o note que sai do painel sai do banco junto; renomear e trocar o token regravam
  assert.equal(await swSync.syncSwNotes([tailnetNote({ label: 'Avell novo', token: TOKEN_B })], idb), true)
  assert.deepEqual([...idb.data.get('notes').values()], [{ id: 'aaaa1111', host: PANEL, label: 'Avell novo', token: TOKEN_B }])
  assert.equal(await swSync.syncSwNotes([], idb), true)
  assert.equal(idb.data.get('notes').size, 0, 'painel vazio = banco vazio')
  // sem IndexedDB ou com erro: false, sem lançar
  assert.equal(await swSync.syncSwNotes(panelNotes(), undefined), false)
  assert.equal(await swSync.syncSwNotes(panelNotes(), { open: () => { throw new Error('negado') } }), false)
  // nomes iguais nos dois lados (o sw.js é um arquivo solto: não importa nada do app)
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const sw = readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
  assert.ok(sw.includes("const DB_NAME = '" + swSync.SW_DB_NAME + "'"))
  assert.ok(sw.includes('const DB_VERSION = ' + swSync.SW_DB_VERSION))
  assert.ok(sw.includes("const STORE = '" + swSync.SW_STORE + "'"))
})

test('avisos: título "<nome do note> · Claude precisa de você" pelo nome guardado; sem nome guardado, o título de antes', async () => {
  const idb = fakeIndexedDb()
  await swSync.syncSwNotes(panelNotes(), idb)
  const root = await loadSw('https://' + PANEL + '/', { indexedDB: idb })
  await root.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: 'win-notch-gs' }) } })
  assert.equal(root.shown.at(-1).title, 'Avell · Claude precisa de você', 'o note da raiz é o do endereço da página')
  assert.equal(root.shown.at(-1).body, 'win-notch-gs: um pedido esperando você')
  assert.equal(root.shown.at(-1).tag, 'claude')
  // o aviso do ThinkPad diz ThinkPad (era o endereço do Avell que aparecia no Android)
  const think = await loadSw('https://' + PANEL + '/n/bbbb2222/', { indexedDB: idb })
  await think.run('push', { data: { json: () => ({ t: 'claude', n: 2, p: 'x' }) } })
  assert.equal(think.shown.at(-1).title, 'ThinkPad · Claude precisa de você')
  assert.equal(think.shown.at(-1).tag, 'claude-bbbb2222')
  assert.equal(think.shown.at(-1).body, '2 pedidos esperando você')
  // renomear no painel muda o título do aviso seguinte
  await swSync.syncSwNotes(panelNotes().map((n) => (n.id === 'bbbb2222' ? { ...n, label: 'Trabalho' } : n)), idb)
  await think.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: '' }) } })
  assert.equal(think.shown.at(-1).title, 'Trabalho · Claude precisa de você')
  // note removido do painel, banco vazio, escopo sem registro e sem IndexedDB: título simples
  await swSync.syncSwNotes(panelNotes().filter((n) => n.id !== 'bbbb2222'), idb)
  await think.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: '' }) } })
  assert.equal(think.shown.at(-1).title, 'Claude precisa de você')
  const other = await loadSw('https://' + PANEL + '/n/zzzz9999/', { indexedDB: idb })
  await other.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: '' }) } })
  assert.equal(other.shown.at(-1).title, 'Claude precisa de você')
  const broken = await loadSw('https://' + PANEL + '/', { indexedDB: { open: () => { throw new Error('negado') } } })
  await broken.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: '' }) } })
  assert.equal(broken.shown.at(-1).title, 'Claude precisa de você')
  // endereço fora do formato no banco nunca vira nome nem destino
  idb.data.get('notes').set('aaaa1111', { id: 'aaaa1111', host: 'evil.example.com', label: 'Falso', token: TOKEN_A })
  await root.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: '', id: 'sess-1-abc' }) } })
  assert.equal(root.shown.at(-1).title, 'Claude precisa de você')
  assert.equal(root.shown.at(-1).actions, undefined)
})

test('avisos: Permitir e Negar só com UM pedido de permissão (id no payload) e o token do note guardado; o aviso nunca leva ferramenta nem alvo', async () => {
  const idb = fakeIndexedDb()
  await swSync.syncSwNotes(panelNotes(), idb)
  const root = await loadSw('https://' + PANEL + '/', { indexedDB: idb })
  await root.run('push', { data: { json: () => ({ t: 'claude', n: 1, p: 'win-notch-gs', id: 'sess-1-abc', alvo: 'SEGREDO', ferramenta: 'Bash', titulo: 'SEGREDO-TITULO' }) } })
  const one = root.shown.at(-1)
  assert.deepEqual(one.actions, [{ action: 'allow', title: 'Permitir' }, { action: 'deny', title: 'Negar' }])
  assert.deepEqual(one.data, { id: 'sess-1-abc' })
  assert.ok(!JSON.stringify(one).includes('SEGREDO') && !JSON.stringify(one).includes('Bash'))
  // sem ações: mais de um pedido (mesmo com id), pergunta/sem id, id ruim
  for (const payload of [{ t: 'claude', n: 2, p: 'x', id: 'sess-1-abc' }, { t: 'claude', n: 1, p: 'x' }, { t: 'claude', n: 1, p: 'x', id: '../x' }, { t: 'claude', n: 1, p: 'x', id: 7 }, { t: 'claude', n: 1, p: 'x', id: 'a'.repeat(65) }]) {
    await root.run('push', pushOf(payload))
    assert.equal(root.shown.at(-1).actions, undefined, JSON.stringify(payload))
    assert.deepEqual(root.shown.at(-1).data, { id: '' })
  }
  // sem o token do note guardado (app ainda não gravou, ou note sem Bearer): só o aviso
  idb.data.get('notes').set('aaaa1111', { id: 'aaaa1111', host: PANEL, label: 'Avell', token: '' })
  await root.run('push', pushOf({ t: 'claude', n: 1, p: 'x', id: 'sess-1-abc' }))
  assert.equal(root.shown.at(-1).actions, undefined)
  assert.equal(root.shown.at(-1).title, 'Avell · Claude precisa de você')
  const empty = await loadSw('https://' + PANEL + '/', { indexedDB: fakeIndexedDb() })
  await empty.run('push', pushOf({ t: 'claude', n: 1, p: 'x', id: 'sess-1-abc' }))
  assert.equal(empty.shown.at(-1).actions, undefined)
})

test('avisos: tocar em Permitir/Negar responde pela ponte do note com o Bearer dele; sucesso é silencioso, falha vira "Não deu: abra o app"', async () => {
  const idb = fakeIndexedDb()
  await swSync.syncSwNotes(panelNotes(), idb)
  const calls = []
  let answer = { status: 200 }
  const fetchFake = async (url, init) => {
    calls.push({ url, init })
    if (answer instanceof Error) throw answer
    return answer
  }
  const tap = async (sw, action, data = { id: 'sess-1-abc' }) => {
    let closed = 0
    await sw.run('notificationclick', { action, notification: { close: () => closed++, data } })
    return closed
  }
  const root = await loadSw('https://' + PANEL + '/', { indexedDB: idb, fetch: fetchFake })
  assert.equal(await tap(root, 'allow'), 1, 'fecha a notificação')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://' + PANEL + '/api/claude/answer')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + TOKEN_A)
  assert.deepEqual(JSON.parse(calls[0].init.body), { id: 'sess-1-abc', decision: 'allow' })
  assert.deepEqual([calls[0].init.credentials, calls[0].init.redirect, calls[0].init.referrerPolicy, calls[0].init.cache], ['omit', 'error', 'no-referrer', 'no-store'])
  assert.equal(root.shown.length, 0, 'deu certo: nenhuma notificação nova')
  assert.equal(root.self.opened, null, 'responder pela notificação não abre o app')
  // Negar, e o ThinkPad usa o endereço e o token DELE (o do Avell nunca vai para lá)
  const think = await loadSw('https://' + PANEL + '/n/bbbb2222/', { indexedDB: idb, fetch: fetchFake })
  await tap(think, 'deny', { id: 'perm-9' })
  assert.equal(calls[1].url, 'https://' + THINKPAD + '/api/claude/answer')
  assert.equal(calls[1].init.headers.Authorization, 'Bearer ' + TOKEN_B)
  assert.deepEqual(JSON.parse(calls[1].init.body), { id: 'perm-9', decision: 'deny' })
  assert.ok(calls.every((c) => !JSON.stringify(c.init.headers).includes(c.url.includes(THINKPAD) ? TOKEN_A : TOKEN_B)))
  // falha: 409 (já respondido), 401 (token revogado), erro de rede
  for (const failure of [{ status: 409 }, { status: 401 }, { status: 500 }, new TypeError('Failed to fetch')]) {
    answer = failure
    await tap(think, 'allow')
    const last = think.shown.at(-1)
    assert.equal(last.title, 'Não deu: abra o app', String(failure.status ?? failure.message))
    assert.equal(last.body, 'ThinkPad: o pedido do Claude continua esperando você')
    assert.equal(last.tag, 'claude-bbbb2222')
    assert.equal(last.actions, undefined)
  }
  // note que o app nunca guardou, e endereço adulterado no banco: nada sai pela rede
  const before = calls.length
  const unknown = await loadSw('https://' + PANEL + '/n/zzzz9999/', { indexedDB: idb, fetch: fetchFake })
  await tap(unknown, 'allow')
  assert.equal(unknown.shown.at(-1).title, 'Não deu: abra o app')
  assert.equal(unknown.shown.at(-1).body, 'O pedido do Claude continua esperando você')
  idb.data.get('notes').set('bbbb2222', { id: 'bbbb2222', host: 'evil.example.com', label: 'ThinkPad', token: TOKEN_B })
  await tap(think, 'allow')
  assert.equal(think.shown.at(-1).title, 'Não deu: abra o app')
  assert.equal(calls.length, before, 'o token não sai para endereço de fora do formato')
  // toque no corpo da notificação (sem ação), ou ação sem id: abre o app como antes e não responde nada
  answer = { status: 200 }
  await tap(root, '')
  assert.equal(root.self.opened, 'https://' + PANEL + '/#pedido')
  root.self.opened = null
  await tap(root, 'allow', { id: '' })
  await tap(root, 'allow', null)
  await tap(root, 'allow', { id: '../x' })
  assert.equal(root.self.opened, 'https://' + PANEL + '/#pedido')
  assert.equal(calls.length, before, 'sem id válido não há resposta')
})

// ---------- Celular › cartão do pedido legível e botão Responder ----------

test('pedido: título do cartão em português (pergunta, ferramentas comuns, conector MCP) e o detalhe do comando', () => {
  const heading = (kind, tool, title = '') => logic.requestHeading({ kind, tool, title })
  assert.deepEqual(heading('question', 'AskUserQuestion', 'Usando AskUserQuestion'), { heading: 'Pergunta do Claude', detail: '' })
  assert.deepEqual(heading('permission', 'AskUserQuestion', 'Usando AskUserQuestion'), { heading: 'Pergunta do Claude', detail: '' })
  assert.equal(heading('permission', 'Bash').heading, 'Rodar comando')
  assert.equal(heading('permission', 'PowerShell').heading, 'Rodar comando')
  for (const tool of ['Edit', 'MultiEdit', 'Write', 'NotebookEdit']) assert.equal(heading('permission', tool).heading, 'Editar arquivo', tool)
  assert.equal(heading('permission', 'WebFetch').heading, 'Abrir página')
  assert.equal(heading('permission', 'WebSearch').heading, 'Pesquisar na web')
  assert.equal(heading('permission', 'Read').heading, 'Ler arquivo')
  assert.equal(heading('permission', 'Grep').heading, 'Procurar nos arquivos')
  assert.equal(heading('permission', 'Agent').heading, 'Abrir um agente')
  // a descrição que o Claude deu ao comando vira o detalhe; o título padrão do hook não repete
  assert.deepEqual(heading('permission', 'Bash', 'Instalar as dependências'), { heading: 'Rodar comando', detail: 'Instalar as dependências' })
  assert.deepEqual(heading('permission', 'Bash', 'Rodando comando'), { heading: 'Rodar comando', detail: '' })
  assert.deepEqual(heading('permission', 'Edit', 'Editando phone-logic.ts'), { heading: 'Editar arquivo', detail: '' }, 'o arquivo já aparece no alvo')
  // conector MCP: <servidor>: <ação>, com _ e - virando espaço; servidor que é só um UUID não aparece
  assert.deepEqual(heading('permission', 'mcp__claude-artifacts__publish_version', 'Usando claude-artifacts'), { heading: 'claude artifacts: publish version', detail: '' })
  assert.equal(heading('permission', 'mcp__Claude_Browser__navigate').heading, 'Claude Browser: navigate')
  assert.equal(heading('permission', 'mcp__1a59c906-04da-521d-bda7-7f71b9f9e01c__batch').heading, 'Conector: batch')
  // fila; ferramenta que não conhecemos: o título do hook (menos o "Usando X" genérico) ou o nome técnico
  assert.equal(heading('queue', 'Fila', 'Rodar o próximo da fila agora?').heading, 'Rodar o próximo da fila agora?')
  assert.equal(heading('permission', 'Coisa', 'Fazendo algo').heading, 'Fazendo algo')
  assert.equal(heading('permission', 'Coisa', 'Usando Coisa').heading, 'Coisa')
  assert.equal(heading('permission', '', '').heading, 'Pedido do Claude')
  assert.equal(heading('permission', 'toString', 'Usando toString').heading, 'toString', 'nome de Object.prototype não é ferramenta conhecida')
})

test('painel: o botão Responder do card abre o primeiro pedido que dá para responder (ou o primeiro, se nenhum dá)', () => {
  assert.equal(logic.firstRequestToAnswer([]), null)
  assert.equal(logic.firstRequestToAnswer([{ id: 'a', answerable: false }, { id: 'b', answerable: true }, { id: 'c', answerable: true }]), 'b')
  assert.equal(logic.firstRequestToAnswer([{ id: 'a', answerable: false }, { id: 'b', answerable: false }]), 'a')
})

test('Ajustes › Celular: PC sem Tailscale diz como aparece no painel e que não se instala na empresa', () => {
  assert.match(phone.NO_TAILSCALE_HINT, /fora da rede/)
  assert.match(phone.NO_TAILSCALE_HINT, /não instale o Tailscale/)
  assert.ok(!/funnel/i.test(phone.NO_TAILSCALE_HINT))
})

// ---------- Celular › Controlar o PC (parte 4) ----------

const PC_OK = {
  pc: { cpu: 12, ram: 48, battery: { pct: 81, plugged: true, charging: true }, volume: 35, muted: false, micMuted: false, powerMode: 'balanced', avell: { mode: 'Balance', busy: false }, gameBusy: false, screen: { enabled: true, count: 2 } },
  problem: null,
  claude: { accounts: [{ plan: 'Max 20x', windows: [{ id: '5h', label: '5 h', used: 42.3, resetsAt: '2026-12-12T15:00:00.000Z' }, { id: 'semana', label: 'Semana', used: 18, resetsAt: null }] }] },
}

test('parsePc: estado bom, problema do PC, cota e o que não bate com o formato', () => {
  const ok = control.parsePc(PC_OK)
  assert.equal(ok.problem, null)
  assert.deepEqual(ok.pc.battery, { pct: 81, plugged: true, charging: true })
  assert.deepEqual([ok.pc.cpu, ok.pc.ram, ok.pc.volume, ok.pc.muted, ok.pc.micMuted, ok.pc.powerMode, ok.pc.avell.mode], [12, 48, 35, false, false, 'balanced', 'Balance'])
  assert.deepEqual(ok.pc.screen, { enabled: true, count: 2, control: false })
  assert.deepEqual(ok.accounts[0].windows.map((w) => [w.id, w.used, w.resetsAt]), [['5h', 42.3, '2026-12-12T15:00:00.000Z'], ['semana', 18, null]])
  // notch fechado: sem estado, com o problema, e a cota continua
  const closed = control.parsePc({ pc: null, problem: 'fechado', claude: PC_OK.claude })
  assert.deepEqual([closed.pc, closed.problem, closed.accounts.length], [null, 'fechado', 1])
  for (const problem of ['desligada', 'sem-resposta', 'host']) assert.equal(control.parsePc({ pc: null, problem, claude: { accounts: [] } }).problem, problem)
  // formato quebrado
  for (const bad of [null, undefined, 5, 'x', [], {}, { pc: null, problem: null }, { pc: null, problem: 'texto-livre' }, { pc: 'x', problem: null }]) assert.equal(control.parsePc(bad), null, JSON.stringify(bad))
  // campos fora da faixa viram null, nada de campo desconhecido
  const odd = control.parsePc({ pc: { cpu: 101, ram: -1, battery: { pct: 200 }, volume: 35.4, muted: 'sim', micMuted: null, powerMode: 'turbo', avell: { mode: 'Hack', busy: 'sim' }, gameBusy: 1, segredo: 'X' }, problem: null, claude: { accounts: [{ plan: 'A'.repeat(40), windows: [{ id: 'estranha', used: 5 }, { id: '5h', used: 'muito' }, { id: '5h', used: 250, resetsAt: 'ontem' }] }, { plan: '', windows: [] }, 'lixo'] } })
  assert.deepEqual(odd.pc, { cpu: null, ram: null, battery: null, volume: 35, muted: null, micMuted: null, powerMode: null, avell: { mode: null, busy: false }, gameBusy: false, canGame: true, pendingPower: null, screen: { enabled: false, count: 1, control: false }, shortcut: null, touchpad: false, vpn: null })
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
  assert.equal(k(409, 'ocupado'), 'busy')
  assert.equal(k(409, 'negado'), 'denied')
  assert.equal(k(429, 'ocupado'), 'limit', 'só o 409 diz ocupado')
  for (const kind of ['revoked', 'network', 'owner', 'closed', 'off', 'game', 'module', 'failed', 'busy', 'denied', 'limit', 'timeout', 'invalid', 'server']) {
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
  for (const id of ['media.previous', 'media.playPause', 'media.next', 'sound.muteToggle', 'sound.volume', 'mic.muteToggle', 'game.on', 'game.off']) assert.ok(screen.includes(id), id)
  assert.ok(screen.includes('confirm: true'), 'ligar o Modo Jogo manda a confirmação')
  assert.ok(!/game\.toggle/.test(screen), 'a tela nunca usa o toggle (liga sem perguntar)')
  // apps e energia: cada ação aparece na tela que a usa, e a ponte exige a confirmação das que apagam
  const appsScreen = readFileSync(here('../../src/phone/apps.tsx'), 'utf8') + readFileSync(here('../../src/phone/running-list.tsx'), 'utf8')
  for (const id of ['apps.launch', 'running.close', 'running.kill']) assert.ok(appsScreen.includes(id), id)
  assert.match(appsScreen, /action: 'running\.kill', value: app\.id, confirm: true/, 'fechar de vez manda a confirmação')
  const powerScreen = readFileSync(here('../../src/phone/power.tsx'), 'utf8')
  for (const id of ['windows.lock', 'pc.cancel']) assert.ok(powerScreen.includes(id), id)
  const confirmFile = readFileSync(here('../../src/phone/power-confirm.ts'), 'utf8')
  for (const id of ['pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout']) assert.ok(confirmFile.includes(`'${id}'`), id)
  assert.match(powerScreen, /\{ action, confirm: true \}/, 'energia manda a confirmação')
  for (const id of ['running.kill', 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout']) assert.match(bridge, new RegExp(`\\['${id.replace('.', '\\.')}', \\{[^\\]]*confirm: true`), `${id} exige confirm na ponte`)
  for (const id of ['apps.launch', 'running.close', 'running.kill']) assert.match(bridge, new RegExp(`\\['${id.replace('.', '\\.')}', \\{[^\\]]*pattern: APP_ID_RE`), `${id} só aceita id de app na ponte`)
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

// ---------- apps e energia (parte 5) ----------

const appsLogic = await import('../../src/phone/apps-logic.ts')
const powerConfirm = await import('../../src/phone/power-confirm.ts')

const ID_A = 'aaaaaaaaaaaa'
const ID_B = 'bbbbbbbbbbbb'
const ID_C = 'cccccccccccc'

test('parsePc: contagem de energia pendente (ação da lista e data); o resto vira null', () => {
  const until = '2026-12-12T12:00:15.000Z'
  const ok = control.parsePc({ ...PC_OK, pc: { ...PC_OK.pc, pendingPower: { action: 'shutdown', until } } })
  assert.deepEqual(ok.pc.pendingPower, { action: 'shutdown', until })
  assert.equal(control.parsePc(PC_OK).pc.pendingPower, null, 'sem o campo: nenhuma contagem')
  for (const bad of [{ action: 'format', until }, { action: 'sleep', until: 'ontem' }, { action: 'sleep' }, { action: 'SHUTDOWN', until }, { until }, 'shutdown', [], 5, null]) {
    assert.equal(control.parsePc({ ...PC_OK, pc: { ...PC_OK.pc, pendingPower: bad } }).pc.pendingPower, null, JSON.stringify(bad))
  }
  assert.equal(JSON.stringify(control.parsePc({ ...PC_OK, pc: { ...PC_OK.pc, pendingPower: { action: 'sleep', until, extra: 'SEGREDO' } } })).includes('SEGREDO'), false)
})

test('parseApps: id fora do padrão, nome vazio e repetido saem; fixado só se estiver na lista; limites', () => {
  const data = appsLogic.parseApps({
    pinned: [ID_B, 'ffffffffffff', ID_A, ID_B, 7],
    apps: [{ id: ID_A, name: '  Bloco   de Notas ' }, { id: ID_B, name: 'Calculadora' }, { id: 'ZZZZZZZZZZZZ', name: 'Id ruim' }, { id: ID_A, name: 'Repetido' }, { id: ID_C, name: '   ' }, { id: ID_C, name: 'x'.repeat(100) }, 'texto', null, { id: 5, name: 'n' }],
    problem: null,
  })
  assert.deepEqual(data.apps.map((a) => a.id), [ID_A, ID_B, ID_C])
  assert.equal(data.apps[0].name, 'Bloco de Notas')
  assert.equal(data.apps[2].name.length, 60)
  assert.deepEqual(data.pinned, [ID_B, ID_A])
  assert.equal(data.problem, null)
  assert.deepEqual(appsLogic.pinnedApps(data).map((a) => a.name), ['Calculadora', 'Bloco de Notas'])
  for (const bad of [null, undefined, 5, 'x', [], {}, { apps: 'x' }]) assert.equal(appsLogic.parseApps(bad), null, JSON.stringify(bad))
  assert.equal(appsLogic.parseApps({ apps: [], pinned: [], problem: 'texto-livre' }).problem, null)
  for (const problem of ['fechado', 'desligada', 'sem-resposta', 'host', 'jogo', 'modulo']) assert.equal(appsLogic.parseApps({ apps: [], pinned: [], problem }).problem, problem)
  const many = appsLogic.parseApps({ pinned: Array.from({ length: 40 }, (_, i) => i.toString(16).padStart(12, '0')), apps: Array.from({ length: 700 }, (_, i) => ({ id: i.toString(16).padStart(12, '0'), name: `App ${i}` })) })
  assert.deepEqual([many.apps.length, many.pinned.length], [500, 24])
})

test('parseRunning: janelas, fechando e forçar só quando está fechando; id e nome conferidos', () => {
  const data = appsLogic.parseRunning({
    apps: [
      { id: ID_A, name: 'Bloco de Notas', windows: 2, closing: false, canForce: true },
      { id: ID_B, name: 'Calculadora', windows: 1, closing: true, canForce: true },
      { id: ID_C, name: 'Outro', windows: 0, closing: true, canForce: false },
      { id: 'curto', name: 'Ruim', windows: 1 },
    ],
    problem: null,
  })
  const rest = { where: 'background', processes: 1, ramMb: null, state: null, closeOnly: false }
  assert.deepEqual(data.apps, [
    { id: ID_A, name: 'Bloco de Notas', windows: 2, closing: false, canForce: false, ...rest },
    { id: ID_B, name: 'Calculadora', windows: 1, closing: true, canForce: true, ...rest },
    { id: ID_C, name: 'Outro', windows: 0, closing: true, canForce: false, ...rest },
  ])
  assert.equal(data.hidden, 0)
  for (const bad of [null, 'x', [], {}, { apps: 7 }]) assert.equal(appsLogic.parseRunning(bad), null, JSON.stringify(bad))
  assert.equal(appsLogic.parseRunning({ apps: Array.from({ length: 80 }, (_, i) => ({ id: i.toString(16).padStart(12, '0'), name: `A${i}`, windows: 1 })) }).apps.length, 80)
})

test('busca de apps: sem acento nem maiúscula, quem começa com o texto vem primeiro', () => {
  const apps = [{ id: ID_A, name: 'Configurações' }, { id: ID_B, name: 'Calculadora' }, { id: ID_C, name: 'Painel de Configuração do Som' }, { id: 'dddddddddddd', name: 'Notas' }]
  assert.deepEqual(appsLogic.filterApps(apps, '').map((a) => a.name), apps.map((a) => a.name))
  assert.deepEqual(appsLogic.filterApps(apps, 'configuracao').map((a) => a.id), [ID_C], 'configuracao (singular) só casa com o painel')
  assert.deepEqual(appsLogic.filterApps(apps, 'CONFIGURAÇÕES').map((a) => a.id), [ID_A])
  assert.deepEqual(appsLogic.filterApps(apps, 'config').map((a) => a.id), [ID_A, ID_C], 'quem começa com "config" antes de quem só contém')
  assert.deepEqual(appsLogic.filterApps(apps, 'som').map((a) => a.id), [ID_C])
  assert.deepEqual(appsLogic.filterApps(apps, 'zzz'), [])
  assert.equal(appsLogic.searchKey('  Ação  '), 'acao')
})

test('textos de apps: confirmações citam o app e o risco; cada problema da lista tem frase', () => {
  assert.equal(appsLogic.closeConfirmTitle('Bloco de Notas'), 'Fechar Bloco de Notas?')
  assert.match(appsLogic.CLOSE_CONFIRM_TEXT, /o app pergunta no PC/)
  assert.equal(appsLogic.killConfirmTitle('Bloco de Notas'), 'Fechar Bloco de Notas de vez?')
  assert.match(appsLogic.killConfirmText(3), /\(3\).*O que não foi salvo se perde/)
  for (const p of ['fechado', 'desligada', 'sem-resposta', 'host', 'jogo', 'modulo']) assert.ok(appsLogic.LIST_PROBLEM_TEXT[p].length > 10, p)
  assert.match(appsLogic.LIST_PROBLEM_TEXT.jogo, /Modo Jogo/)
})

test('energia: três confirmações por ação, com o nome do PC na última e o botão armado depois de 700 ms', () => {
  assert.equal(powerConfirm.ARM_MS, 700)
  assert.equal(powerConfirm.POWER_COUNTDOWN_S, 15)
  const shut = powerConfirm.powerSteps('shutdown', 'Avell')
  assert.equal(shut.length, 3)
  assert.deepEqual(shut[0], { title: 'Desligar o PC?', text: 'O que não foi salvo nos apps pode se perder.', cancel: 'Cancelar', ok: 'Continuar' })
  assert.deepEqual(shut[1], { title: 'Tem certeza?', text: 'No PC aparece um aviso de 15 s com Cancelar antes.', cancel: 'Cancelar', ok: 'Tenho certeza' })
  assert.deepEqual(shut[2], { title: 'Última confirmação', text: 'Desligar Avell agora?', cancel: 'Cancelar', ok: 'Desligar' })
  assert.equal(powerConfirm.powerSteps('restart', 'ThinkPad')[2].text, 'Reiniciar ThinkPad agora?')
  assert.equal(powerConfirm.powerSteps('sleep', '  ')[2].text, 'Suspender o PC agora?', 'sem nome do PC: "o PC"')
  assert.equal(powerConfirm.powerSteps('signout', 'Avell')[2].ok, 'Sair')
  assert.match(powerConfirm.powerSteps('sleep', 'Avell')[0].text, /acordá-lo no PC/)
  // as quatro ações da lista, uma frase de cada
  assert.deepEqual(powerConfirm.POWER_KINDS, ['sleep', 'restart', 'shutdown', 'signout'])
  assert.deepEqual(powerConfirm.POWER_KINDS.map((k) => powerConfirm.POWER_ACTION[k]), ['pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout'])
  assert.deepEqual(powerConfirm.POWER_KINDS.map((k) => powerConfirm.POWER_LABEL[k]), ['Suspender', 'Reiniciar', 'Desligar', 'Sair da conta'])
  assert.match(powerConfirm.POWER_NOTE, /só no PC/)
})

test('energia: contagem pendente em segundos (para cima, de 0 a 15) e frases', () => {
  const now = Date.parse('2026-12-12T12:00:00.000Z')
  const at = (ms) => new Date(now + ms).toISOString()
  assert.equal(powerConfirm.pendingSeconds(at(15000), now), 15)
  assert.equal(powerConfirm.pendingSeconds(at(14100), now), 15)
  assert.equal(powerConfirm.pendingSeconds(at(14000), now), 14)
  assert.equal(powerConfirm.pendingSeconds(at(200), now), 1)
  assert.equal(powerConfirm.pendingSeconds(at(-3000), now), 0)
  assert.equal(powerConfirm.pendingSeconds(at(3_600_000), now), 15)
  assert.equal(powerConfirm.pendingSeconds('lixo', now), 0)
  assert.equal(powerConfirm.pendingText('shutdown', 12), 'Desligando em 12 s')
  assert.equal(powerConfirm.pendingText('signout', 3), 'Saindo da conta em 3 s')
  assert.match(powerConfirm.requestedText('restart'), /^Reiniciando: no PC aparece a contagem de 15 s com Cancelar/)
})

test('apps e energia: cliente HTTP — listas por GET, ação com id e confirmação por POST, erros novos em palavras (fetch falso)', async () => {
  const calls = []
  const realFetch = globalThis.fetch
  const realWindow = globalThis.window
  globalThis.window = { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) }
  let reply = { status: 200, body: {} }
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return { status: reply.status, json: async () => reply.body }
  }
  const note = { host: 'thinkpad.tail1234.ts.net', token: 'T'.repeat(43) }
  try {
    reply = { status: 200, body: { pinned: [ID_A], apps: [{ id: ID_A, name: 'Bloco de Notas' }], problem: null } }
    const apps = await api.fetchApps(note)
    assert.equal(apps.ok, true)
    assert.deepEqual(apps.data.pinned, [ID_A])
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/apps')
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${note.token}`)
    assert.equal(calls[0].init.method, undefined, 'GET')
    reply = { status: 200, body: { apps: [{ id: ID_B, name: 'Calculadora', windows: 1, closing: true, canForce: true }], problem: null } }
    const running = await api.fetchRunning(note)
    assert.equal(running.data.apps[0].canForce, true)
    assert.equal(calls[1].url, 'https://thinkpad.tail1234.ts.net/api/running')
    reply = { status: 200, body: { lixo: true } }
    assert.deepEqual(await api.fetchApps(note), { ok: false, error: 'server' })
    assert.deepEqual(await api.fetchRunning(note), { ok: false, error: 'server' })
    reply = { status: 401, body: { error: 'token' } }
    assert.deepEqual(await api.fetchApps(note), { ok: false, error: 'revoked' })
    assert.deepEqual(await api.fetchApps({ host: 'evil.com', token: note.token }), { ok: false, error: 'network' })
    assert.deepEqual(await api.fetchRunning({ host: 'evil.com', token: note.token }), { ok: false, error: 'network' })

    // ação com id de app e energia com confirmação: o corpo exato
    calls.length = 0
    reply = { status: 200, body: { ok: true } }
    assert.deepEqual(await api.sendAction(note, { action: 'apps.launch', value: ID_A }), { ok: true })
    assert.deepEqual(await api.sendAction(note, { action: 'running.kill', value: ID_B, confirm: true }), { ok: true })
    assert.deepEqual(await api.sendAction(note, { action: 'pc.shutdown', confirm: true }), { ok: true })
    assert.deepEqual(await api.sendAction(note, { action: 'pc.cancel' }), { ok: true })
    assert.deepEqual(calls.map((c) => JSON.parse(c.init.body)), [{ action: 'apps.launch', value: ID_A }, { action: 'running.kill', value: ID_B, confirm: true }, { action: 'pc.shutdown', confirm: true }, { action: 'pc.cancel' }])
    for (const c of calls) assert.equal(c.init.method, 'POST')

    // erros novos: ocupado e negado são 409 com a palavra da ponte
    const err = async (status, body) => {
      reply = { status, body }
      const r = await api.sendAction(note, { action: 'pc.restart', confirm: true })
      assert.equal(r.ok, false)
      return r.error
    }
    assert.equal(await err(409, { error: 'ocupado' }), 'busy')
    assert.equal(await err(409, { error: 'negado' }), 'denied')
    assert.equal(await err(409, { error: 'jogo' }), 'game')
    assert.equal(await err(429, { error: 'limite' }), 'limit')
  } finally {
    globalThis.fetch = realFetch
    globalThis.window = realWindow
  }
})

test('telas de apps e energia: id e confirmação do jeito certo, três etapas, nada de caminho ou nome indo ao PC', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const here = (p) => fileURLToPath(new URL(p, import.meta.url))
  const power = readFileSync(here('../../src/phone/power.tsx'), 'utf8')
  const apps = readFileSync(here('../../src/phone/apps.tsx'), 'utf8') + readFileSync(here('../../src/phone/running-list.tsx'), 'utf8')
  const sheet = readFileSync(here('../../src/phone/confirm-sheet.tsx'), 'utf8')
  const control = readFileSync(here('../../src/phone/control.tsx'), 'utf8')
  assert.match(power, /step < 2/, 'três etapas (0, 1 e 2)')
  assert.match(power, /Confirmação \$\{flow\.step \+ 1\} de 3/)
  assert.match(sheet, /ARM_MS/, 'botão de confirmar travado no começo')
  assert.match(sheet, /disabled=\{disabled \|\| !armed\}/)
  assert.ok(!/localStorage|sessionStorage/.test(apps + power), 'nada de nome de app guardado no celular')
  assert.ok(!/value: app\.name|value: c\.name/.test(apps), 'só o id vai ao PC, nunca o nome')
  assert.match(control, /<PcApps /)
  assert.match(control, /<PcPower /)
  assert.ok(!/Bloquear o PC/.test(control), 'o Bloquear mudou para a seção Energia')
  assert.match(power, /Bloquear o PC/)
  assert.match(apps, /document\.visibilityState/, 'a lista de abertos só consulta com a tela visível')
})

// ---------- Celular › Ver a tela do PC (parte 6) ----------

const sl = await import('../../src/phone/screen-logic.ts')
const sapi = await import('../../src/phone/screen-api.ts')
const share = await import('../../src/lib/screen-share.ts')
const { readFileSync } = await import('node:fs')
const SRC = new URL('../../src/', import.meta.url)
const src = (path) => readFileSync(new URL(path, SRC), 'utf8')

test('ajuste phone.screen: padrão desligado, só booleano true liga, mexer em enabled não apaga a tela, entra na busca', () => {
  assert.equal(DEFAULT_SETTINGS.phone.screen, false)
  assert.equal(normalizeSettings({}).phone.screen, false)
  assert.equal(normalizeSettings({ phone: { enabled: true } }).phone.screen, false)
  assert.equal(normalizeSettings({ phone: { screen: true } }).phone.screen, true)
  assert.equal(normalizeSettings({ phone: { screen: 'sim' } }).phone.screen, false)
  assert.equal(normalizeSettings({ phone: { screen: 1 } }).phone.screen, false)
  assert.ok(SETTING_IDS.includes('phone.screen'))
  assert.ok(searchSettings('ver a tela', [], () => true).entries.some((e) => e.id === 'phone.screen'))
  assert.equal(searchSettings('ver a tela', [], (c) => c !== 'phone').entries.some((e) => e.id === 'phone.screen'), false)
  // os dois botões da página gravam o objeto inteiro (um não zera o outro)
  const page = src('components/settings-phone.tsx')
  assert.ok(page.includes('phone: { ...settings.phone, enabled: !enabled }'))
  assert.ok(src('components/settings-phone-screen.tsx').includes('phone: { ...settings.phone, screen: !on }'))
})

test('ajuste phone.control: padrão desligado, só booleano true liga, independe dos outros, entra na busca e só se mexe com ver a tela ligado', () => {
  assert.equal(DEFAULT_SETTINGS.phone.control, false)
  assert.equal(normalizeSettings({}).phone.control, false)
  assert.equal(normalizeSettings({ phone: { enabled: true, screen: true } }).phone.control, false)
  assert.equal(normalizeSettings({ phone: { control: true } }).phone.control, true)
  for (const bad of ['sim', 1, null, 'true']) assert.equal(normalizeSettings({ phone: { control: bad } }).phone.control, false, JSON.stringify(bad))
  // mexer em um não apaga o outro
  const n = normalizeSettings({ phone: { enabled: true, screen: true, control: true } })
  assert.deepEqual(n.phone, { enabled: true, screen: true, mirror: false, control: true, touchpad: false, screenMinutes: 5 })
  assert.ok(SETTING_IDS.includes('phone.control'))
  assert.ok(searchSettings('controlar a tela', [], () => true).entries.some((e) => e.id === 'phone.control'))
  assert.ok(searchSettings('mouse e teclado', [], () => true).entries.some((e) => e.id === 'phone.control'))
  assert.equal(searchSettings('controlar a tela', [], (c) => c !== 'phone').entries.some((e) => e.id === 'phone.control'), false)
  const page = src('components/settings-phone-screen.tsx')
  assert.ok(page.includes('phone: { ...settings.phone, control: !control }'))
  assert.ok(page.includes('disabled={!bridge || !on}'), 'controlar só com ver a tela ligado')
})

test('parseScreenInfo: só true liga, a contagem de telas fica de 1 a 4 e controlar só vale com ver ligado', () => {
  assert.deepEqual(sl.parseScreenInfo({ enabled: true, count: 2 }), { enabled: true, count: 2, control: false })
  assert.deepEqual(sl.parseScreenInfo(undefined), { enabled: false, count: 1, control: false })
  assert.deepEqual(sl.parseScreenInfo(null), { enabled: false, count: 1, control: false })
  assert.deepEqual(sl.parseScreenInfo('x'), { enabled: false, count: 1, control: false })
  assert.deepEqual(sl.parseScreenInfo({ enabled: 'sim', count: 9 }), { enabled: false, count: 1, control: false })
  assert.deepEqual(sl.parseScreenInfo({ enabled: 1, count: 0 }), { enabled: false, count: 1, control: false })
  assert.deepEqual(sl.parseScreenInfo({ enabled: true, count: 2.5 }), { enabled: true, count: 1, control: false })
  assert.deepEqual(sl.parseScreenInfo({ enabled: true, count: 4 }), { enabled: true, count: 4, control: false })
  // controle: só o booleano true liga, e nunca sem o ajuste de ver
  assert.deepEqual(sl.parseScreenInfo({ enabled: true, count: 1, control: true }), { enabled: true, count: 1, control: true })
  for (const bad of ['sim', 1, null, 'true', {}]) assert.equal(sl.parseScreenInfo({ enabled: true, count: 1, control: bad }).control, false, JSON.stringify(bad))
  assert.equal(sl.parseScreenInfo({ enabled: false, count: 1, control: true }).control, false, 'sem ver a tela não controla')
})

test('parseScreenSession: prazo, telas, tela vista e controle conferidos; fora do formato = null', () => {
  assert.deepEqual(sl.parseScreenSession({ until: 1789000000000, screens: 2, screen: 1 }), { until: 1789000000000, screens: 2, screen: 1, control: false }, 'ponte antiga (sem control) = só vendo')
  assert.deepEqual(sl.parseScreenSession({ until: 1789000000000, screens: 2, screen: 1, control: true }), { until: 1789000000000, screens: 2, screen: 1, control: true })
  assert.equal(sl.parseScreenSession({ until: 1789000000000, screens: 2, screen: 1, control: 'sim' }).control, false)
  for (const bad of [null, undefined, 5, 'x', [], {}, { until: 0, screens: 1, screen: 0 }, { until: 'logo', screens: 1, screen: 0 }, { until: 1e12, screens: 5, screen: 0 }, { until: 1e12, screens: 2, screen: 2 }, { until: 1e12, screens: 2, screen: -1 }, { until: 1e12, screens: 2.5, screen: 0 }, { until: 1e12, screens: 1 }]) {
    assert.equal(sl.parseScreenSession(bad), null, JSON.stringify(bad))
  }
})

test('screenErrorKind: cada resposta da ponte vira um motivo em palavras', () => {
  const k = sl.screenErrorKind
  assert.equal(k(0, null), 'network')
  assert.equal(k(401, { error: 'token' }), 'revoked')
  assert.equal(k(403, 'dono'), 'owner')
  assert.equal(k(409, 'fechado'), 'closed')
  assert.equal(k(409, 'desligada'), 'apioff')
  assert.equal(k(409, 'jogo'), 'game')
  assert.equal(k(409, 'tela-desligada'), 'off')
  assert.equal(k(409, 'ocupada'), 'busy')
  assert.equal(k(409, 'parada'), 'stopped')
  assert.equal(k(409, 'bloqueada'), 'locked')
  assert.equal(k(409, 'falhou'), 'failed')
  assert.equal(k(409, 'qualquer-outra'), 'failed')
  assert.equal(k(409, 'controle-desligado'), 'nocontrol')
  assert.equal(k(409, 'pausado'), 'paused')
  assert.equal(k(429, 'ritmo'), 'rate')
  assert.equal(k(429, 'limite'), 'limit')
  assert.equal(k(502, 'captura'), 'capture')
  assert.equal(k(502, 'host'), 'server')
  assert.equal(k(504, 'velho'), 'timeout')
  assert.equal(k(400, 'valor'), 'invalid')
  assert.equal(k(413, 'tamanho'), 'invalid')
  assert.equal(k(500, null), 'server')
  for (const kind of Object.keys(sl.SCREEN_ERROR_TEXT)) assert.ok(sl.SCREEN_ERROR_TEXT[kind].length > 4, kind)
  assert.ok(Object.keys(sl.SCREEN_ERROR_TEXT).includes('stopped') && sl.SCREEN_ERROR_TEXT.stopped === 'Encerrada no PC.')
  assert.equal(sl.SCREEN_ERROR_TEXT.locked, 'PC bloqueado.')
  // o texto fixo, nunca o do corpo da resposta
  assert.ok(!Object.values(sl.SCREEN_ERROR_TEXT).some((t) => /undefined|null|\[object/.test(t)))
})

test('frameStep: mostra, mantém, espera bloqueio, tenta de novo e encerra conforme a resposta do quadro', () => {
  const f = sl.frameStep
  assert.deepEqual(f(200, null, 'image/jpeg', 0), { kind: 'show', delay: sl.FRAME_GAP_MS })
  assert.equal(f(200, null, 'image/jpeg; charset=x', 0).kind, 'show')
  assert.deepEqual(f(200, null, 'text/html', 0), { kind: 'end', error: 'server' }, '200 sem imagem não é quadro')
  assert.deepEqual(f(200, null, null, 0), { kind: 'end', error: 'server' })
  assert.deepEqual(f(204, null, null, 0), { kind: 'same', delay: sl.SAME_GAP_MS })
  assert.deepEqual(f(409, 'bloqueada', null, 0), { kind: 'locked', delay: sl.LOCKED_GAP_MS })
  assert.deepEqual(f(409, 'parada', null, 0), { kind: 'end', error: 'stopped' })
  assert.deepEqual(f(409, 'jogo', null, 0), { kind: 'end', error: 'game' })
  assert.deepEqual(f(409, 'ocupada', null, 0), { kind: 'end', error: 'busy' })
  assert.deepEqual(f(401, null, null, 0), { kind: 'end', error: 'revoked' })
  assert.deepEqual(f(429, 'ocupado', null, 0), { kind: 'retry', delay: 300 }, 'quadro anterior ainda andando')
  assert.deepEqual(f(429, 'limite', null, 0), { kind: 'end', error: 'limit' })
  // rede ruim e captura que falhou: tenta de novo e só desiste na 4ª falha seguida
  for (const [status, error, kind] of [[0, null, 'network'], [502, 'captura', 'capture'], [504, 'velho', 'timeout']]) {
    for (let fails = 0; fails < sl.MAX_FAILS - 1; fails++) assert.deepEqual(f(status, error, null, fails), { kind: 'retry', delay: sl.RETRY_MS }, `${status} falha ${fails}`)
    assert.deepEqual(f(status, error, null, sl.MAX_FAILS - 1), { kind: 'end', error: kind })
  }
  // nunca mais de 2 quadros por segundo
  assert.ok(sl.FRAME_GAP_MS >= 500)
})

test('zoom e arrasto: o limite cresce com o zoom e a posição nunca passa dele', () => {
  assert.deepEqual([sl.MIN_ZOOM, sl.MAX_ZOOM, sl.DOUBLE_TAP_ZOOM], [1, 4, 2.5])
  assert.deepEqual([sl.clampZoom(0.3), sl.clampZoom(2), sl.clampZoom(9), sl.clampZoom(NaN)], [1, 2, 4, 1])
  assert.equal(sl.panLimit(1, 400), 0)
  assert.equal(sl.panLimit(2, 400), 200)
  assert.equal(sl.panLimit(3, 400), 400)
  assert.equal(sl.clampPan(500, 2, 400), 200)
  assert.equal(sl.clampPan(-500, 2, 400), -200)
  assert.equal(sl.clampPan(120, 2, 400), 120)
  assert.equal(sl.clampPan(120, 1, 400), 0, 'sem zoom não arrasta')
  assert.equal(sl.clampPan(NaN, 3, 400), 0)
  assert.equal(sl.clampPan(50, 2, 0), 0)
})

test('tempo que falta e rótulos das telas', () => {
  assert.equal(sl.screenLeftSeconds(10_000, 4_000), 6)
  assert.equal(sl.screenLeftSeconds(10_000, 9_001), 1)
  assert.equal(sl.screenLeftSeconds(10_000, 20_000), 0)
  assert.equal(sl.formatLeft(271), '4:31')
  assert.equal(sl.formatLeft(300), '5:00')
  assert.equal(sl.formatLeft(5), '0:05')
  assert.equal(sl.formatLeft(-3), '0:00')
  assert.equal(sl.screenLabel(0), 'Tela 1 (principal)')
  assert.equal(sl.screenLabel(1), 'Tela 2')
  assert.equal(sl.screenLabel(3), 'Tela 4')
})

test('pointToFrame: o toque vira a fração do quadro com zoom, deslocamento e faixas pretas (letterbox)', () => {
  const box = { w: 400, h: 800 }
  const shown = { w: 400, h: 250 } // a imagem fica centrada: ocupa y de 275 a 525
  const at = (x, y, view = sl.FIT) => sl.pointToFrame({ x, y }, view, box, shown)
  assert.deepEqual(at(200, 400), { x: 0.5, y: 0.5 })
  assert.deepEqual(at(0, 275), { x: 0, y: 0 })
  assert.deepEqual(at(400, 525), { x: 1, y: 1 })
  assert.equal(at(200, 100), null, 'faixa preta de cima não clica')
  assert.equal(at(200, 700), null, 'faixa preta de baixo não clica')
  // zoom 2 em volta do centro: o meio continua o meio e 100 px à direita andam 50 px do quadro
  assert.deepEqual(at(200, 400, { zoom: 2, x: 0, y: 0 }), { x: 0.5, y: 0.5 })
  assert.deepEqual(at(300, 400, { zoom: 2, x: 0, y: 0 }), { x: 0.625, y: 0.5 })
  // arrastar a imagem 100 px para a esquerda: o que está embaixo do dedo fica 50 px (do quadro) mais à direita
  assert.deepEqual(at(200, 400, { zoom: 2, x: -100, y: 0 }), { x: 0.625, y: 0.5 })
  // o quadro com outro tamanho (tela de 16:10 numa caixa larga): a conta usa o tamanho mostrado, não o da caixa
  assert.deepEqual(sl.pointToFrame({ x: 300, y: 100 }, sl.FIT, { w: 600, h: 200 }, { w: 320, h: 200 }), { x: (300 - 140) / 320, y: 0.5 })
  // entradas sem sentido não clicam
  assert.equal(sl.pointToFrame({ x: 1, y: 1 }, sl.FIT, { w: 0, h: 0 }, shown), null)
  assert.equal(sl.pointToFrame({ x: 1, y: 1 }, { zoom: 0, x: 0, y: 0 }, box, shown), null)
  assert.equal(sl.pointToFrame({ x: 1, y: 1 }, sl.FIT, box, { w: 0, h: 0 }), null)
})

test('pinça e dois toques: o ponto sob os dedos fica onde estava, o zoom vai de 1× a 4× e nunca sobra fundo', () => {
  const box = { w: 400, h: 800 }
  const shown = { w: 400, h: 250 }
  const frame = (p, v) => sl.pointToFrame(p, v, box, shown)
  const from = { x: 300, y: 400 }
  const zoomed = sl.pinchView(sl.FIT, box, shown, from, from, 2)
  assert.deepEqual(zoomed, { zoom: 2, x: -100, y: 0 }, 'a imagem é mais baixa que a caixa: nada de deslocar para cima ou para baixo')
  assert.deepEqual(frame(from, zoomed), frame(from, sl.FIT), 'o ponto sob o dedo é o mesmo antes e depois')
  // os dedos andaram junto com a pinça: o ponto acompanha
  const moved = sl.pinchView(sl.FIT, box, shown, from, { x: 250, y: 400 }, 2)
  assert.deepEqual(frame({ x: 250, y: 400 }, moved), frame(from, sl.FIT))
  // limites do zoom
  assert.equal(sl.pinchView(sl.FIT, box, shown, from, from, 10).zoom, 4)
  assert.deepEqual(sl.pinchView(zoomed, box, shown, from, from, 0.2), sl.FIT, 'voltando a 1× o deslocamento some')
  // nunca passa da borda: com zoom 4 e dedo na ponta, a imagem para na borda da caixa
  assert.equal(sl.pinchView(sl.FIT, box, shown, { x: 390, y: 400 }, { x: 390, y: 400 }, 4).x, -570)
  const edge = sl.pinchView(sl.FIT, box, shown, { x: 400, y: 400 }, { x: 400, y: 400 }, 4)
  assert.equal(edge.x, -600, 'limite = (4 × 400 − 400) / 2 = 600 para a esquerda')
  assert.equal(sl.pinchView(sl.FIT, box, shown, { x: 400, y: 400 }, { x: 100, y: 400 }, 4).x, -600, 'dedos andando além do limite também não passam da borda')
  assert.deepEqual(sl.clampView({ zoom: 9, x: 5000, y: -5000 }, box, shown), { zoom: 4, x: 600, y: -100 }, 'com 4× a imagem (250 × 4) passa 200 px da caixa (800): 100 para cada lado')
  assert.deepEqual(sl.clampView({ zoom: NaN, x: NaN, y: NaN }, box, shown), sl.FIT)
  // dois toques: sem zoom vai a 2,5× em volta do toque; com zoom volta a 1×
  const dbl = sl.doubleTapView(sl.FIT, box, shown, from)
  assert.equal(dbl.zoom, sl.DOUBLE_TAP_ZOOM)
  assert.deepEqual(frame(from, dbl), frame(from, sl.FIT))
  assert.deepEqual(sl.doubleTapView(dbl, box, shown, from), sl.FIT)
  assert.deepEqual(sl.doubleTapView({ zoom: 1.02, x: 0, y: 0 }, box, shown, from).zoom, sl.DOUBLE_TAP_ZOOM, 'quase 1× conta como sem zoom')
  assert.equal(sl.formatZoom(2.5), '2,5×')
  assert.equal(sl.formatZoom(1), '1,0×')
  assert.equal(sl.formatZoom(9), '4,0×')
})

test('gestos: pinça x rolagem de dois dedos, dois toques, rolagem em unidades de roda', () => {
  const start = { dist: 100, center: { x: 200, y: 400 } }
  const c = sl.classifyTwoFingers
  // pinça: a distância muda 20 px ou mais (nos dois modos)
  assert.equal(c(start, { dist: 125, center: start.center }, true), 'pinch')
  assert.equal(c(start, { dist: 80, center: start.center }, true), 'pinch')
  assert.equal(c(start, { dist: 125, center: start.center }, false), 'pinch')
  // dedos juntos andando: rolagem no modo Controlar, arrasto da imagem fora dele
  assert.equal(c(start, { dist: 104, center: { x: 200, y: 420 } }, true), 'scroll')
  assert.equal(c(start, { dist: 104, center: { x: 200, y: 420 } }, false), 'pinch')
  // ainda não deu para saber
  assert.equal(c(start, { dist: 110, center: { x: 203, y: 405 } }, true), 'undecided')
  // dois toques
  const tap = { t: 1000, x: 10, y: 10 }
  assert.equal(sl.isDoubleTap(tap, { t: 1250, x: 30, y: 10 }), true)
  assert.equal(sl.isDoubleTap(tap, { t: 1400, x: 10, y: 10 }), false, 'devagar demais')
  assert.equal(sl.isDoubleTap(tap, { t: 1100, x: 200, y: 10 }), false, 'longe demais')
  assert.equal(sl.isDoubleTap(null, { t: 1100, x: 10, y: 10 }), false)
  assert.equal(sl.isDoubleTap(tap, { t: 900, x: 10, y: 10 }), false, 'relógio voltou')
  // rolagem: o conteúdo acompanha o dedo (dedo para baixo = roda para cima = positivo); com zoom anda menos
  assert.equal(sl.wheelFromDrag(10, 1), 40)
  assert.equal(sl.wheelFromDrag(-10, 1), -40)
  assert.equal(sl.wheelFromDrag(10, 2), 20)
  assert.equal(sl.wheelFromDrag(0.1, 1), 0)
  assert.equal(sl.wheelFromDrag(5000, 1), 1200)
  assert.equal(sl.wheelFromDrag(-5000, 1), -1200)
  assert.ok(sl.LONG_PRESS_MS === 500 && sl.SCROLL_EVERY_MS >= 40, 'meio segundo para o botão direito; rolagem no máximo uns 14 comandos por segundo')
})

test('resposta de um comando: cada status vira um passo (ok, devagar, pausa, desligado, bloqueado, descarta, falha, encerra)', () => {
  const step = sl.inputStep
  assert.deepEqual(step(200, null), { kind: 'ok' })
  assert.deepEqual(step(429, 'ritmo'), { kind: 'slow' })
  assert.deepEqual(step(409, 'pausado', 1800), { kind: 'paused', ms: 1800 })
  assert.deepEqual(step(409, 'pausado'), { kind: 'paused', ms: 3000 })
  assert.deepEqual(step(409, 'pausado', 99999), { kind: 'paused', ms: 3000 })
  assert.deepEqual(step(409, 'pausado', -5), { kind: 'paused', ms: 0 })
  assert.deepEqual(step(409, 'controle-desligado'), { kind: 'off' })
  assert.deepEqual(step(409, 'bloqueada'), { kind: 'locked' })
  assert.deepEqual(step(400, 'valor'), { kind: 'drop' })
  assert.deepEqual(step(413, null), { kind: 'drop' })
  for (const [status, error] of [[0, null], [502, 'captura'], [502, 'host'], [504, 'velho'], [500, null]]) assert.deepEqual(step(status, error), { kind: 'fail' }, `${status} ${error}`)
  // o resto acaba a visão (a sessão não existe mais)
  assert.deepEqual(step(409, 'parada'), { kind: 'end', error: 'stopped' })
  assert.deepEqual(step(409, 'jogo'), { kind: 'end', error: 'game' })
  assert.deepEqual(step(409, 'ocupada'), { kind: 'end', error: 'busy' })
  assert.deepEqual(step(401, null), { kind: 'end', error: 'revoked' })
  assert.deepEqual(step(403, null), { kind: 'end', error: 'owner' })
  assert.deepEqual(step(409, 'fechado'), { kind: 'end', error: 'closed' })
  // avisos: nada para "ok" nem para "encerra" (quem encerra mostra o próprio motivo)
  assert.equal(sl.inputNotice({ kind: 'ok' }), null)
  assert.equal(sl.inputNotice({ kind: 'end', error: 'stopped' }), null)
  for (const kind of ['slow', 'paused', 'off', 'locked', 'drop', 'fail']) assert.ok((sl.inputNotice({ kind, ms: 1 }) ?? '').length > 8, kind)
  assert.match(sl.inputNotice({ kind: 'paused', ms: 1 }), /mouse ou no teclado do PC/)
})

test('digitar: o que mudou no campo vira apagar + texto, sem partir emoji, em pedidos dentro do limite da ponte', () => {
  const d = sl.diffTyped
  const pad = sl.TYPE_PAD
  assert.equal(pad.length, 24)
  assert.deepEqual(d(pad, pad + 'a'), { deleted: 0, inserted: 'a' })
  assert.deepEqual(d(pad + 'abc', pad + 'ab'), { deleted: 1, inserted: '' })
  assert.deepEqual(d(pad, pad.slice(0, -1)), { deleted: 1, inserted: '' }, 'Apagar do celular com o campo vazio apaga no PC')
  assert.deepEqual(d('ab', 'xy'), { deleted: 2, inserted: 'xy' })
  assert.deepEqual(d('olá', 'olá!'), { deleted: 0, inserted: '!' })
  assert.deepEqual(d('', ''), { deleted: 0, inserted: '' })
  // o teclado do celular troca a palavra inteira ao corrigir: apaga o que mudou e digita de novo
  assert.deepEqual(d(pad + 'ol', pad + 'olá'), { deleted: 0, inserted: 'á' })
  assert.deepEqual(d(pad + 'cassa', pad + 'casa'), { deleted: 2, inserted: 'a' })
  // emoji não é partido ao meio (par substituto) e conta um caractere só
  assert.deepEqual(d('a\u{1F600}', 'a\u{1F601}'), { deleted: 1, inserted: '\u{1F601}' })
  assert.deepEqual(d('ab\u{1F600}', 'ab'), { deleted: 1, inserted: '' })
  // fila: a ordem do que o dedo fez é mantida e o que é do mesmo tipo e está seguido se junta
  let ops = []
  ops = sl.pushTyped(ops, 0, 'ab')
  ops = sl.pushTyped(ops, 0, 'c')
  assert.deepEqual(ops, [{ kind: 'text', text: 'abc' }])
  ops = sl.pushTyped(ops, 2, '')
  ops = sl.pushTyped(ops, 1, 'x')
  assert.deepEqual(ops, [{ kind: 'text', text: 'abc' }, { kind: 'backspace', n: 3 }, { kind: 'text', text: 'x' }])
  ops = sl.pushKey(ops, 'enter')
  ops = sl.pushKey(ops, 'backspace')
  ops = sl.pushKey(ops, 'backspace')
  assert.deepEqual(ops.slice(3), [{ kind: 'key', key: 'enter' }, { kind: 'backspace', n: 2 }])
  assert.deepEqual(sl.pushTyped([], 0, ''), [], 'nada mudou, nada entra')
  assert.deepEqual(sl.pushTyped(ops, 0, '').length, ops.length)
  // pedidos: apagar até 30 por vez, texto até 500 caracteres por vez (nunca partindo um emoji), tecla é um pedido
  assert.deepEqual(sl.typedBodies({ kind: 'backspace', n: 65 }), [{ kind: 'key', key: 'backspace', repeat: 30 }, { kind: 'key', key: 'backspace', repeat: 30 }, { kind: 'key', key: 'backspace', repeat: 5 }])
  assert.deepEqual(sl.typedBodies({ kind: 'backspace', n: 1 }), [{ kind: 'key', key: 'backspace', repeat: 1 }])
  assert.deepEqual(sl.typedBodies({ kind: 'backspace', n: 0 }), [])
  assert.deepEqual(sl.typedBodies({ kind: 'key', key: 'tab' }), [{ kind: 'key', key: 'tab' }])
  const long = sl.typedBodies({ kind: 'text', text: 'x'.repeat(1200) })
  assert.deepEqual(long.map((b) => b.text.length), [500, 500, 200])
  const emoji = sl.typedBodies({ kind: 'text', text: 'a'.repeat(499) + '\u{1F600}' + 'b' })
  assert.deepEqual(emoji.map((b) => [...b.text].length), [500, 1])
  assert.equal(emoji.map((b) => b.text).join(''), 'a'.repeat(499) + '\u{1F600}' + 'b')
  // o que a ponte recusaria é tirado antes: controle, quebra de linha, par substituto quebrado
  assert.equal(sl.cleanTyped('a\nb\tc\u0000d\u007fe\u2028f'), 'abcdef')
  assert.equal(sl.cleanTyped('ok \u{1F600} ç'), 'ok \u{1F600} ç')
  assert.equal(sl.cleanTyped('a\ud83db'), 'ab', 'metade de um par some')
  assert.equal(sl.cleanTyped('a\ude00b'), 'ab')
  // as teclas da fileira são exatamente as que a ponte aceita
  assert.deepEqual([...sl.SPECIAL_KEYS], ['enter', 'backspace', 'tab', 'esc', 'up', 'down', 'left', 'right', 'win', 'delete', 'home', 'end', 'pageup', 'pagedown', 'space', 'f5', 'f11', 'shift+tab', 'alt+tab', 'alt+f4', 'ctrl+a', 'ctrl+c', 'ctrl+v', 'ctrl+x', 'ctrl+z', 'ctrl+y', 'ctrl+f', 'ctrl+s', 'ctrl+w', 'ctrl+t', 'ctrl+l'])
  for (const k of sl.SPECIAL_KEYS) assert.ok(sl.KEY_LABELS[k].label && sl.KEY_LABELS[k].aria, k)
})

test('controlar a tela: cliente HTTP manda o corpo certo só ao note, com o token, e nada de texto digitado fica guardado (fetch falso)', async () => {
  const calls = []
  const realFetch = globalThis.fetch
  const realWindow = globalThis.window
  globalThis.window = { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) }
  let reply = { status: 200, body: { until: 1789000000000, screens: 2, screen: 0, control: true } }
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return {
      status: reply.status,
      headers: { get: () => 'application/json' },
      json: async () => {
        if (reply.body === undefined) throw new Error('sem corpo')
        return reply.body
      },
    }
  }
  const note = { host: 'thinkpad.tail1234.ts.net', token: 'T'.repeat(43) }
  try {
    assert.deepEqual(await sapi.screenControl(note, true), { ok: true, session: { until: 1789000000000, screens: 2, screen: 0, control: true } })
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/screen/control')
    assert.equal(calls[0].init.method, 'POST')
    assert.equal(calls[0].init.body, '{"on":true}')
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${note.token}`)
    assert.equal(calls[0].init.credentials, 'omit')
    assert.equal(calls[0].init.referrerPolicy, 'no-referrer')
    reply = { status: 409, body: { error: 'controle-desligado', texto: 'SEGREDO' } }
    assert.deepEqual(await sapi.screenControl(note, true), { ok: false, error: 'nocontrol' })
    reply = { status: 409, body: { error: 'jogo' } }
    assert.deepEqual(await sapi.screenControl(note, true), { ok: false, error: 'game' })

    // comando: o corpo vai como está, a resposta devolve só o status, o motivo e os ms da pausa
    calls.length = 0
    reply = { status: 200, body: { ok: true } }
    const click = { kind: 'click', x: 0.25, y: 0.5, button: 'right' }
    assert.deepEqual(await sapi.screenInput(note, click), { status: 200, error: undefined, ms: undefined })
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/screen/input')
    assert.equal(calls[0].init.method, 'POST')
    assert.deepEqual(JSON.parse(calls[0].init.body), click)
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${note.token}`)
    assert.equal(calls[0].init.keepalive, undefined, 'comando de teclado nunca sobrevive à página')
    reply = { status: 409, body: { error: 'pausado', ms: 1800, texto: 'SEGREDO' } }
    assert.deepEqual(await sapi.screenInput(note, { kind: 'key', key: 'enter' }), { status: 409, error: 'pausado', ms: 1800 })
    reply = { status: 429, body: { error: 'ritmo' } }
    assert.equal((await sapi.screenInput(note, { kind: 'scroll', dy: -40 })).status, 429)
    reply = { status: 502, body: undefined }
    assert.deepEqual(await sapi.screenInput(note, { kind: 'text', text: 'segredo' }), { status: 502, error: undefined, ms: undefined }, 'sem corpo de erro')
    globalThis.fetch = async () => {
      throw new Error('sem rede')
    }
    assert.deepEqual(await sapi.screenInput(note, { kind: 'text', text: 'segredo' }), { status: 0, error: null })
    assert.deepEqual(await sapi.screenControl(note, false), { ok: false, error: 'network' })

    // endereço que não é de note: nenhuma chamada, nenhum token enviado
    calls.length = 0
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init })
      return { status: 200, headers: { get: () => null }, json: async () => ({}) }
    }
    const evil = { host: 'evil.com', token: note.token }
    assert.deepEqual(await sapi.screenControl(evil, true), { ok: false, error: 'network' })
    assert.deepEqual(await sapi.screenInput(evil, { kind: 'key', key: 'enter' }), { status: 0, error: null })
    assert.equal(calls.length, 0)
  } finally {
    globalThis.fetch = realFetch
    globalThis.window = realWindow
  }
})

test('controlar a tela: o código da PWA não guarda o que se digita, não loga e o controle nasce desligado', () => {
  const files = ['phone/screen.tsx', 'phone/screen-api.ts', 'phone/screen-control.tsx', 'phone/use-screen-input.ts', 'phone/use-view-gestures.ts', 'phone/screen-logic.ts'].map((f) => [f, src(f)])
  for (const [name, text] of files) {
    const code = text.replace(/\/\/ .*$/gm, '')
    assert.ok(!/localStorage|sessionStorage|indexedDB|caches\.|navigator\.clipboard|FormData|console\./.test(code), `${name}: nada de armazenamento, área de transferência nem log`)
  }
  const viewer = src('phone/screen.tsx')
  // cada sessão começa só vendo; o PC é quem liga o controle (screenControl), a pedido da chave
  assert.ok(viewer.includes('screenControl(note, !control)'))
  assert.ok(!/useState<ScreenSession>\(\{[^}]*control: true/.test(viewer))
  // a chave só liga com o ajuste do PC; sem ele, apagada
  assert.ok(viewer.includes('available={canControl}') && viewer.includes('canControl={info.control}'))
  // o teclado só existe com o controle ligado e o campo recebe o foco no mesmo toque
  assert.ok(viewer.includes('{control && keyboard && <ScreenKeyboard') && viewer.includes('flushSync(() => setKeyboard(true))'))
  // fila de digitação: perde o resto quando o PC pausa, desliga ou bloqueia
  const input = src('phone/use-screen-input.ts')
  assert.ok(input.includes("step.kind === 'paused' || step.kind === 'off' || step.kind === 'locked' || step.kind === 'end'"))
  assert.ok(input.includes('MAX_IN_FLIGHT'))
})

test('ver a tela: cliente HTTP só fala com o note, manda o token só a ele e nada fica guardado (fetch falso)', async () => {
  const calls = []
  const realFetch = globalThis.fetch
  const realWindow = globalThis.window
  globalThis.window = { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) }
  /** @type {{ status: number, body: unknown, type?: string, blob?: Blob }} */
  let reply = { status: 200, body: { until: 1789000000000, screens: 2, screen: 0 } }
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return {
      status: reply.status,
      headers: { get: (name) => (name.toLowerCase() === 'content-type' ? (reply.type ?? 'application/json; charset=utf-8') : null) },
      json: async () => {
        if (reply.body === undefined) throw new Error('sem corpo')
        return reply.body
      },
      blob: async () => reply.blob,
    }
  }
  const note = { host: 'thinkpad.tail1234.ts.net', token: 'T'.repeat(43) }
  try {
    // start / switch: POST com a tela escolhida e o token do note
    const started = await sapi.screenStart(note, 0)
    assert.deepEqual(started, { ok: true, session: { until: 1789000000000, screens: 2, screen: 0, control: false } })
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/screen/start')
    assert.equal(calls[0].init.method, 'POST')
    assert.equal(calls[0].init.body, '{"screen":0}')
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${note.token}`)
    assert.equal(calls[0].init.credentials, 'omit')
    assert.equal(calls[0].init.redirect, 'error')
    assert.equal(calls[0].init.referrerPolicy, 'no-referrer')
    assert.equal(calls[0].init.cache, 'no-store')
    reply = { status: 200, body: { until: 1789000000000, screens: 2, screen: 1 } }
    assert.deepEqual(await sapi.screenSwitch(note, 1), { ok: true, session: { until: 1789000000000, screens: 2, screen: 1, control: false } })
    assert.equal(calls[1].url, 'https://thinkpad.tail1234.ts.net/api/screen/switch')
    assert.equal(calls[1].init.body, '{"screen":1}')
    // resposta fora do formato, recusas e rede
    reply = { status: 200, body: { lixo: true } }
    assert.deepEqual(await sapi.screenStart(note, 0), { ok: false, error: 'server' })
    for (const [status, error, kind] of [[409, 'tela-desligada', 'off'], [409, 'jogo', 'game'], [409, 'ocupada', 'busy'], [429, 'limite', 'limit'], [401, 'token', 'revoked'], [502, 'host', 'server']]) {
      reply = { status, body: { error, texto: 'SEGREDO' } }
      assert.deepEqual(await sapi.screenStart(note, 0), { ok: false, error: kind }, `${status} ${error}`)
    }
    reply = { status: 409, body: undefined }
    assert.deepEqual(await sapi.screenStart(note, 0), { ok: false, error: 'failed' }, 'sem corpo de erro')

    // quadro: JPEG vira Blob; 204 é "igual"; erro traz só o motivo
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })
    calls.length = 0
    reply = { status: 200, type: 'image/jpeg', blob: jpeg, body: undefined }
    const abort = new AbortController()
    const frame = await sapi.screenFrame(note, abort.signal)
    assert.equal(frame.status, 200)
    assert.equal(frame.blob, jpeg)
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/screen/frame')
    assert.equal(calls[0].init.method, undefined, 'GET')
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${note.token}`)
    reply = { status: 204, type: 'image/jpeg', body: undefined }
    assert.deepEqual(await sapi.screenFrame(note, abort.signal), { status: 204, error: null, contentType: 'image/jpeg', blob: null })
    reply = { status: 409, body: { error: 'bloqueada' } }
    const locked = await sapi.screenFrame(note, abort.signal)
    assert.deepEqual([locked.status, locked.error, locked.blob], [409, 'bloqueada', null])
    reply = { status: 200, type: 'text/html', body: { error: 'x' } }
    assert.equal((await sapi.screenFrame(note, abort.signal)).blob, null, '200 que não é JPEG não vira imagem')

    // parar: POST que sobrevive à aba fechando, sem esperar
    calls.length = 0
    reply = { status: 200, body: { ok: true } }
    sapi.screenStop(note)
    assert.equal(calls[0].url, 'https://thinkpad.tail1234.ts.net/api/screen/stop')
    assert.equal(calls[0].init.method, 'POST')
    assert.equal(calls[0].init.keepalive, true)

    // endereço que não é de note: nenhuma chamada, nenhum token enviado
    const before = calls.length
    const evil = { host: 'evil.com', token: note.token }
    assert.deepEqual(await sapi.screenStart(evil, 0), { ok: false, error: 'network' })
    assert.deepEqual(await sapi.screenSwitch(evil, 0), { ok: false, error: 'network' })
    assert.equal((await sapi.screenFrame(evil, abort.signal)).status, 0)
    sapi.screenStop(evil)
    assert.equal(calls.length, before)
  } finally {
    globalThis.fetch = realFetch
    globalThis.window = realWindow
  }
})

test('ver a tela: o código da PWA não guarda imagem, não baixa nada e só mostra com o ajuste ligado', () => {
  const viewer = src('phone/screen.tsx')
  const api = src('phone/screen-api.ts')
  for (const text of [viewer, api]) {
    assert.ok(!/localStorage|sessionStorage|indexedDB|caches\.|FileReader|navigator\.share|\.download\b|createElement\('a'\)|window\.open|FormData/.test(text), 'nada de armazenamento, download nem compartilhamento')
  }
  assert.ok(viewer.includes('URL.createObjectURL') && viewer.includes('URL.revokeObjectURL'), 'o quadro vira URL local e é solto')
  assert.ok(viewer.includes("document.addEventListener('visibilitychange'"), 'aba escondida para de pedir quadros')
  assert.ok(viewer.includes('if (!info?.enabled) return null'), 'sem o ajuste do PC nem aparece')
  assert.ok(!/setInterval\([^)]*screenFrame/.test(viewer), 'um quadro de cada vez, nunca por intervalo')
  // a tela só aparece dentro do controle do PC, com o estado do PC lido da ponte
  assert.ok(src('phone/control.tsx').includes('<PcScreen note={note} info={pc?.screen ?? null}'))
  // nada de endereço de fora: a URL vem do noteUrl (só /api/ de um host de note)
  assert.ok(api.includes('noteUrl(note.host'))
  assert.ok(!/https?:\/\//.test(api.replace(/\/\/ .*$/gm, '')), 'nenhum endereço fixo')
})

test('aviso "Tela vista": mensagem do host conferida, textos do chip e do cartão', () => {
  assert.deepEqual(share.NO_SCREEN_SHARE, { on: false, until: 0, screen: 0, control: false })
  assert.deepEqual(share.parseScreenShare({ on: true, until: 1789000000000, screen: 1 }), { on: true, until: 1789000000000, screen: 1, control: false })
  assert.deepEqual(share.parseScreenShare({ on: true }), { on: true, until: 0, screen: 0, control: false }, 'sem prazo continua ligado: o aviso não pode sumir')
  assert.deepEqual(share.parseScreenShare({ on: true, until: -5, screen: 9 }), { on: true, until: 0, screen: 0, control: false })
  assert.deepEqual(share.parseScreenShare({ on: true, until: 'logo', screen: 1.5 }), { on: true, until: 0, screen: 0, control: false })
  for (const off of [{}, { on: false }, { on: 'true' }, { on: 1 }, { on: null }]) assert.deepEqual(share.parseScreenShare(off), share.NO_SCREEN_SHARE, JSON.stringify(off))
  // controle: só o booleano true marca; desligado nunca leva controle
  assert.equal(share.parseScreenShare({ on: true, control: true }).control, true)
  for (const bad of ['sim', 1, null, 'true']) assert.equal(share.parseScreenShare({ on: true, control: bad }).control, false, JSON.stringify(bad))
  assert.deepEqual(share.parseScreenShare({ on: false, control: true }), share.NO_SCREEN_SHARE)
  const on = { on: true, until: 10_000, screen: 0, control: false }
  assert.equal(share.screenShareLeft(on, 4_000), 6)
  assert.equal(share.screenShareLeft(on, 99_000), 0)
  assert.equal(share.screenShareLeft({ on: true, until: 0, screen: 0, control: false }, 1), 0)
  assert.equal(share.screenShareLeft({ ...on, on: false }, 1_000), 0)
  assert.equal(share.formatScreenLeft(271), '4:31')
  assert.equal(share.formatScreenLeft(-1), '0:00')
  assert.equal(share.screenShareWhich(on), 'Tela principal')
  assert.equal(share.screenShareWhich({ ...on, screen: 1 }), 'Tela 2')
  assert.match(share.screenShareTitle({ ...on, screen: 1 }), /vendo a tela \(Tela 2\)/)
  // controlando: o chip, o cartão, o título e o botão do painel dizem que é controle
  const ctl = { ...on, control: true }
  assert.deepEqual([share.screenShareChipLabel(on), share.screenShareChipLabel(ctl)], ['Tela vista', 'Tela controlada'])
  assert.deepEqual([share.screenShareHeadline(on), share.screenShareHeadline(ctl)], ['O celular está vendo a tela', 'O celular está controlando a tela'])
  assert.match(share.screenShareTitle(ctl), /controlando a tela \(mouse e teclado\) \(Tela principal\)/)
  assert.equal(share.screenShareStopLabel(on), 'Parar: o celular está vendo a tela')
  assert.equal(share.screenShareStopLabel(ctl), 'Parar: o celular está controlando a tela')
  assert.equal(share.SCREEN_CARD_MS, 6000)
})

test('aviso "Tela vista": chip ao lado da privacidade, cartão com [Parar] e nenhuma imagem no notch', () => {
  const pill = src('components/closed-pill.tsx')
  assert.ok(pill.indexOf('<PrivacyChip />') >= 0 && pill.indexOf('<ScreenViewChip onOpen={onScreenView} />') > pill.indexOf('<PrivacyChip />'))
  const card = src('components/screen-view-card.tsx')
  assert.ok(card.includes('Parar') && card.includes('screenShareHeadline(share)'))
  const hook = src('hooks/use-screen-share.ts')
  assert.ok(hook.includes("type: 'screenShareStop'") && hook.includes("message.type === 'screenShare'"))
  // ligar o controle reabre o cartão; desligar ou trocar de tela não
  assert.ok(hook.includes('const controlStarted = share.on && share.control && !before.control') && hook.includes('if (newSession || controlStarted) openCard()'))
  const stopBtn = src('components/screen-view-stop.tsx')
  assert.ok(!/<img|image\/|blob:|createObjectURL/.test(card + src('components/screen-view-chip.tsx') + stopBtn + hook), 'o notch nunca recebe nem mostra o quadro')
  // passar o mouse (o padrão) abre o painel antes de o chip ser clicável: o painel aberto também tem o Parar, no cabeçalho
  assert.ok(stopBtn.includes('Parar tela') && stopBtn.includes('onClick={stop}'))
  assert.ok(src('components/panel-view.tsx').includes('<ScreenViewStop />'))
  // o contrato tem as duas mensagens
  const contract = src('contracts/messages.ts')
  assert.ok(contract.includes("{ type: 'screenShare'; on: boolean; until?: number; screen?: number; control?: boolean }"))
  assert.ok(contract.includes("{ type: 'screenShareStop' }"))
})

test('PWA: atividade da sessão (parseState + sessionLine) e abas do note', () => {
  const since = new Date(Date.now() - 125e3).toISOString()
  const st = logic.parseState({ pc: { name: 'a' }, notch: { alive: true }, claude: { sessions: [
    { project: 'proj', state: 'working', title: 'Conversa', activity: 'Editando arquivo', since },
    { project: 'x', state: 'working', title: '', activity: 'A'.repeat(90), since: 'lixo' },
    { project: 'y', state: 'done', title: 't' },
  ] } })
  const [a, b, c] = st.claude.sessions
  assert.equal(a.activity, 'Editando arquivo')
  assert.equal(b.activity.length, 40)
  assert.equal(b.since, null)
  assert.equal(c.activity, null)
  const now = Date.now()
  assert.deepEqual(logic.sessionLine(a, now), { name: 'proj · Conversa', detail: 'Editando arquivo · há 2 min' })
  assert.deepEqual(logic.sessionLine(c, now), { name: 'y · t', detail: 'pronto' })
  assert.deepEqual(logic.sessionLine({ project: '', state: 'waiting', title: '', activity: 'Esperando você', since: null }, now), { name: 'sessão', detail: 'Esperando você' })
  assert.deepEqual(logic.NOTE_TABS.map((t) => t.id), ['now', 'control', 'apps', 'screen', 'power', 'settings'])
})

test('powerTabIcon: raio na tomada, nível fora dela, botão de ligar sem bateria', () => {
  assert.equal(control.powerTabIcon(null), 'power')
  assert.equal(control.powerTabIcon({ pct: 100, plugged: true, charging: false }), 'charging', 'na tomada cheia também mostra o raio')
  assert.equal(control.powerTabIcon({ pct: 5, plugged: true, charging: true }), 'charging', 'tomada vence o nível baixo')
  assert.equal(control.powerTabIcon({ pct: 100, plugged: false, charging: false }), 'full')
  assert.equal(control.powerTabIcon({ pct: 70, plugged: false, charging: false }), 'full')
  assert.equal(control.powerTabIcon({ pct: 69, plugged: false, charging: false }), 'medium')
  assert.equal(control.powerTabIcon({ pct: 35, plugged: false, charging: false }), 'medium')
  assert.equal(control.powerTabIcon({ pct: 34, plugged: false, charging: false }), 'low')
  assert.equal(control.powerTabIcon({ pct: 15, plugged: false, charging: false }), 'low')
  assert.equal(control.powerTabIcon({ pct: 14, plugged: false, charging: false }), 'critical')
})

// ---------- celular: bateria do celular no notch ----------

const local = (h, m, dayOffset = 0) => new Date(2026, 11, 25 + dayOffset, h, m, 0).toISOString() // hora local, para o teste valer em qualquer fuso
const NOW = new Date(2026, 11, 25, 15, 0, 0).getTime()
const reading = (level, charging, at) => ({ level, charging, at })

test('parseBattery (lib/phone): só nível inteiro de 0 a 100, charging booleano e hora válida', () => {
  const at = local(14, 32)
  assert.deepEqual(phone.parseBattery({ level: 62, charging: true, at }), { level: 62, charging: true, at })
  assert.deepEqual(phone.parseBattery({ level: 0, charging: false, at }), { level: 0, charging: false, at })
  for (const bad of [null, undefined, 'x', 5, [], {}, { level: 62, charging: true }, { level: 62, at }, { level: '62', charging: true, at }, { level: 101, charging: true, at }, { level: -1, charging: true, at }, { level: 50.5, charging: true, at }, { level: 50, charging: 1, at }, { level: 50, charging: true, at: 'ontem' }, { level: 50, charging: true, at: 5 }]) {
    assert.equal(phone.parseBattery(bad), null, JSON.stringify(bad))
  }
})

test('parsePhoneMessage: o aparelho leva a bateria só quando a leitura é válida (nunca {})', () => {
  const at = local(14, 32)
  const dev = (extra) => ({ id: '0123456789abcdef', name: 'Pixel', createdAt: at, seenAt: at, ...extra })
  const parse = (devices) => phone.parsePhoneMessage({ available: true, state: { ...good.state, devices } }).state.devices
  const [ok] = parse([dev({ battery: { level: 62, charging: false, at } })])
  assert.deepEqual(ok.battery, { level: 62, charging: false, at })
  for (const battery of [undefined, null, {}, { level: 999, charging: false, at }, 'texto', { level: 5, charging: 'sim', at }]) {
    const [d] = parse([dev({ battery })])
    assert.equal('battery' in d, false, JSON.stringify(battery))
  }
})

test('batteryAge: 29 min normal, 31 min esmaecida, 25 h some; hora ruim ou do futuro some', () => {
  const at = (minAgo) => new Date(NOW - minAgo * 60_000).toISOString()
  assert.equal(phone.batteryAge(reading(50, false, at(0)), NOW), 'fresh')
  assert.equal(phone.batteryAge(reading(50, false, at(29)), NOW), 'fresh')
  assert.equal(phone.batteryAge(reading(50, false, at(30)), NOW), 'fresh')
  assert.equal(phone.batteryAge(reading(50, false, at(31)), NOW), 'old')
  assert.equal(phone.batteryAge(reading(50, false, at(23 * 60 + 59)), NOW), 'old')
  assert.equal(phone.batteryAge(reading(50, false, at(24 * 60 + 1)), NOW), 'hidden')
  assert.equal(phone.batteryAge(reading(50, false, at(25 * 60)), NOW), 'hidden')
  assert.equal(phone.batteryAge(reading(50, false, at(-3)), NOW), 'fresh', 'segundos de diferença de relógio não escondem')
  assert.equal(phone.batteryAge(reading(50, false, at(-60)), NOW), 'hidden', 'hora no futuro')
  assert.equal(phone.batteryAge(reading(50, false, 'lixo'), NOW), 'hidden')
})

test('newestBattery: escolhe a leitura mais nova entre os aparelhos e ignora quem sumiu', () => {
  const at = (minAgo) => new Date(NOW - minAgo * 60_000).toISOString()
  const dev = (id, name, battery) => ({ id, name, createdAt: '', seenAt: '', battery })
  assert.equal(phone.newestBattery([], NOW), null)
  assert.equal(phone.newestBattery([dev('a', 'A', undefined)], NOW), null)
  assert.equal(phone.newestBattery([dev('a', 'A', reading(50, false, at(25 * 60)))], NOW), null, 'mais de 24 h')
  const best = phone.newestBattery([dev('a', 'Velho', reading(90, false, at(120))), dev('b', 'Novo', reading(40, true, at(3))), dev('c', 'Nunca', undefined), dev('d', 'Sumido', reading(10, false, at(48 * 60)))], NOW)
  assert.equal(best.device.name, 'Novo')
  assert.equal(best.battery.level, 40)
  assert.equal(best.age, 'fresh')
  assert.equal(phone.newestBattery([dev('a', 'A', reading(90, false, at(120)))], NOW).age, 'old')
})

test('batteryValue e batteryTip: "62% · 14:32" e a dica com o nome, a hora e o aviso do app aberto', () => {
  const b = reading(62, false, local(14, 32))
  assert.equal(phone.batteryValue(b), '62% · 14:32')
  assert.equal(phone.batteryValue(reading(5, true, local(9, 7))), '5% · 09:07')
  assert.equal(phone.batteryTip({ id: 'a', name: 'Pixel', createdAt: '', seenAt: '' }, b), 'Celular: Pixel · 62% · lido às 14:32 · atualiza com o app aberto')
  assert.equal(phone.batteryTip({ id: 'a', name: 'Pixel', createdAt: '', seenAt: '' }, reading(62, true, local(14, 32))), 'Celular: Pixel · 62% · carregando · lido às 14:32 · atualiza com o app aberto')
})

test('deviceSeenLine (Ajustes › Celular): visto + bateria; carregando só com leitura recente; de outro dia "há N dias"', () => {
  const seenAt = new Date(NOW - 30_000).toISOString()
  const dev = (battery) => ({ id: 'a', name: 'Pixel', createdAt: '', seenAt, battery })
  assert.equal(phone.deviceSeenLine(dev(undefined), NOW), 'visto agora', 'sem leitura: como antes')
  assert.equal(phone.deviceSeenLine(dev(reading(62, false, local(14, 32))), NOW), 'visto agora · 62% às 14:32')
  assert.equal(phone.deviceSeenLine(dev(reading(62, true, local(14, 50))), NOW), 'visto agora · 62% às 14:50 · carregando')
  assert.equal(phone.deviceSeenLine(dev(reading(62, true, local(11, 0))), NOW), 'visto agora · 62% às 11:00', 'carregando de 4 h atrás não vale')
  assert.equal(phone.deviceSeenLine(dev(reading(62, false, local(14, 32, -2))), NOW), 'visto agora · 62% há 2 dias')
  assert.equal(phone.deviceSeenLine(dev(reading(62, false, local(22, 0, -1))), NOW), 'visto agora · 62% há 17 h')
  assert.equal(phone.deviceSeenLine(dev(reading(62, false, 'lixo')), NOW), 'visto agora')
})

test('aviso do aparelho (devices[].push): on, lost e off passam; ponte antiga e lixo ficam sem a chave; a linha de Ajustes diz o que fazer', () => {
  const dev = (push) => ({ id: '0123456789abcdef', name: 'Xiaomi', createdAt: '', seenAt: '', ...(push === undefined ? {} : { push }) })
  const parsed = (push) => phone.parsePhoneMessage({ available: true, state: { tailscale: 'ok', serve: 'ok', url: null, pairing: null, devices: [dev(push)] } }).state.devices[0]
  for (const ok of ['on', 'lost', 'off']) assert.equal(parsed(ok).push, ok)
  for (const bad of [undefined, null, 'ON', 'perdida', 1, true, {}, [], 'on ']) assert.equal('push' in parsed(bad), false, String(bad))
  assert.deepEqual(phone.devicePushLine({ ...dev(), push: 'on' }), { text: 'avisos ligados', tone: 'ok' })
  assert.deepEqual(phone.devicePushLine({ ...dev(), push: 'off' }), { text: 'avisos desligados', tone: 'idle' })
  assert.deepEqual(phone.devicePushLine({ ...dev(), push: 'lost' }), { text: 'avisos perdidos: abra o app no celular', tone: 'warn' })
  assert.equal(phone.devicePushLine(dev()), null, 'ponte antiga: sem texto')
  // a bateria e o aviso convivem
  const both = phone.parsePhoneMessage({ available: true, state: { tailscale: 'ok', serve: 'ok', url: null, pairing: null, devices: [{ ...dev('lost'), battery: { level: 50, charging: false, at: '2026-12-11T12:00:00.000Z' } }] } }).state.devices[0]
  assert.deepEqual([both.push, both.battery.level], ['lost', 50])
})

test('toReading: 0.62 vira 62 e valor fora de 0 a 1 ou sem boolean não vira leitura', () => {
  const logic = battery
  assert.deepEqual(logic.toReading(0.62, true), { level: 62, charging: true })
  assert.deepEqual(logic.toReading(0, false), { level: 0, charging: false })
  assert.deepEqual(logic.toReading(1, false), { level: 100, charging: false })
  assert.deepEqual(logic.toReading(0.625, false), { level: 63, charging: false })
  for (const [l, c] of [[-0.1, true], [1.01, true], [NaN, true], [Infinity, true], ['0.5', true], [null, true], [0.5, 'sim'], [0.5, undefined]]) assert.equal(logic.toReading(l, c), null, String([l, c]))
})

/** Navegador, tela e bateria de mentira; `sent` junta o que o app mandaria */
function fakeBattery({ level = 0.62, charging = false, visible = true, hasApi = true, rejects = false } = {}) {
  const listeners = { document: new Map(), battery: new Map() }
  const add = (map) => (type, fn) => map.set(type, [...(map.get(type) ?? []), fn])
  const remove = (map) => (type, fn) => map.set(type, (map.get(type) ?? []).filter((f) => f !== fn))
  const manager = { level, charging, addEventListener: add(listeners.battery), removeEventListener: remove(listeners.battery) }
  const doc = { visibilityState: visible ? 'visible' : 'hidden', addEventListener: add(listeners.document), removeEventListener: remove(listeners.document) }
  const nav = hasApi ? { getBattery: async () => (rejects ? Promise.reject(new Error('negado')) : manager) } : {}
  const sent = []
  const answers = new Map()
  const send = async (target, reading, keepalive) => {
    sent.push({ id: target.id, reading, keepalive })
    return answers.get(target.id) ?? 'ok'
  }
  const fire = (where, type) => (listeners[where].get(type) ?? []).forEach((fn) => fn())
  const flush = () => new Promise((resolve) => setImmediate(resolve))
  return { manager, doc, nav, sent, answers, send, fire, flush, listeners }
}

test('reporter: manda ao abrir, ao voltar para a tela, quando muda com a tela visível e ao sair (keepalive)', async () => {
  const f = fakeBattery()
  const r = battery.createBatteryReporter({ nav: f.nav, doc: f.doc, send: f.send })
  r.setTargets([{ id: 'a' }, { id: 'b' }])
  r.start()
  await f.flush()
  assert.deepEqual(f.sent.map((s) => [s.id, s.reading.level, s.reading.charging, s.keepalive]), [['a', 62, false, false], ['b', 62, false, false]], 'ao abrir: todos os notes')
  f.sent.length = 0
  f.manager.level = 0.61
  f.fire('battery', 'levelchange')
  await f.flush()
  assert.deepEqual(f.sent.map((s) => [s.id, s.reading.level]), [['a', 61], ['b', 61]])
  f.sent.length = 0
  f.manager.charging = true
  f.fire('battery', 'chargingchange')
  await f.flush()
  assert.equal(f.sent[0].reading.charging, true)
  f.sent.length = 0
  f.doc.visibilityState = 'hidden'
  f.fire('document', 'visibilitychange')
  await f.flush()
  assert.deepEqual(f.sent.map((s) => [s.id, s.keepalive]), [['a', true], ['b', true]], 'ao sair da tela: keepalive')
  f.sent.length = 0
  f.manager.level = 0.6
  f.fire('battery', 'levelchange')
  await f.flush()
  assert.equal(f.sent.length, 0, 'mudança com a tela escondida não manda')
  f.doc.visibilityState = 'visible'
  f.fire('document', 'visibilitychange')
  await f.flush()
  assert.deepEqual(f.sent.map((s) => [s.id, s.reading.level, s.keepalive]), [['a', 60, false], ['b', 60, false]], 'ao voltar: manda de novo')
  r.stop()
})

test('reporter: sem getBattery (Firefox, Safari) ou com o pedido negado, não manda nada nem quebra', async () => {
  const none = fakeBattery({ hasApi: false })
  const r1 = battery.createBatteryReporter({ nav: none.nav, doc: none.doc, send: none.send })
  r1.setTargets([{ id: 'a' }])
  r1.start()
  await none.flush()
  assert.equal(none.sent.length, 0)
  assert.equal(none.listeners.document.size, 0, 'nem ouve a tela')
  const denied = fakeBattery({ rejects: true })
  const r2 = battery.createBatteryReporter({ nav: denied.nav, doc: denied.doc, send: denied.send })
  r2.setTargets([{ id: 'a' }])
  r2.start()
  await denied.flush()
  denied.fire('document', 'visibilitychange')
  await denied.flush()
  assert.equal(denied.sent.length, 0)
})

test('reporter: 404 = ponte antiga, para de tentar naquele note e segue nos outros; falha comum tenta de novo', async () => {
  const f = fakeBattery()
  f.answers.set('antigo', 'old')
  f.answers.set('ruim', 'fail')
  const r = battery.createBatteryReporter({ nav: f.nav, doc: f.doc, send: f.send })
  r.setTargets([{ id: 'antigo' }, { id: 'novo' }, { id: 'ruim' }])
  r.start()
  await f.flush()
  assert.deepEqual(r.oldIds, ['antigo'])
  f.sent.length = 0
  f.fire('battery', 'levelchange')
  await f.flush()
  assert.deepEqual(f.sent.map((s) => s.id), ['novo', 'ruim'], 'o antigo ficou de fora; a falha comum continua tentando')
  r.stop()
})

test('reporter: envio que explode é ignorado; note novo recebe na hora; stop solta tudo', async () => {
  const f = fakeBattery()
  let boom = true
  const send = async (target, reading, keepalive) => {
    f.sent.push({ id: target.id })
    if (boom) throw new Error('rede')
    return 'ok'
  }
  const r = battery.createBatteryReporter({ nav: f.nav, doc: f.doc, send })
  r.setTargets([{ id: 'a' }])
  r.start()
  await f.flush()
  assert.equal(f.sent.length, 1, 'tentou, falhou, sem erro solto')
  boom = false
  r.setTargets([{ id: 'a' }, { id: 'b' }])
  await f.flush()
  assert.deepEqual(f.sent.slice(1).map((s) => s.id), ['a', 'b'], 'note novo manda a leitura na hora')
  r.setTargets([{ id: 'a' }, { id: 'b' }])
  await f.flush()
  assert.equal(f.sent.length, 3, 'mesma lista não manda de novo')
  r.stop()
  assert.equal((f.listeners.battery.get('levelchange') ?? []).length, 0)
  assert.equal((f.listeners.document.get('visibilitychange') ?? []).length, 0)
  f.fire('battery', 'levelchange')
  await f.flush()
  assert.equal(f.sent.length, 3, 'depois do stop não manda mais')
})

test('reporter: com a tela escondida na partida só ouve; manda quando ela aparece', async () => {
  const f = fakeBattery({ visible: false })
  const r = battery.createBatteryReporter({ nav: f.nav, doc: f.doc, send: f.send })
  r.setTargets([{ id: 'a' }])
  r.start()
  await f.flush()
  assert.equal(f.sent.length, 0)
  f.doc.visibilityState = 'visible'
  f.fire('document', 'visibilitychange')
  await f.flush()
  assert.equal(f.sent.length, 1)
  r.stop()
})

test('sendBattery: POST /api/battery só com o Bearer, corpo { level, charging }, fora da saúde da conexão; 204 ok, 404 old, o resto fail', async () => {
  const calls = []
  let status = 204
  globalThis.window = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout }
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return { status, json: async () => { throw new Error('sem corpo') } }
  }
  const api = await import('../../src/phone/phone-api.ts')
  const note = { host: '127.0.0.1:47630', token: 'TOKEN-DE-TESTE' }
  api.resetLinkHealth(note.host)
  assert.equal(await api.sendBattery(note, { level: 62, charging: true }), 'ok')
  const first = calls[0]
  assert.equal(first.url, 'http://127.0.0.1:47630/api/battery')
  assert.equal(first.init.method, 'POST')
  assert.equal(first.init.headers.Authorization, 'Bearer TOKEN-DE-TESTE')
  assert.deepEqual(JSON.parse(first.init.body), { level: 62, charging: true })
  assert.equal(first.init.keepalive, false)
  assert.equal(first.init.credentials, 'omit')
  assert.equal(first.init.referrerPolicy, 'no-referrer')
  assert.ok(!first.url.includes('62'), 'o valor nunca vai na URL')
  await api.sendBattery(note, { level: 1, charging: false }, true)
  assert.equal(calls.at(-1).init.keepalive, true, 'ao sair da tela o envio leva keepalive')
  for (const [code, expected] of [[404, 'old'], [400, 'fail'], [401, 'fail'], [403, 'fail'], [413, 'fail'], [500, 'fail'], [503, 'fail']]) {
    status = code
    assert.equal(await api.sendBattery(note, { level: 62, charging: true }), expected, String(code))
  }
  assert.deepEqual(api.linkHealth(note.host), { rtts: [], failures: 0, firstFailAt: 0, lastFailAt: 0, kind: null }, 'nada disso mexeu na saúde da conexão')
  globalThis.fetch = async () => {
    throw new Error('sem rede')
  }
  assert.equal(await api.sendBattery(note, { level: 62, charging: true }), 'fail')
  assert.deepEqual(api.linkHealth(note.host).failures, 0, 'falha de rede ao mandar a bateria não vira "fora de alcance"')
  assert.equal(await api.sendBattery({ host: 'qualquer.com', token: 'T' }, { level: 62, charging: true }), 'fail')
  delete globalThis.window
  delete globalThis.fetch
})
