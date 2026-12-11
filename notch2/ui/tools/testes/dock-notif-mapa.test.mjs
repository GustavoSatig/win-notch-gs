// Notificações por app do dock (mapa manual): a mensagem dockNotifList, o chip, o nome mostrado e o contador de assinantes do vigia
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { parseNotifList, notifChipLabel, notifChipUrgent, notifAppLabel, notifTargetName, createNotifWatch, NOTIF_APPS_MAX, NOTIF_TARGETS_MAX } = await import('../../src/lib/dock-notif-map.ts')
const { SETTINGS_INDEX } = await import('../../src/lib/settings-index.ts')

const app = (over = {}) => ({ id: 'A.App', name: 'A', count: 2, state: 'unmatched', target: null, ...over })
const msg = (over = {}) => ({ type: 'dockNotifList', available: true, full: false, apps: [app()], targets: [{ key: 'exe:c:\\x\\a.exe', name: 'A', icon: 'app:a' }], ...over })

test('parseNotifList: mensagem válida', () => {
  const list = parseNotifList(
    msg({
      apps: [app({ pinnable: true }), app({ id: 'B', state: 'auto', target: 'k' }), app({ id: 'C', state: 'mapped', target: 'k2', count: 0 }), app({ id: 'D', state: 'forgotten', count: 0 })],
      full: true,
    }),
  )
  assert.equal(list.available, true)
  assert.equal(list.full, true)
  assert.deepEqual(list.apps.map((a) => [a.id, a.state, a.target, a.count]), [['A.App', 'unmatched', null, 2], ['B', 'auto', 'k', 2], ['C', 'mapped', 'k2', 0], ['D', 'forgotten', null, 0]])
  assert.equal(list.apps[0].pinnable, true)
  assert.equal(list.apps[1].pinnable, undefined)
  assert.deepEqual(list.targets, [{ key: 'exe:c:\\x\\a.exe', name: 'A', icon: 'app:a' }])
})

test('parseNotifList: mensagem mal formada dá null', () => {
  for (const bad of [null, undefined, 'x', 5, [], {}, { apps: [] }, { targets: [] }, { apps: 'a', targets: [] }, { apps: [], targets: {} }]) assert.equal(parseNotifList(bad), null)
})

test('parseNotifList: listas vazias valem, available e full que não são true viram false', () => {
  const list = parseNotifList({ apps: [], targets: [], available: 'sim', full: 1 })
  assert.deepEqual(list, { available: false, full: false, apps: [], targets: [] })
})

test('parseNotifList: item inválido sai e o resto entra', () => {
  const apps = [
    app({ id: '' }), // id vazio
    app({ id: 'x'.repeat(301) }), // id longo demais
    app({ id: 'estado', state: 'novo' }), // estado desconhecido
    app({ id: 'neg', count: -1 }),
    app({ id: 'frac', count: 1.5 }),
    app({ id: 'texto', count: '2' }),
    app({ id: 'alvo', target: 7 }), // alvo que não é texto
    null,
    'lixo',
    [],
    app({ id: 'ok' }),
  ]
  assert.deepEqual(parseNotifList(msg({ apps })).apps.map((a) => a.id), ['ok'])
})

test('parseNotifList: nome que não é texto vira "", alvo ausente vira null, pinnable só com true', () => {
  const raw = { id: 'a', count: 1, state: 'unmatched', name: 4, pinnable: 'sim' }
  const [a] = parseNotifList(msg({ apps: [raw] })).apps
  assert.deepEqual(a, { id: 'a', name: '', count: 1, state: 'unmatched', target: null })
})

test('parseNotifList: alvos inválidos saem; ícone que não é texto vira null', () => {
  const targets = [{ key: '', name: 'x', icon: null }, { key: 'k1', name: 'Um', icon: 5 }, { name: 'sem chave' }, 'x', null, { key: 'k2', name: 7, icon: 'app:2' }, { key: 'y'.repeat(301), name: 'longa' }]
  assert.deepEqual(parseNotifList(msg({ targets })).targets, [{ key: 'k1', name: 'Um', icon: null }, { key: 'k2', name: '', icon: 'app:2' }])
})

