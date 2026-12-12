// Celular › Nunca perder os notes do painel: o link "Levar o painel para outro endereço" (pacote cifrado no fragmento), a importação
// e o aviso antes de remover o último note ou o note de origem.
// Rodar (em notch2/ui): node --test tools/testes/celular-levar.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'

const carry = await import('../../src/phone/panel-carry.ts')
const store = await import('../../src/phone/panel-store.ts')

const TOKEN_A = 'A'.repeat(43)
const TOKEN_B = 'B'.repeat(43)
const TOKEN_C = 'C'.repeat(43)
const HOST_A = 'avell.tail1234.ts.net'
const HOST_B = 'sysdevnote023.tail1234.ts.net'
const HOST_C = 'casa.tail1234.ts.net:8443'
const AT = '2026-12-12T12:00:00.000Z'
const NOW = Date.parse('2026-12-12T15:00:00.000Z')

const tail = (id, host, label, token, extra = {}) => ({ id, kind: 'tailnet', host, label, pcName: label.toUpperCase(), token, deviceId: '0123456789abcdef', deviceName: 'Xiaomi 2201123G', addedAt: AT, ...extra })
const PANEL = [tail('aaaa0001', HOST_A, 'Avell', TOKEN_A), tail('aaaa0002', HOST_B, 'ThinkPad', TOKEN_B), { id: 'aaaa0003', kind: 'offline', label: 'Notebook da empresa', addedAt: AT }]

const deps = (now = NOW) => ({ now: () => now, subtle: webcrypto.subtle })
const parts = (url) => {
  const u = new URL(url)
  return { u, hash: u.hash, ...carry.parseCarryHash(u.hash) }
}

