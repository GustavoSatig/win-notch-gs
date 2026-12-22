'use strict'
// App de cada botão no Linux (launch.js): resolveButtonLaunch, knownOptions e o launcher com escolha. Nenhum programa abre de verdade:
// o PATH, a lista de .desktop e o spawn são falsos.
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { launchTable, resolveLaunch, resolveButtonLaunch, knownOptions, createLauncher, isButtonTarget } = require('../launch')

const BIN = '/usr/bin'
/** `exists` falso: só os programas da lista existem em /usr/bin */
const exists = (names) => (p) => names.some((n) => p === path.join(BIN, n))
const table = launchTable('i3')
const apps = (...ids) => ({ has: (id) => ids.includes(id) })
const deps = (appIds, names) => ({ appIds, table, pathVar: BIN, exists: exists(names) })

test('só settings, taskmgr e snip aceitam escolha', () => {
  for (const t of ['settings', 'taskmgr', 'snip']) assert.equal(isButtonTarget(t), true)
  for (const t of ['lock', 'wifi', 'terminal', 'constructor', '', null, 5]) assert.equal(isButtonTarget(t), false)
})

test('resolveButtonLaunch: app presente na lista', () => {
  const r = resolveButtonLaunch('snip', { kind: 'app', id: 'org.flameshot.Flameshot.desktop' }, deps(apps('org.flameshot.Flameshot.desktop'), []))
  assert.deepEqual(r, { kind: 'app', id: 'org.flameshot.Flameshot.desktop' })
})

test('resolveButtonLaunch: app que sumiu da lista -> padrão, com aviso (missing)', () => {
  const r = resolveButtonLaunch('snip', { kind: 'app', id: 'sumiu.desktop' }, deps(apps('outro.desktop'), ['gnome-screenshot']))
  assert.deepEqual(r, { kind: 'default', reason: 'missing' })
})

test('resolveButtonLaunch: known presente no PATH vira comando com o argumento da lista', () => {
  const r = resolveButtonLaunch('snip', { kind: 'known', id: 'flameshot' }, deps(apps(), ['flameshot']))
  assert.deepEqual(r, { kind: 'cmd', cmd: path.join(BIN, 'flameshot'), args: ['gui'] })
  const s = resolveButtonLaunch('snip', { kind: 'known', id: 'spectacle' }, deps(apps(), ['spectacle']))
  assert.deepEqual(s, { kind: 'cmd', cmd: path.join(BIN, 'spectacle'), args: ['-r'] })
  const t = resolveButtonLaunch('taskmgr', { kind: 'known', id: 'plasma-systemmonitor' }, deps(apps(), ['plasma-systemmonitor']))
  assert.deepEqual(t, { kind: 'cmd', cmd: path.join(BIN, 'plasma-systemmonitor'), args: [] })
})

test('resolveButtonLaunch: known fora da lista do alvo (rm, outro alvo, caminho) -> padrão', () => {
  const everything = () => true
  const d = { appIds: apps(), table, pathVar: BIN, exists: everything }
  for (const id of ['rm', '/bin/rm', 'rm -rf /', '../flameshot', 'gnome-control-center', 'i3lock', '']) {
    const r = resolveButtonLaunch('snip', { kind: 'known', id }, d)
    assert.equal(r.kind, 'default', `id ${JSON.stringify(id)}`)
  }
  // o que existe na lista de outro alvo não vale neste
  assert.equal(resolveButtonLaunch('taskmgr', { kind: 'known', id: 'flameshot' }, d).kind, 'default')
})

test('resolveButtonLaunch: known que não está no PATH -> padrão, com aviso (missing)', () => {
  const r = resolveButtonLaunch('snip', { kind: 'known', id: 'ksnip' }, deps(apps(), ['gnome-screenshot']))
  assert.deepEqual(r, { kind: 'default', reason: 'missing' })
})

test('resolveButtonLaunch: lixo, alvo que não aceita escolha e kind estranho -> padrão sem aviso', () => {
  const d = deps(apps('a.desktop'), ['flameshot'])
  for (const choice of [null, undefined, 'flameshot', 5, [], {}, { kind: 'cmd', id: 'flameshot' }, { kind: 'app' }, { kind: 'app', id: 7 }, { kind: 'known', id: '' }]) {
    assert.deepEqual(resolveButtonLaunch('snip', choice, d), { kind: 'default', reason: null }, JSON.stringify(choice))
  }
  assert.deepEqual(resolveButtonLaunch('lock', { kind: 'app', id: 'a.desktop' }, d), { kind: 'default', reason: null })
  assert.deepEqual(resolveButtonLaunch('constructor', { kind: 'app', id: 'a.desktop' }, d), { kind: 'default', reason: null })
})

test('knownOptions: só o que existe no PATH, com id e nome, por alvo', () => {
  assert.deepEqual(knownOptions(table, BIN, exists(['flameshot', 'ksnip', 'gnome-system-monitor'])), {
    taskmgr: [{ id: 'gnome-system-monitor', name: 'Monitor do sistema (GNOME)' }],
    snip: [{ id: 'flameshot', name: 'Flameshot' }, { id: 'ksnip', name: 'ksnip' }],
  })
  assert.deepEqual(knownOptions(table, BIN, exists([])), {})
  assert.deepEqual(knownOptions(table, BIN, () => true).snip.length, 5)
  assert.deepEqual(Object.keys(knownOptions(table, BIN, () => true)).sort(), ['settings', 'snip', 'taskmgr'])
})

