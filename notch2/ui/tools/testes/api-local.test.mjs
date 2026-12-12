// API local (Conexões › Comandos de fora): o ajuste api.enabled, a capacidade `api` e a linha de Ajustes › Sobre
// Rodar (em notch2/ui): node --test tools/testes/api-local.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { SETTING_IDS, navPages } = await import('../../src/lib/settings-pages.ts')
const { SETTINGS_INDEX, searchSettings } = await import('../../src/lib/settings-index.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

test('api.enabled: padrão desligado, só `true` liga e lixo vira desligado', () => {
  assert.deepEqual(DEFAULT_SETTINGS.api, { enabled: false })
  assert.deepEqual(normalizeSettings({}).api, { enabled: false })
  assert.deepEqual(normalizeSettings({ api: {} }).api, { enabled: false })
  assert.equal(normalizeSettings({ api: { enabled: true } }).api.enabled, true)
  for (const lixo of ['true', 1, 'sim', null, undefined, {}, []]) {
    assert.equal(normalizeSettings({ api: { enabled: lixo } }).api.enabled, false, String(lixo))
  }
  // o objeto inteiro com lixo também não derruba
  assert.deepEqual(normalizeSettings({ api: 'x' }).api, { enabled: false })
  assert.deepEqual(normalizeSettings({ api: null }).api, { enabled: false })
})

test('api.enabled: não mexe nas outras chaves nem no Celular', () => {
  const s = normalizeSettings({ api: { enabled: true }, phone: { enabled: true } })
  assert.equal(s.api.enabled, true)
  assert.equal(s.phone.enabled, true)
  assert.equal(normalizeSettings({ phone: { enabled: true } }).api.enabled, false)
})

test('capacidade api: host antigo (chave ausente) vale true; false esconde', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'api'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { api: false } }, 'api'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { api: true } }, 'api'), true)
})

test('about.api: está em Sobre, depende da capacidade api e aparece na busca', () => {
  assert.ok(SETTING_IDS.includes('about.api'))
  const entry = SETTINGS_INDEX.find((e) => e.id === 'about.api')
  assert.equal(entry.page, 'about')
  assert.deepEqual(entry.caps, ['api'])
  assert.equal(searchSettings('comandos de fora').entries[0]?.id, 'about.api')
  assert.equal(searchSettings('kde connect').entries[0]?.id, 'about.api')
  assert.equal(searchSettings('api local').entries[0]?.id, 'about.api')
  // sem a capacidade (Linux, pasta insegura) a linha não é resultado
  const noApi = (c) => c !== 'api'
  assert.ok(!searchSettings('comandos de fora', [], noApi).entries.some((e) => e.id === 'about.api'))
  assert.ok(!searchSettings('api local', [], noApi).entries.some((e) => e.id === 'about.api'))
  // Sobre continua na navegação (tem outras linhas além da API)
  assert.ok(navPages(['api']).some((p) => p.id === 'about'))
})
