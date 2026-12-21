// Modo Jogo › "Abrir ao ligar" (parte 2 de 2, a tela): normalização da config que o host manda, sugestões de um clique, apps que a escolha oferece,
// limite de 6 e o CS2. Rodar (em notch2/ui): node --test tools/testes/modo-jogo-apps.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

globalThis.window = globalThis.window ?? {}
const lib = await import('../../src/lib/game-apps.ts')

const STEAM = { id: '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\Steam\\steam.exe', name: 'Steam', icon: 'app:steam' }
const FACEIT = { id: 'com.faceit.desktop', name: 'FACEIT', icon: 'app:faceit' }
const FACEIT_AC = { id: '{6D809377-6AF0-444B-8957-A3773F02200E}\\FACEIT AC\\faceitclient.exe', name: 'FACEIT AC', icon: 'app:ac' }
const GC_AC = { id: '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\Gamers Club Anti-Cheat\\GCAC.exe', name: 'Gamers Club Anti-Cheat', icon: 'app:gc' }
const CS2 = { id: 'steam://rungameid/730', name: 'Counter-Strike 2', icon: 'app:cs2' }
const DISCORD = { id: 'com.squirrel.Discord.Discord', name: 'Discord', icon: 'app:discord' }
const ALL = [DISCORD, FACEIT_AC, STEAM, GC_AC, FACEIT, CS2]
const BLOCKED = [FACEIT_AC.id, GC_AC.id]

const base = { closeApps: [], killApps: [], stopWsl: false, avellTurbo: true, anticheatPause: false, apps: [] }

test('normalizeGameConfig: host antigo ou Linux (campos ausentes) vira lista vazia e canOpenApps falso', () => {
  const c = lib.normalizeGameConfig({ ...base, hasAvell: false })
  assert.deepEqual(c.openApps, [])
  assert.deepEqual(c.openBlocked, [])
  assert.equal(c.canOpenApps, false)
  assert.equal(c.hasAvell, false)
  assert.equal(c.avellTurbo, true) // o resto passa intacto
})

test('normalizeGameConfig: lista boa passa, na ordem, com o nome e o missing do host', () => {
  const c = lib.normalizeGameConfig({
    ...base,
    canOpenApps: true,
    openApps: [{ id: STEAM.id, name: 'Steam', missing: false }, { id: 'com.faceit.desktop', name: 'FACEIT', missing: true }],
    openBlocked: BLOCKED,
  })
  assert.deepEqual(c.openApps, [{ id: STEAM.id, name: 'Steam', missing: false }, { id: 'com.faceit.desktop', name: 'FACEIT', missing: true }])
  assert.deepEqual(c.openBlocked, BLOCKED)
  assert.equal(c.canOpenApps, true)
})

test('normalizeGameConfig: openApps torto (itens sem id, números, repetidos, id enorme) sai sem derrubar', () => {
  const c = lib.normalizeGameConfig({
    ...base,
    openApps: [null, 5, 'texto', {}, { id: 7 }, { id: '' }, { id: 'a'.repeat(301), name: 'Grande' }, { id: 'x', name: 'X' }, { id: 'x', name: 'X de novo' }, { id: 'y' }],
  })
  assert.deepEqual(c.openApps, [{ id: 'x', name: 'X', missing: false }, { id: 'y', name: 'y', missing: false }])
})

test('normalizeGameConfig: nome vazio cai na folha do AppID sem .exe', () => {
  const c = lib.normalizeGameConfig({ ...base, openApps: [{ id: STEAM.id, name: '  ' }] })
  assert.equal(c.openApps[0].name, 'steam')
})

test('normalizeGameConfig: o PowerShell 5.1 solta lista de 1 item como o próprio item, e {} no lugar de lista vazia', () => {
  const c = lib.normalizeGameConfig({ ...base, openApps: { id: 'x', name: 'X', missing: false }, openBlocked: 'so-um-id' })
  assert.deepEqual(c.openApps, [{ id: 'x', name: 'X', missing: false }])
  assert.deepEqual(c.openBlocked, ['so-um-id'])
  const empty = lib.normalizeGameConfig({ ...base, openApps: {}, openBlocked: {} })
  assert.deepEqual(empty.openApps, [])
  assert.deepEqual(empty.openBlocked, [])
})

