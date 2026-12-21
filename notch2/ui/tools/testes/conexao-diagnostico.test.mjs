// Celular › Ver como está a conexão: leitura de GET /api/link, selo ("Direta · 38 ms", "Pelo relé (São Paulo) · 640 ms") e lista de conferência da folha
// (src/phone/connection-logic.ts). Nenhum texto leva IP, nome de aparelho ou login.
// Rodar (em notch2/ui): node --test tools/testes/conexao-diagnostico.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const c = await import('../../src/phone/connection-logic.ts')

const checks = (over = {}) => ({ notch: true, api: true, mirror: false, ...over })
const info = (path, region = null, over = {}) => ({ path, region, checks: checks(over) })
const ctx = (over = {}) => ({ online: true, fetch: 'ok', info: info('direct'), rtt: 38, miui: false, ...over })
const byId = (items, id) => items.find((i) => i.id === id)

test('parseLink: formato da ponte; campo fora do formato derruba tudo, região só no relé', () => {
  assert.deepEqual(c.parseLink({ path: 'relay', region: 'sao', checks: { notch: true, api: false, mirror: false } }), info('relay', 'sao', { api: false }))
  assert.deepEqual(c.parseLink({ path: 'direct', region: 'sao', checks: checks() }), info('direct', null), 'região só vale pelo relé')
  assert.equal(c.parseLink({ path: 'relay', region: 'SAO!!', checks: checks() }).region, null, 'código de relé fora do formato some')
  assert.equal(c.parseLink({ path: 'unknown', region: null, checks: checks() }).path, 'unknown')
  assert.equal(c.parseLink(null), null)
  assert.equal(c.parseLink('x'), null)
  assert.equal(c.parseLink({ path: 'wifi', checks: checks() }), null)
  assert.equal(c.parseLink({ path: 'direct' }), null)
  assert.equal(c.parseLink({ path: 'direct', checks: { notch: 1, api: true, mirror: true } }), null)
  assert.equal(c.parseLink({ path: 'direct', checks: { notch: true, api: true } }), null)
})

test('regionName: sao = São Paulo; outro código em maiúsculas; vazio = null', () => {
  assert.equal(c.regionName('sao'), 'São Paulo')
  assert.equal(c.regionName('nyc'), 'NYC')
  assert.equal(c.regionName('tok'), 'TOK')
  assert.equal(c.regionName(null), null)
})

test('linkBadge: direta verde, relé âmbar, sem dado "—"', () => {
  assert.deepEqual(c.linkBadge(info('direct'), 38), { text: 'Direta · 38 ms', tone: 'ok' })
  assert.deepEqual(c.linkBadge(info('direct'), 37.6), { text: 'Direta · 38 ms', tone: 'ok' }, 'arredonda')
  assert.deepEqual(c.linkBadge(info('direct'), null), { text: 'Direta', tone: 'ok' }, 'sem medida ainda')
  assert.deepEqual(c.linkBadge(info('relay', 'sao'), 640), { text: 'Pelo relé (São Paulo) · 640 ms', tone: 'warn' })
  assert.deepEqual(c.linkBadge(info('relay', 'nyc'), 120), { text: 'Pelo relé (NYC) · 120 ms', tone: 'warn' })
  assert.deepEqual(c.linkBadge(info('relay', null), null), { text: 'Pelo relé', tone: 'warn' })
  assert.deepEqual(c.linkBadge(info('unknown'), 50), { text: '—', tone: 'none' })
  assert.deepEqual(c.linkBadge(null, 50), { text: '—', tone: 'none' })
})

test('buildChecks: tudo certo = seis itens ok, sem dica', () => {
  const items = c.buildChecks(ctx())
  assert.deepEqual(items.map((i) => i.id), ['phone', 'tailscale', 'path', 'notch', 'api', 'screen'])
  assert.deepEqual(items.map((i) => i.status), ['ok', 'ok', 'ok', 'ok', 'ok', 'ok'])
  assert.equal(byId(items, 'path').detail, 'Direta · 38 ms')
  assert.ok(items.every((i) => i.hint === ''))
})

test('buildChecks: relé é atenção (não erro) com a dica do 4G; direta mas lenta também', () => {
  const rele = byId(c.buildChecks(ctx({ info: info('relay', 'sao'), rtt: 640 })), 'path')
  assert.equal(rele.status, 'warn')
  assert.equal(rele.detail, 'Pelo relé (São Paulo) · 640 ms')
  assert.equal(rele.hint, 'Normal no 4G. No mesmo Wi-Fi costuma ficar direta.')
  assert.equal(byId(c.buildChecks(ctx({ rtt: 2400 })), 'path').status, 'warn')
  assert.equal(byId(c.buildChecks(ctx({ info: info('unknown') })), 'path').status, 'unknown')
})