test('parseNotifList: corta em 100 apps e 60 alvos', () => {
  const apps = Array.from({ length: 130 }, (_, i) => app({ id: 'id' + i }))
  const targets = Array.from({ length: 90 }, (_, i) => ({ key: 'k' + i, name: 'n' + i, icon: null }))
  const list = parseNotifList(msg({ apps, targets }))
  assert.equal(NOTIF_APPS_MAX, 100)
  assert.equal(NOTIF_TARGETS_MAX, 60)
  assert.equal(list.apps.length, 100)
  assert.equal(list.apps[99].id, 'id99')
  assert.equal(list.targets.length, 60)
})

test('notifChipLabel: "N sem ícone", "Apps" ou nada', () => {
  const list = (apps) => parseNotifList(msg({ apps }))
  assert.equal(notifChipLabel(null), null)
  assert.equal(notifChipLabel(list([])), null)
  assert.equal(notifChipLabel(list([app(), app({ id: 'B', count: 1 })])), '2 sem ícone')
  assert.equal(notifChipLabel(list([app({ state: 'auto', target: 'k' })])), 'Apps')
  assert.equal(notifChipLabel(list([app({ state: 'forgotten', count: 0 })])), 'Apps')
  assert.equal(notifChipLabel(list([app({ state: 'unmatched', count: 0 })])), 'Apps', 'sem pendência não chama atenção')
  assert.equal(notifChipUrgent(list([app()])), true)
  assert.equal(notifChipUrgent(list([app({ state: 'auto', target: 'k' })])), false)
  assert.equal(notifChipUrgent(null), false)
})

test('notifAppLabel e notifTargetName', () => {
  const list = parseNotifList(msg({ targets: [{ key: 'k', name: 'Spotify', icon: null }, { key: 'k2', name: '', icon: null }] }))
  assert.equal(notifAppLabel(app()), 'A')
  assert.equal(notifAppLabel(app({ name: '' })), 'A.App', 'sem nome mostra o id')
  assert.equal(notifTargetName(list, 'k'), 'Spotify')
  assert.equal(notifTargetName(list, 'fora'), null, 'fora do dock agora')
  assert.equal(notifTargetName(list, null), null)
  assert.equal(notifTargetName(list, 'k2'), null, 'alvo sem nome não tem texto para mostrar')
})

test('createNotifWatch: 2 assinantes mandam 1 on e 1 off, só no último', () => {
  const calls = []
  const subscribe = createNotifWatch((on) => calls.push(on))
  const a = subscribe() // o chip
  assert.deepEqual(calls, [true])
  const b = subscribe() // a folha
  assert.deepEqual(calls, [true], 'o segundo não manda de novo')
  a()
  assert.deepEqual(calls, [true], 'ainda tem a folha')
  a() // desassinar de novo não conta duas vezes
  assert.deepEqual(calls, [true])
  b()
  assert.deepEqual(calls, [true, false])
  const c = subscribe()
  assert.deepEqual(calls, [true, false, true], 'volta a ligar')
  c()
  assert.deepEqual(calls, [true, false, true, false])
})

test('a busca dos Ajustes acha a linha pelas palavras novas', () => {
  const entry = SETTINGS_INDEX.find((e) => e.id === 'dock.notifApps')
  assert.deepEqual(entry.caps, ['dock', 'dockBadges'])
  for (const word of ['associar', 'sem icone', 'casou', 'mapa', 'esquecer', 'trocar', 'desfazer', 'fixar', 'whatsapp', 'discord', 'spotify', 'opera']) assert.ok(entry.keywords.includes(word), word)
  const old = SETTINGS_INDEX.find((e) => e.id === 'dock.notifications').keywords
  for (const word of ['associar', 'esquecer', 'whatsapp', 'mapa']) assert.ok(!old.includes(word), 'saiu de dock.notifications: ' + word)
})