test('link: abre no endereço de destino, tudo no fragmento, pacote e chave em partes separadas', async () => {
  const res = await carry.buildCarryLink(PANEL, HOST_B, deps())
  assert.equal(res.ok, true)
  const { u, blob, key, hash } = parts(res.url)
  assert.equal(u.protocol, 'https:')
  assert.equal(u.host, HOST_B)
  assert.equal(u.pathname, '/')
  assert.equal(u.search, '')
  assert.match(hash, /^#painel=[A-Za-z0-9_-]+&k=[A-Za-z0-9_-]{43}$/)
  assert.ok(blob && key && blob !== key)
  // a chave vem depois do pacote (um link cortado no fim perde a chave, nunca mostra token)
  assert.ok(res.url.indexOf('#painel=') < res.url.indexOf('&k='))
  assert.equal(res.expiresAt, NOW + carry.CARRY_TTL_MS)
  assert.equal(carry.CARRY_TTL_MS, 10 * 60 * 1000)
})

test('link: nunca leva token (nem nome, nem id do aparelho) em claro, nem o pacote sozinho', async () => {
  const res = await carry.buildCarryLink(PANEL, HOST_B, deps())
  const { blob } = parts(res.url)
  const decoded = Buffer.from(blob, 'base64url').toString('latin1')
  for (const text of [res.url, blob, decoded]) {
    for (const secret of [TOKEN_A, TOKEN_B, '0123456789abcdef', 'Xiaomi', 'Avell', 'ThinkPad', 'AAAAAAAAAA', 'BBBBBBBBBB']) assert.ok(!text.includes(secret), `"${secret}" apareceu em claro`)
  }
  // só o endereço de destino aparece em claro (é o endereço onde o link abre)
  assert.equal(res.url.split('#')[0], `https://${HOST_B}/`)
  // o "sem Tailscale" não tem token nem endereço: não viaja
  assert.ok(!decoded.includes('Notebook da empresa'))
})

test('link: dois links do mesmo painel não repetem pacote nem chave', async () => {
  const a = parts((await carry.buildCarryLink(PANEL, HOST_B, { subtle: webcrypto.subtle, now: () => NOW })).url)
  const b = parts((await carry.buildCarryLink(PANEL, HOST_B, { subtle: webcrypto.subtle, now: () => NOW })).url)
  assert.notEqual(a.blob, b.blob)
  assert.notEqual(a.key, b.key)
})

test('link: 127.0.0.1 (teste local) abre em http; erros de destino, painel sem note com conexão e sem WebCrypto', async () => {
  const local = await carry.buildCarryLink(PANEL, '127.0.0.1:47631', deps())
  assert.equal(local.ok, true)
  assert.equal(new URL(local.url).protocol, 'http:')
  assert.deepEqual(await carry.buildCarryLink(PANEL, 'www.exemplo.com', deps()), { ok: false, error: 'destino' })
  assert.deepEqual(await carry.buildCarryLink([PANEL[2]], HOST_B, deps()), { ok: false, error: 'vazio' })
  assert.deepEqual(await carry.buildCarryLink([], HOST_B, deps()), { ok: false, error: 'vazio' })
  const none = await carry.buildCarryLink(PANEL, HOST_B, { subtle: { importKey: () => Promise.reject(new Error('sem cripto')) } })
  assert.deepEqual(none, { ok: false, error: 'crypto' })
})

test('pacote: cifra e decifra de volta com os notes (sem o id local e sem o note sem Tailscale)', async () => {
  const res = await carry.buildCarryLink(PANEL, HOST_B, deps())
  const { blob, key } = parts(res.url)
  const opened = await carry.openCarry(blob, key, HOST_B, deps(NOW + 30_000))
  assert.equal(opened.ok, true)
  assert.equal(opened.foreign, 0)
  assert.deepEqual(
    opened.notes.map((n) => [n.host, n.label, n.pcName, n.token, n.deviceId, n.deviceName, n.addedAt]),
    [
      [HOST_A, 'Avell', 'AVELL', TOKEN_A, '0123456789abcdef', 'Xiaomi 2201123G', AT],
      [HOST_B, 'ThinkPad', 'THINKPAD', TOKEN_B, '0123456789abcdef', 'Xiaomi 2201123G', AT],
    ],
  )
  assert.ok(opened.notes.every((n) => !('id' in n) && !('kind' in n)))
})

test('pacote: chave errada, pacote alterado ou cortado não abrem', async () => {
  const res = await carry.buildCarryLink(PANEL, HOST_B, deps())
  const { blob, key } = parts(res.url)
  const other = parts((await carry.buildCarryLink(PANEL, HOST_B, deps())).url)
  assert.deepEqual(await carry.openCarry(blob, other.key, HOST_B, deps()), { ok: false, error: 'chave' })
  // um bit trocado no meio do pacote: o AES-GCM recusa
  const bytes = Buffer.from(blob, 'base64url')
  bytes[bytes.length - 20] ^= 1
  assert.deepEqual(await carry.openCarry(bytes.toString('base64url'), key, HOST_B, deps()), { ok: false, error: 'chave' })
  // pacote cortado (link copiado pela metade)
  assert.equal((await carry.openCarry(blob.slice(0, 30), key, HOST_B, deps())).error, 'formato')
  assert.equal((await carry.openCarry(blob.slice(0, -7), key, HOST_B, deps())).ok, false)
  // chave curta e lixo
  assert.equal((await carry.openCarry(blob, key.slice(0, 20), HOST_B, deps())).error, 'formato')
  assert.equal((await carry.openCarry('lixo!', key, HOST_B, deps())).error, 'formato')
})

test('validade: 10 minutos pelo carimbo de tempo do pacote; relógio do futuro além de 1 minuto também vence', async () => {
  const res = await carry.buildCarryLink(PANEL, HOST_B, deps())
  const { blob, key } = parts(res.url)
  assert.equal((await carry.openCarry(blob, key, HOST_B, deps(NOW))).ok, true)
  assert.equal((await carry.openCarry(blob, key, HOST_B, deps(NOW + carry.CARRY_TTL_MS))).ok, true, 'no último instante ainda vale')
  assert.deepEqual(await carry.openCarry(blob, key, HOST_B, deps(NOW + carry.CARRY_TTL_MS + 1)), { ok: false, error: 'vencido' })
  assert.deepEqual(await carry.openCarry(blob, key, HOST_B, deps(NOW + 3 * 60 * 60 * 1000)), { ok: false, error: 'vencido' })
  assert.equal((await carry.openCarry(blob, key, HOST_B, deps(NOW - 30_000))).ok, true, 'relógio um pouco atrás: tolerado')
  assert.deepEqual(await carry.openCarry(blob, key, HOST_B, deps(NOW - carry.CARRY_SKEW_MS - 1)), { ok: false, error: 'vencido' })
})

test('pacote de outra tailnet fica de fora; note com token fora do formato e endereço repetido são descartados', async () => {
  const messy = [tail('aaaa0001', HOST_A, 'Avell', TOKEN_A), tail('aaaa0002', 'maquina.rival.ts.net', 'Rival', TOKEN_B), tail('aaaa0003', HOST_C, 'Casa', TOKEN_C)]
  const res = await carry.buildCarryLink(messy, HOST_B, deps())
  const { blob, key } = parts(res.url)
  const opened = await carry.openCarry(blob, key, HOST_B, deps())
  assert.deepEqual(opened.notes.map((n) => n.host), [HOST_A, HOST_C])
  assert.equal(opened.foreign, 1)
  // pacote montado à mão (com a chave certa) com lixo dentro: só o que passa na conferência do painel entra
  const subtle = webcrypto.subtle
  const keyBytes = webcrypto.getRandomValues(new Uint8Array(32))
  const iv = webcrypto.getRandomValues(new Uint8Array(12))
  const aes = await subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt'])
  const plain = new TextEncoder().encode(JSON.stringify({ v: 1, t: NOW, notes: [tail('x', HOST_A, 'Avell', TOKEN_A), { host: HOST_B, token: 'curto' }, { host: 'www.mal.com', token: TOKEN_B }, null, 'texto', tail('y', HOST_A, 'Avell de novo', TOKEN_C)] }))
  const sealed = Buffer.concat([Buffer.from(iv), Buffer.from(await subtle.encrypt({ name: 'AES-GCM', iv }, aes, plain))])
  const hand = await carry.openCarry(sealed.toString('base64url'), Buffer.from(keyBytes).toString('base64url'), HOST_B, deps())
  assert.deepEqual(hand.notes.map((n) => [n.host, n.token]), [[HOST_A, TOKEN_A]])
  // versão desconhecida
  const v2 = new TextEncoder().encode(JSON.stringify({ v: 2, t: NOW, notes: [] }))
  const sealed2 = Buffer.concat([Buffer.from(iv), Buffer.from(await subtle.encrypt({ name: 'AES-GCM', iv }, aes, v2))])
  assert.deepEqual(await carry.openCarry(sealed2.toString('base64url'), Buffer.from(keyBytes).toString('base64url'), HOST_B, deps()), { ok: false, error: 'formato' })
})

test('parseCarryHash: só #painel=<pacote>&k=<chave> no formato; o resto é nulo', async () => {
  const res = await carry.buildCarryLink(PANEL, HOST_B, deps())
  const { blob, key, hash } = parts(res.url)
  assert.deepEqual(carry.parseCarryHash(hash), { blob, key })
  for (const bad of ['', '#', '#painel=', `#painel=${blob}`, `#k=${key}&painel=${blob}`, `#painel=${blob}&k=${key}&x=1`, `#painel=${blob}&k=${key.slice(1)}`, `#painel=curto&k=${key}`, `#painel=${blob}&k=${key}!`, `#parear=${blob}`, `painel=${blob}&k=${key}`]) {
    assert.equal(carry.parseCarryHash(bad), null, bad)
  }
})

test('importar: ignora note repetido (não troca token), entra o que falta com id novo, respeita o limite de 8', async () => {
  const incoming = [
    { host: HOST_A, label: 'Avell', pcName: 'AVELL', token: TOKEN_A, deviceId: '0123456789abcdef', deviceName: 'Xiaomi', addedAt: AT },
    { host: HOST_B, label: 'ThinkPad', pcName: 'THINKPAD', token: TOKEN_B, deviceId: '', deviceName: '', addedAt: AT },
  ]
  // o painel do endereço novo já tem o ThinkPad (pareou de novo, com outro token)
  const here = [tail('bbbb0001', HOST_B, 'SYSDEVNOTE023', TOKEN_C, { deviceId: 'fedcba9876543210' })]
  assert.deepEqual(carry.carryMissing(here, incoming).map((n) => n.host), [HOST_A])
  const merged = carry.mergeCarried(here, incoming, { random: () => new Uint8Array([0xaa, 0xbb, 0xcc, 0x01]) })
  assert.deepEqual(merged.repeated, [HOST_B])
  assert.deepEqual(merged.full, [])
  assert.equal(merged.added.length, 1)
  assert.equal(merged.added[0].host, HOST_A)
  assert.equal(merged.added[0].token, TOKEN_A)
  assert.equal(merged.added[0].id, 'aabbcc01')
  assert.equal(merged.notes.length, 2)
  const kept = merged.notes.find((n) => n.host === HOST_B)
  assert.equal(kept.token, TOKEN_C, 'o token do note que já estava não muda')
  assert.equal(kept.label, 'SYSDEVNOTE023')
  assert.equal(kept.deviceId, 'fedcba9876543210')
  // limite de 8: o que não cabe fica de fora, sem trocar nada
  const full = Array.from({ length: 7 }, (_, i) => tail(`cccc000${i}`, `pc${i}.tail1234.ts.net`, `PC ${i}`, TOKEN_C))
  const limited = carry.mergeCarried(full, incoming)
  assert.equal(limited.notes.length, 8)
  assert.equal(limited.added.length, 1)
  assert.equal(limited.full.length, 1)
  // importar duas vezes seguidas não duplica
  const again = carry.mergeCarried(merged.notes, incoming)
  assert.deepEqual([again.added.length, again.repeated.length, again.notes.length], [0, 2, 2])
})

test('importar: o resultado passa pela leitura do painel (parsePanel) sem perder nada', () => {
  const incoming = [{ host: HOST_A, label: 'Avell', pcName: 'AVELL', token: TOKEN_A, deviceId: '0123456789abcdef', deviceName: 'Xiaomi', addedAt: AT }]
  const merged = carry.mergeCarried([], incoming)
  const reread = store.parsePanel(JSON.stringify({ v: 1, notes: merged.notes }))
  assert.deepEqual(reread, merged.notes)
})

test('conferir cada note: respondeu = ok; 401 e 403 = o acesso não vale mais; sem resposta ou erro = entra sem conferir', () => {
  assert.equal(carry.classifyCheck({ ok: true }), 'ok')
  assert.equal(carry.classifyCheck({ ok: false, error: 'revoked' }), 'rejected')
  assert.equal(carry.classifyCheck({ ok: false, error: 'owner' }), 'rejected')
  assert.equal(carry.classifyCheck({ ok: false, error: 'network' }), 'unverified')
  assert.equal(carry.classifyCheck({ ok: false, error: 'server' }), 'unverified')
})

test('endereço da página: lê o pacote e limpa o fragmento na hora (replaceState), uma vez só', async () => {
  const res = await carry.buildCarryLink(PANEL, HOST_B, deps())
  const { hash, blob, key } = parts(res.url)
  const calls = []
  const history = { replaceState: (...args) => calls.push(args) }
  const first = carry.takeInitialHash({ hash, pathname: '/', search: '' }, history)
  assert.deepEqual(first.carry, { blob, key })
  assert.equal(first.pairCode, null)
  assert.deepEqual(calls, [[null, '', '/']], 'o fragmento (pacote e chave) saiu do endereço')
  assert.ok(!JSON.stringify(calls).includes(key) && !JSON.stringify(calls).includes(blob))
  // o fragmento de um QR e o de um aviso também saem; sem fragmento nada é chamado
  calls.length = 0
  assert.equal(carry.takeInitialHash({ hash: '#parear=Xk3pQ9vLz2mN8rTdA5bYcw', pathname: '/', search: '?a=1' }, history).pairCode, 'Xk3pQ9vLz2mN8rTdA5bYcw')
  assert.deepEqual(calls, [[null, '', '/?a=1']])
  calls.length = 0
  assert.equal(carry.takeInitialHash({ hash: '#nota=aaaa0002&pedido=p1', pathname: '/', search: '' }, history).target.request, 'p1')
  assert.equal(calls.length, 1)
  calls.length = 0
  assert.deepEqual(carry.takeInitialHash({ hash: '', pathname: '/', search: '' }, history), { pairCode: null, target: null, carry: null })
  assert.equal(calls.length, 0)
  // um fragmento qualquer (lixo) também é apagado
  carry.takeInitialHash({ hash: '#painel=curto', pathname: '/', search: '' }, history)
  assert.equal(calls.length, 1)
})

test('destino digitado: host, link ou com barra; precisa ser da mesma tailnet e outro endereço', () => {
  const ok = (text) => carry.parseCarryTarget(text, HOST_A)
  assert.deepEqual(ok('sysdevnote023.tail1234.ts.net'), { ok: true, host: HOST_B })
  assert.deepEqual(ok('  https://SYSDEVNOTE023.tail1234.ts.net/  '), { ok: true, host: HOST_B })
  assert.deepEqual(ok('casa.tail1234.ts.net:8443'), { ok: true, host: HOST_C })
  assert.deepEqual(ok('https://casa.tail1234.ts.net:8443/#parear=xx'), { ok: true, host: HOST_C })
  assert.equal(ok('').error, 'formato')
  assert.equal(ok('www.exemplo.com').error, 'formato')
  assert.equal(ok('https://user:senha@casa.tail1234.ts.net/').error, 'formato')
  assert.equal(ok('outra.rival.ts.net').error, 'rede')
  assert.equal(ok(HOST_A).error, 'igual')
  assert.deepEqual(carry.carryTargets(PANEL, HOST_A), [{ host: HOST_B, label: 'ThinkPad' }], 'os outros notes do painel (sem o de agora e sem o "sem Tailscale")')
})

test('remover do painel: avisa no último note com token e no note de origem; nos outros, não', () => {
  const [avell, thinkpad, offline] = PANEL
  // dois notes: o de origem avisa, o outro não
  assert.equal(store.removalRisk(PANEL, avell, HOST_A), 'origin')
  assert.equal(store.removalRisk(PANEL, thinkpad, HOST_A), null)
  // o note sem Tailscale nunca avisa
  assert.equal(store.removalRisk(PANEL, offline, HOST_A), null)
  // só um note com token sobrando: é o último, seja de origem ou não (o "sem Tailscale" não conta)
  assert.equal(store.removalRisk([thinkpad, offline], thinkpad, HOST_A), 'last')
  assert.equal(store.removalRisk([avell, offline], avell, HOST_A), 'last')
  assert.equal(store.removalRisk([avell], avell, HOST_A), 'last')
  // textos
  assert.match(carry.REMOVAL_RISK_TITLE.last, /último note/)
  assert.match(carry.REMOVAL_RISK_TITLE.origin, /de onde o app foi aberto/)
  assert.match(carry.REMOVAL_RISK_TEXT, /Desinstalar o app ou limpar os dados/)
  assert.match(carry.REMOVAL_RISK_TEXT, /leve o painel para outro endereço/)
  assert.match(carry.CARRY_HINT, /Tem outro painel\? No app antigo: Painel › Levar o painel para outro endereço/)
})