test('buildChecks: API desligada fica vermelha com o caminho no PC, e a tela fica indisponível', () => {
  const items = c.buildChecks(ctx({ info: info('direct', null, { api: false }) }))
  assert.equal(byId(items, 'api').status, 'bad')
  assert.equal(byId(items, 'api').detail, 'Desligada')
  assert.match(byId(items, 'api').hint, /Ajustes › Sobre › API local/)
  assert.equal(byId(items, 'screen').status, 'bad')
  assert.equal(byId(items, 'notch').status, 'ok')
})

test('buildChecks: notch fechado = vermelho com a dica de abrir', () => {
  const items = c.buildChecks(ctx({ info: info('direct', null, { notch: false }) }))
  assert.equal(byId(items, 'notch').status, 'bad')
  assert.match(byId(items, 'notch').hint, /Abra o notch no PC/)
  assert.equal(byId(items, 'screen').status, 'bad')
})

test('buildChecks: sem internet no celular, o resto fica sem dado e o Tailscale não leva a culpa', () => {
  const items = c.buildChecks(ctx({ online: false, fetch: 'network', info: null, rtt: null }))
  assert.equal(byId(items, 'phone').status, 'bad')
  assert.equal(byId(items, 'phone').hint, 'Ligue o Wi-Fi ou os dados móveis do celular.')
  assert.equal(byId(items, 'tailscale').status, 'unknown')
  assert.equal(byId(items, 'tailscale').hint, '')
})

test('buildChecks: com internet e nenhum PC respondendo, o Tailscale do celular é o suspeito (e MIUI ganha a dica extra)', () => {
  const comum = byId(c.buildChecks(ctx({ fetch: 'network', info: null, rtt: null })), 'tailscale')
  assert.equal(comum.status, 'bad')
  assert.equal(comum.hint, 'Abra o app do Tailscale neste celular e confira se está conectado.')
  const miui = byId(c.buildChecks(ctx({ fetch: 'network', info: null, rtt: null, miui: true })), 'tailscale')
  assert.match(miui.hint, /VPN sempre ativa e bateria sem restrição/)
  for (const id of ['notch', 'api', 'screen']) assert.equal(byId(c.buildChecks(ctx({ fetch: 'network', info: null })), id).status, 'unknown')
})

test('buildChecks: ponte reiniciando = o PC respondeu (Tailscale ok), o resto espera; notch de versão antiga (erro) também respondeu', () => {
  const starting = c.buildChecks(ctx({ fetch: 'starting', info: null }))
  assert.equal(byId(starting, 'tailscale').status, 'ok')
  assert.equal(byId(starting, 'path').status, 'unknown')
  assert.match(byId(starting, 'path').hint, /reiniciando/)
  const velho = c.buildChecks(ctx({ fetch: 'error', info: null }))
  assert.equal(byId(velho, 'tailscale').status, 'ok')
  assert.equal(byId(velho, 'notch').status, 'unknown')
  assert.equal(byId(c.buildChecks(ctx({ fetch: 'loading', info: null })), 'tailscale').detail, 'Conferindo…')
})

test('buildChecks: dica de MIUI aparece com a conexão lenta mesmo chegando ao PC', () => {
  assert.equal(byId(c.buildChecks(ctx({ miui: true, rtt: 2000 })), 'tailscale').hint, c.HINT_MIUI)
  assert.equal(byId(c.buildChecks(ctx({ miui: true, rtt: 40 })), 'tailscale').hint, '')
})

test('isMiui: Xiaomi, POCO, Redmi, MIUI e HyperOS; Pixel e iPhone não', () => {
  assert.equal(c.isMiui('Mozilla/5.0 (Linux; Android 14; POCO X8 Pro) Chrome/130'), true)
  assert.equal(c.isMiui('Mozilla/5.0 (Linux; Android 13; Redmi Note 12) Chrome/120'), true)
  assert.equal(c.isMiui('Mozilla/5.0 (Linux; Android 14; 2312DRA50G Build/UKQ1; HyperOS) Chrome'), true)
  assert.equal(c.isMiui('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130'), false)
  assert.equal(c.isMiui('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), false)
})

test('nenhum texto da lista leva IP, nome de aparelho ou login', () => {
  const todos = []
  for (const over of [ctx(), ctx({ info: info('relay', 'sao'), rtt: 640 }), ctx({ fetch: 'network', info: null, miui: true }), ctx({ online: false, fetch: 'network', info: null }), ctx({ fetch: 'starting', info: null })])
    for (const i of c.buildChecks(over)) todos.push(i.label, i.detail, i.hint)
  const junto = todos.join('\n')
  assert.ok(!/\d+\.\d+\.\d+\.\d+|@|\.ts\.net|fd7a/i.test(junto))
})
