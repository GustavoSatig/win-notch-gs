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
