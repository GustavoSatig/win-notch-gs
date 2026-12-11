// Selo de notificações pendentes por app (F5 do dock): a mensagem dockBadges, o ajuste dock.notifications e a capacidade dockBadges
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { parseBadgeCounts } = await import('../../src/lib/dock-badge.ts')
const { DEFAULT_SETTINGS, normalizeSettings } = await import('../../src/lib/settings.ts')
const { DEFAULT_CAPABILITIES, can } = await import('../../src/lib/capabilities.ts')
const { SETTINGS_INDEX } = await import('../../src/lib/settings-index.ts')

const entries = (m) => (m ? [...m.entries()] : m)

test('parseBadgeCounts: chave do app → número, só inteiros acima de zero', () => {
  assert.deepEqual(entries(parseBadgeCounts({ 'aumid:a!App': 3, 'exe:c:\\x\\spotify.exe': 1 })), [['aumid:a!App', 3], ['exe:c:\\x\\spotify.exe', 1]])
  assert.deepEqual(entries(parseBadgeCounts({})), [], 'objeto vazio = acabaram')
})

test('parseBadgeCounts: valores inválidos de uma chave ficam de fora, o resto entra', () => {
  const raw = { zero: 0, neg: -1, frac: 1.5, texto: '3', nulo: null, nan: Number.NaN, inf: Number.POSITIVE_INFINITY, obj: {}, lista: [2], ok: 2 }
  assert.deepEqual(entries(parseBadgeCounts(raw)), [['ok', 2]])
})

test('parseBadgeCounts: mensagem mal formada (counts que não é objeto) devolve null e a interface ignora', () => {
  for (const bad of [undefined, null, 3, 'x', true, [], [1, 2]]) assert.equal(parseBadgeCounts(bad), null, JSON.stringify(bad))
})

test('ajuste dock.notifications: ligado por padrão, config antiga sem a chave e lixo viram ligado', () => {
  assert.equal(DEFAULT_SETTINGS.dock.notifications, true)
  assert.equal(normalizeSettings({}).dock.notifications, true)
  assert.equal(normalizeSettings({ dock: { openApps: false } }).dock.notifications, true, 'config antiga, sem a chave')
  for (const junk of ['sim', 1, 0, null, {}, []]) assert.equal(normalizeSettings({ dock: { notifications: junk } }).dock.notifications, true, JSON.stringify(junk))
})

test('ajuste dock.notifications: false e true valem e não mexem nos outros', () => {
  assert.equal(normalizeSettings({ dock: { notifications: false } }).dock.notifications, false)
  assert.equal(normalizeSettings({ dock: { notifications: true } }).dock.notifications, true)
  const dock = normalizeSettings({ dock: { notifications: false, thumbnails: false, openApps: false, reserveNeko: true } }).dock
  assert.deepEqual([dock.notifications, dock.thumbnails, dock.openApps, dock.reserveNeko, dock.status, dock.date], [false, false, false, true, true, true])
})

test('capacidade dockBadges: ausente vale sim (host antigo), false esconde a opção', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'dockBadges'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { dockBadges: false } }, 'dockBadges'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { dockBadges: true } }, 'dockBadges'), true)
})

test('busca dos Ajustes: "Notificações do Windows" está no índice da página Dock', () => {
  const entry = SETTINGS_INDEX.find((e) => e.id === 'dock.notifications')
  assert.ok(entry, 'entrada dock.notifications')
  assert.equal(entry.page, 'dock')
  assert.equal(entry.label, 'Notificações do Windows')
})