test('o 1º candidato de cada alvo não mudou (o padrão automático é o de antes)', () => {
  for (const wm of ['i3', 'cinnamon', 'other']) {
    const t = launchTable(wm)
    assert.deepEqual([t.settings[0].cmd, t.taskmgr[0].cmd, t.snip[0].cmd], ['cinnamon-settings', 'gnome-system-monitor', 'gnome-screenshot'])
    assert.deepEqual(t.snip[0].args, ['-i'])
    // os novos entram só no fim
    assert.deepEqual(t.snip.slice(-2).map((c) => c.cmd), ['spectacle', 'ksnip'])
    assert.equal(t.taskmgr.at(-1).cmd, 'plasma-systemmonitor')
  }
  // sem escolha o padrão abre o mesmo programa de antes
  assert.deepEqual(resolveLaunch('snip', table, BIN, exists(['gnome-screenshot', 'flameshot'])), { cmd: path.join(BIN, 'gnome-screenshot'), args: ['-i'] })
  assert.deepEqual(resolveLaunch('snip', table, BIN, exists(['spectacle', 'ksnip'])), { cmd: path.join(BIN, 'spectacle'), args: ['-r'] })
})

/** Launcher com tudo falso: devolve o que abriu e o que a interface recebeu */
function setup({ choice, appIds = [], names = [], launchAppResult = true, spawnThrows = false } = {}) {
  const spawned = []
  const results = []
  const launchedApps = []
  const lines = []
  const launch = createLauncher({
    wm: 'i3', log: (m) => lines.push(m), pathVar: BIN, exists: exists(names),
    spawnImpl: (cmd, args) => { if (spawnThrows) throw new Error('falhou'); spawned.push([cmd, ...args]); return { on() {}, unref() {} } },
    getChoice: (t) => (choice && choice[t]) || null,
    appExists: (id) => appIds.includes(id),
    launchApp: (id) => { launchedApps.push(id); return launchAppResult },
    onResult: (m) => results.push(m),
  })
  return { launch, spawned, results, launchedApps, lines }
}

test('launcher: escolha de app presente abre o app e não o padrão', () => {
  const x = setup({ choice: { snip: { kind: 'app', id: 'sh.desktop', name: 'ShareX' } }, appIds: ['sh.desktop'], names: ['gnome-screenshot'] })
  assert.equal(x.launch('snip'), true)
  assert.deepEqual(x.launchedApps, ['sh.desktop'])
  assert.deepEqual(x.spawned, [])
  assert.deepEqual(x.results, [])
})

test('launcher: escolha known presente abre o comando da lista (flameshot gui), não o padrão', () => {
  const x = setup({ choice: { snip: { kind: 'known', id: 'flameshot', name: 'Flameshot' } }, names: ['gnome-screenshot', 'flameshot'] })
  assert.equal(x.launch('snip'), true)
  assert.deepEqual(x.spawned, [[path.join(BIN, 'flameshot'), 'gui']])
  assert.deepEqual(x.results, [])
})

test('launcher: app que sumiu avisa (launchResult missing) e abre o padrão', () => {
  const x = setup({ choice: { snip: { kind: 'app', id: 'sumiu.desktop', name: 'ShareX' } }, appIds: [], names: ['gnome-screenshot'] })
  assert.equal(x.launch('snip'), true)
  assert.deepEqual(x.launchedApps, [])
  assert.deepEqual(x.spawned, [[path.join(BIN, 'gnome-screenshot'), '-i']])
  assert.deepEqual(x.results, [{ type: 'launchResult', target: 'snip', ok: false, reason: 'missing', app: 'ShareX', fallback: true }])
})

test('launcher: app que existe mas não abriu avisa failed e abre o padrão', () => {
  const x = setup({ choice: { taskmgr: { kind: 'app', id: 'mon.desktop', name: 'Monitor' } }, appIds: ['mon.desktop'], launchAppResult: false, names: ['gnome-system-monitor'] })
  assert.equal(x.launch('taskmgr'), true)
  assert.deepEqual(x.spawned, [[path.join(BIN, 'gnome-system-monitor')]])
  assert.equal(x.results.length, 1)
  assert.equal(x.results[0].reason, 'failed')
  assert.equal(x.results[0].app, 'Monitor')
})

test('launcher: sem escolha, ou em alvo que não aceita, é igual a antes e não avisa nada', () => {
  const x = setup({ choice: { lock: { kind: 'app', id: 'a.desktop', name: 'A' } }, appIds: ['a.desktop'], names: ['gnome-screenshot', 'i3lock'] })
  assert.equal(x.launch('snip'), true)
  assert.equal(x.launch('lock'), true)
  assert.deepEqual(x.launchedApps, [])
  assert.deepEqual(x.spawned, [[path.join(BIN, 'gnome-screenshot'), '-i'], [path.join(BIN, 'i3lock'), '-c', '000000']])
  assert.deepEqual(x.results, [])
})

test('launcher: sem getChoice (uso antigo) funciona como antes', () => {
  const spawned = []
  const l = createLauncher({ wm: 'i3', log: () => {}, pathVar: BIN, exists: exists(['gnome-screenshot']), spawnImpl: (cmd, args) => { spawned.push([cmd, ...args]); return { on() {}, unref() {} } } })
  assert.equal(l('snip'), true)
  assert.deepEqual(spawned, [[path.join(BIN, 'gnome-screenshot'), '-i']])
  assert.equal(l('avell'), false)
})

test('launcher: escolha que não é objeto válido não derruba nem avisa', () => {
  const x = setup({ choice: { snip: 'flameshot' }, names: ['gnome-screenshot'] })
  assert.equal(x.launch('snip'), true)
  assert.deepEqual(x.results, [])
})