test('normalizeGameConfig: canOpenApps só vale com true de verdade (texto, {} e 1 não contam)', () => {
  for (const v of ['true', 'false', {}, 1, null, undefined, false]) assert.equal(lib.normalizeGameConfig({ ...base, canOpenApps: v }).canOpenApps, false, String(v))
  assert.equal(lib.normalizeGameConfig({ ...base, canOpenApps: true }).canOpenApps, true)
})

test('normalizeGameConfig: openBlocked só guarda texto', () => {
  assert.deepEqual(lib.normalizeGameConfig({ ...base, openBlocked: ['a', 3, null, '', 'b', {}] }).openBlocked, ['a', 'b'])
})

test('normalizeGameConfig: até 6 apps (o resto corta)', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ id: 'app' + i, name: 'App ' + i, missing: false }))
  assert.equal(lib.GAME_OPEN_MAX, 6)
  assert.deepEqual(lib.normalizeGameConfig({ ...base, openApps: many }).openApps.map((a) => a.id), ['app0', 'app1', 'app2', 'app3', 'app4', 'app5'])
})

test('gameOpenSuggestions: Steam, FACEIT e CS2 do Iniciar, nessa ordem', () => {
  assert.deepEqual(lib.gameOpenSuggestions(ALL, [], BLOCKED).map((a) => a.name), ['Steam', 'FACEIT', 'Counter-Strike 2'])
})

test('gameOpenSuggestions: some o que já foi escolhido', () => {
  assert.deepEqual(lib.gameOpenSuggestions(ALL, [STEAM.id], BLOCKED).map((a) => a.name), ['FACEIT', 'Counter-Strike 2'])
  assert.deepEqual(lib.gameOpenSuggestions(ALL, [STEAM.id, FACEIT.id, CS2.id], BLOCKED), [])
})

test('gameOpenSuggestions: some o que o host bloqueou e o que não está no Iniciar; nome tem que ser exato', () => {
  assert.deepEqual(lib.gameOpenSuggestions(ALL, [], [FACEIT.id, CS2.id]).map((a) => a.name), ['Steam'])
  assert.deepEqual(lib.gameOpenSuggestions([DISCORD, FACEIT_AC, GC_AC], [], BLOCKED), [])
  assert.deepEqual(lib.gameOpenSuggestions([{ id: 'x', name: 'Steam Link' }, { id: 'y', name: 'faceit' }], [], []), [])
  assert.deepEqual(lib.gameOpenSuggestions([], [], []), [])
})

test('pickableApps: sem os escolhidos e sem anti-cheat, de A a Z, sem repetir', () => {
  const names = lib.pickableApps([...ALL, STEAM], [STEAM.id], BLOCKED).map((a) => a.name)
  assert.deepEqual(names, ['Counter-Strike 2', 'Discord', 'FACEIT'])
  assert.ok(!names.includes('FACEIT AC') && !names.includes('Gamers Club Anti-Cheat'))
  // não muda a lista de entrada
  assert.equal(ALL[0], DISCORD)
})

test('pickableApps: ordem sem diferença de maiúscula e acento', () => {
  const apps = [{ id: '1', name: 'zeta' }, { id: '2', name: 'Álbum' }, { id: '3', name: 'beta' }, { id: '4', name: 'Alfa' }]
  assert.deepEqual(lib.pickableApps(apps, [], []).map((a) => a.name), ['Álbum', 'Alfa', 'beta', 'zeta'])
})

test('isCs2: só o steam://rungameid/730', () => {
  assert.equal(lib.isCs2(CS2.id), true)
  assert.equal(lib.isCs2('STEAM://rungameid/730'), true)
  assert.equal(lib.isCs2('steam://rungameid/7300'), false)
  assert.equal(lib.isCs2(STEAM.id), false)
  assert.equal(lib.isCs2(''), false)
})
