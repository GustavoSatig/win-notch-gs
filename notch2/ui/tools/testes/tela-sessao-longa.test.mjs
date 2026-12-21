// Celular › Sessão da tela mais longa (parte 6): o ajuste "Cada sessão dura" (5, 15 ou 30 min), a conta da duração pelo que falta, quando o [Continuar] aparece
// e o POST /api/screen/renew (screenRenew). Sem rede de verdade. Rodar (em notch2/ui): node --test tools/testes/tela-sessao-longa.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const lg = await import('../../src/phone/screen-logic.ts')
const api = await import('../../src/phone/screen-api.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')

globalThis.window ??= globalThis // screen-api usa window.setTimeout

test('sessionMinutes: o mais perto de 5, 15 e 30 pelo que falta logo depois de abrir ou renovar', () => {
  const T = 1_000_000
  const at = (min) => lg.sessionMinutes(T + min * 60000, T)
  assert.deepEqual([4.9, 5, 5.2, 8].map(at), [5, 5, 5, 5])
  assert.deepEqual([11, 14.8, 15, 20].map(at), [15, 15, 15, 15])
  assert.deepEqual([23, 29.9, 30, 31].map(at), [30, 30, 30, 30])
})

test('canOfferRenew: só nos últimos 30 s e antes de acabar', () => {
  assert.deepEqual([31, 30, 29, 1, 0, -1].map(lg.canOfferRenew), [false, true, true, true, false, false])
})

test('ajuste phone.screenMinutes: padrão 5; só 15 e 30 passam; o resto volta para 5', () => {
  assert.equal(DEFAULT_SETTINGS.phone.screenMinutes, 5)
  const get = (v) => normalizeSettings({ phone: { screenMinutes: v } }).phone.screenMinutes
  assert.deepEqual([undefined, 5, 15, 30].map(get), [5, 5, 15, 30])
  assert.deepEqual([7, 0, '15', null, true, 60, 15.5].map(get), [5, 5, 5, 5, 5, 5, 5])
})

test('screenRenew: POST /api/screen/renew com o token; 200 vira a sessão; erro vira o motivo', async () => {
  const real = globalThis.fetch
  const calls = []
  let reply = { status: 200, json: { until: 1_900_000, screens: 2, screen: 1, control: true } }
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init.method, auth: init.headers.Authorization })
    return new Response(JSON.stringify(reply.json), { status: reply.status })
  }
  try {
    const note = { host: 'pc.tail1234.ts.net', token: 'tok' }
    const ok = await api.screenRenew(note)
    assert.equal(ok.ok, true)
    assert.deepEqual(ok.session, { until: 1_900_000, screens: 2, screen: 1, control: true })
    assert.equal(calls[0].method, 'POST')
    assert.match(calls[0].url, /\/api\/screen\/renew$/)
    assert.equal(calls[0].auth, 'Bearer tok')
    reply = { status: 429, json: { error: 'limite' } }
    assert.deepEqual(await api.screenRenew(note), { ok: false, error: 'limit' })
    reply = { status: 409, json: { error: 'jogo' } }
    assert.deepEqual(await api.screenRenew(note), { ok: false, error: 'game' })
    reply = { status: 409, json: { error: 'parada' } }
    assert.deepEqual(await api.screenRenew(note), { ok: false, error: 'stopped' })
  } finally {
    globalThis.fetch = real
  }
})
