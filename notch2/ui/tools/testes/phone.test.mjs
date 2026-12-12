// Celular (parte 1): lógica pura dos Ajustes (lib/phone.ts), da PWA (phone/phone-logic.ts), QR e o ajuste phone.enabled
// Rodar (em notch2/ui): node --test tools/testes/phone.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const phone = await import('../../src/lib/phone.ts')
const logic = await import('../../src/phone/phone-logic.ts')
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
