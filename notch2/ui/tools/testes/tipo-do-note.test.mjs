// Tipo do note › Interface e celular: pacotes Jogos e Trabalho (normalização, motivo do módulo travado, busca dos Ajustes e o que vai ao celular).
// Rodar (em notch2/ui): node --test tools/testes/tipo-do-note.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { DEFAULT_SETTINGS, normalizeSettings } = await import('../../src/lib/settings.ts')
const { MODULES, activeModules, missingReason } = await import('../../src/lib/modules.ts')
const { DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')
const { SETTING_IDS } = await import('../../src/lib/settings-pages.ts')
const { SETTINGS_INDEX, searchSettings } = await import('../../src/lib/settings-index.ts')
const { PHONE_SETTINGS_KEYS, settingsPatch } = await import('../../src/lib/remote-settings.ts')
const control = await import('../../src/phone/control-logic.ts')
const { sanitize, SETTINGS_KEEP } = createRequire(import.meta.url)('../../../phone/mirror.js')

const ALL = { games: true, work: true }
const moduleInfo = (id) => MODULES.find((m) => m.id === id)

test('pacotes: sem a chave (ou com lixo) os dois ficam ligados; só false desliga', () => {
  assert.deepEqual(DEFAULT_SETTINGS.packs, ALL)
  for (const packs of [undefined, null, {}, [], 'x', 1, { games: 'não', work: 0 }, { games: null, work: undefined }]) assert.deepEqual(normalizeSettings({ packs }).packs, ALL, JSON.stringify(packs))
  assert.deepEqual(normalizeSettings({ packs: { games: false } }).packs, { games: false, work: true })
  assert.deepEqual(normalizeSettings({ packs: { work: false } }).packs, { games: true, work: false })
  assert.deepEqual(normalizeSettings({ packs: { games: false, work: false } }).packs, { games: false, work: false })
})

test('módulo travado: com o pacote desligado diz o pacote; senão o que falta na máquina', () => {
  const off = { games: true, work: false }
  for (const id of ['docker', 'work']) {
    assert.equal(missingReason(moduleInfo(id), off), 'o pacote Trabalho está desligado (Ajustes › Geral)', id)
    assert.equal(missingReason(moduleInfo(id), ALL), moduleInfo(id).missing, id)
  }
  assert.equal(missingReason(moduleInfo('printer'), off), moduleInfo('printer').missing, 'módulo sem pacote não muda')
  assert.equal(missingReason(moduleInfo('media'), off), undefined)
  assert.deepEqual(MODULES.filter((m) => m.pack).map((m) => m.id), ['docker', 'work'])
})

test('pacote desligado (capacidades falsas) tira o módulo do ar sem mexer no valor salvo', () => {
  const settings = normalizeSettings({ modules: { docker: false, work: true }, packs: { work: false } })
  const saved = { ...settings.modules }
  const active = activeModules(settings.modules, { ...DEFAULT_CAPABILITIES, caps: { docker: false, work: false } })
  assert.deepEqual([active.docker, active.work], [false, false])
  assert.deepEqual(settings.modules, saved)
  assert.deepEqual([settings.modules.docker, settings.modules.work], [false, true])
})

test('busca dos Ajustes: Uso do note depois de Painel, achado por "vpn" e por "modo jogo"; reuniões cai nele quando some', () => {
  assert.equal(SETTING_IDS.indexOf('general.packs'), SETTING_IDS.indexOf('general.openPanel') + 1)
  const entry = SETTINGS_INDEX.find((e) => e.id === 'general.packs')
  assert.deepEqual([entry.page, entry.label], ['general', 'Uso do note'])
  for (const query of ['vpn', 'modo jogo', 'tipo do note', 'docker desligar']) assert.ok(searchSettings(query).entries.some((e) => e.id === 'general.packs'), query)
  assert.equal(SETTINGS_INDEX.find((e) => e.id === 'general.meetings').fallback, 'general.packs')
})

test('celular: lê os pacotes mas não muda (fora do patch, dentro do que o espelho leva)', () => {
  assert.ok(SETTINGS_KEEP.includes('packs'))
  assert.ok(!PHONE_SETTINGS_KEYS.includes('packs'))
  assert.deepEqual(sanitize({ type: 'notchConfig', packs: { games: false, work: false } }).packs, { games: false, work: false })
  const before = normalizeSettings({})
  assert.equal(settingsPatch(before, { ...before, packs: { games: false, work: false } }), null)
})

test('celular: canGame só é falso quando a ponte diz false', () => {
  const answer = (canGame) => control.parsePc({ pc: { ...(canGame === undefined ? {} : { canGame }) }, problem: null, claude: {} }).pc.canGame
  assert.equal(answer(false), false)
  for (const value of [true, undefined, null, 'não', 0]) assert.equal(answer(value), true, String(value))
})
