// Jogo › Atalho de teclado do Modo Jogo (Ctrl+Alt+J, dois apertos): textos e tempos do aviso, a mensagem gameKey, o campo `hotkey` do gameConfig
// (ausente = sem a linha e sem mandar o campo), o salvamento e a classificação da mensagem nova no celular.
// Rodar (em notch2/ui): node --test tools/testes/modo-jogo-atalho.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

globalThis.window = globalThis.window ?? {} // o bridge.ts escolhe o transporte ao carregar (sem host = none)
const osd = await import('../../src/lib/key-osd.ts')
const games = await import('../../src/lib/game-apps.ts')
const remote = await import('../../src/lib/remote.ts')

const ask = (apps) => ({ phase: 'ask', apps })

test('1º aperto: o texto do cartão com 0, 1 e 6 apps', () => {
  assert.deepEqual(osd.gameKeyText(ask(6)), { title: 'Aperte de novo para ligar o Modo Jogo', detail: 'Ctrl+Alt+J · fecha até 6 apps' })
  assert.deepEqual(osd.gameKeyText(ask(2)), { title: 'Aperte de novo para ligar o Modo Jogo', detail: 'Ctrl+Alt+J · fecha até 2 apps' })
  assert.deepEqual(osd.gameKeyText(ask(1)), { title: 'Aperte de novo para ligar o Modo Jogo', detail: 'Ctrl+Alt+J · fecha 1 app' })
  assert.deepEqual(osd.gameKeyText(ask(0)), { title: 'Aperte de novo para ligar o Modo Jogo', detail: 'Ctrl+Alt+J' })
})

test('1º aperto: número estranho vira 0 apps (nada de "NaN apps")', () => {
  for (const apps of [undefined, null, NaN, Infinity, -3, '6', {}]) assert.equal(osd.gameKeyText(ask(apps)).detail, 'Ctrl+Alt+J', String(apps))
  assert.equal(osd.gameKeyText(ask(3.9)).detail, 'Ctrl+Alt+J · fecha até 3 apps')
})

test('2º aperto: "Ligando o Modo Jogo…" sem segunda linha, com qualquer número de apps', () => {
  for (const apps of [0, 1, 6]) assert.deepEqual(osd.gameKeyText({ phase: 'start', apps }), { title: 'Ligando o Modo Jogo…', detail: null })
})

test('painel aberto (faixa de 260 x 30): uma linha só', () => {
  assert.deepEqual(osd.gameKeyText(ask(6), true), { title: 'De novo liga o Modo Jogo', detail: null })
  assert.deepEqual(osd.gameKeyText({ phase: 'start', apps: 6 }, true), { title: 'Ligando o Modo Jogo…', detail: null })
})

test('tempos: 1º aperto 5 s (o mesmo que o host espera o 2º), 2º aperto 1,5 s; os outros avisos seguem 1,5 s', () => {
  assert.equal(osd.GAME_KEY_ASK_MS, 5000)
  assert.equal(osd.GAME_KEY_START_MS, 1500)
  assert.equal(osd.keyOsdMs({ kind: 'game', game: ask(3) }), 5000)
  assert.equal(osd.keyOsdMs({ kind: 'game', game: { phase: 'start', apps: 3 } }), 1500)
  assert.equal(osd.keyOsdMs({ kind: 'game' }), 1500) // sem a fase (não acontece): o tempo normal
  for (const kind of ['volume', 'mute', 'mic']) assert.equal(osd.keyOsdMs({ kind }), osd.KEY_OSD_MS, kind)
  assert.equal(osd.KEY_OSD_MS, 1500)
})

test('gameKeyOsd: monta o aviso com o contador e rejeita fase desconhecida', () => {
  assert.deepEqual(osd.gameKeyOsd({ phase: 'ask', apps: 4 }, 7), { kind: 'game', value: 0, muted: false, game: { phase: 'ask', apps: 4 }, seq: 8 })
  assert.equal(osd.gameKeyOsd({ phase: 'start', apps: 4 }).seq, 1)
  for (const phase of ['', 'cancel', 'ASK', undefined, null, 1]) assert.equal(osd.gameKeyOsd({ phase, apps: 4 }), null, String(phase))
})

test('o 2º aperto troca o aviso do 1º (seq novo reinicia o tempo)', () => {
  const first = osd.gameKeyOsd(ask(3), 0)
  const second = osd.gameKeyOsd({ phase: 'start', apps: 3 }, first.seq)
  assert.ok(second.seq > first.seq)
  assert.equal(osd.keyOsdMs(second), 1500)
})

const base = { closeApps: [], killApps: [], stopWsl: false, avellTurbo: true, anticheatPause: false, apps: [] }

test('gameConfig: host sem o atalho (Linux, host antigo) não tem hotkey e a tela não a inventa', () => {
  const c = games.normalizeGameConfig({ ...base })
  assert.equal('hotkey' in c, false)
  assert.equal(c.hotkey, undefined)
})

test('gameConfig: hotkey { on, taken } passa; taken só vale com true de verdade', () => {
  assert.deepEqual(games.normalizeGameConfig({ ...base, hotkey: { on: true, taken: false } }).hotkey, { on: true, taken: false })
  assert.deepEqual(games.normalizeGameConfig({ ...base, hotkey: { on: false, taken: true } }).hotkey, { on: false, taken: true })
  assert.deepEqual(games.normalizeGameConfig({ ...base, hotkey: { on: true } }).hotkey, { on: true, taken: false })
  assert.deepEqual(games.normalizeGameConfig({ ...base, hotkey: { on: true, taken: 'true' } }).hotkey, { on: true, taken: false })
})

test('gameConfig: hotkey torto (o PowerShell 5.1 escreve {} no lugar de null) conta como ausente', () => {
  for (const hotkey of [{}, null, 'sim', true, 1, [], [{ on: true }], { on: 'sim' }, { on: 1, taken: true }, { taken: true }]) {
    assert.equal('hotkey' in games.normalizeGameConfig({ ...base, hotkey }), false, JSON.stringify(hotkey))
  }
})

test('gameConfig: o resto da config segue intacto com hotkey', () => {
  const c = games.normalizeGameConfig({ ...base, hasAvell: false, canOpenApps: true, hotkey: { on: true, taken: false } })
  assert.equal(c.hasAvell, false)
  assert.equal(c.canOpenApps, true)
  assert.equal(c.avellTurbo, true)
})

test('a linha do ajuste: texto, detalhe e aviso de conflito (âmbar)', () => {
  assert.equal(games.GAME_HOTKEY_LABEL, 'Ligar com Ctrl+Alt+J')
  assert.deepEqual(games.gameHotkeyDetail({ on: true, taken: false }), { text: 'Aperte duas vezes para confirmar', warn: false })
  assert.deepEqual(games.gameHotkeyDetail({ on: true, taken: true }), { text: 'Outro programa já usa Ctrl+Alt+J', warn: true })
  assert.deepEqual(games.gameHotkeyDetail({ on: false, taken: true }), { text: 'Aperte duas vezes para confirmar', warn: false }) // desligado: a tecla nem é pedida
})

const settings = { closeApps: ['opera'], killApps: [], stopWsl: true, avellTurbo: true, anticheatPause: false }

test('salvar: sem hotkey no gameConfig o campo nem vai (o host mantém o salvo)', () => {
  const current = games.normalizeGameConfig({ ...base, canOpenApps: false })
  const plan = games.gameSavePlan(current, { ...settings, hotkey: true })
  assert.equal('hotkey' in plan.message, false)
  assert.deepEqual(Object.keys(plan.message).sort(), ['anticheatPause', 'avellTurbo', 'closeApps', 'killApps', 'stopWsl'])
  assert.equal('hotkey' in plan.apply(current), false)
})

test('salvar: com hotkey no gameConfig o campo vai e a tela muda na hora, sem apagar o taken', () => {
  const current = games.normalizeGameConfig({ ...base, hotkey: { on: true, taken: true } })
  const plan = games.gameSavePlan(current, { ...settings, hotkey: false })
  assert.equal(plan.message.hotkey, false)
  assert.deepEqual(plan.apply(current).hotkey, { on: false, taken: true })
  assert.equal(plan.apply(current).closeApps[0], 'opera')
})

test('salvar: o que não é "ligar/desligar o atalho" (outra linha) leva o hotkey salvo junto', () => {
  const current = games.normalizeGameConfig({ ...base, hotkey: { on: false, taken: false } })
  const plan = games.gameSavePlan(current, { ...settings, hotkey: current.hotkey.on, stopWsl: false })
  assert.equal(plan.message.hotkey, false)
  assert.equal(plan.message.stopWsl, false)
})

test('salvar: um hotkey que não é booleano nunca vai', () => {
  const current = games.normalizeGameConfig({ ...base, hotkey: { on: true, taken: false } })
  assert.equal('hotkey' in games.gameSavePlan(current, { ...settings, hotkey: 'sim' }).message, false)
  assert.equal('hotkey' in games.gameSavePlan(current, { ...settings }).message, false)
})

test('salvar: "Abrir ao ligar" segue como antes (ids só com canOpenApps; lista nova no lugar da salva)', () => {
  const open = [{ id: 'A', name: 'A', missing: false }]
  const withOpen = games.normalizeGameConfig({ ...base, canOpenApps: true, openApps: open, hotkey: { on: true, taken: false } })
  assert.deepEqual(games.gameSavePlan(withOpen, { ...settings, hotkey: true }).message.openApps, ['A'])
  assert.deepEqual(games.gameSavePlan(withOpen, { ...settings, hotkey: true }, [{ id: 'B', name: 'B', missing: false }]).message.openApps, ['B'])
  const without = games.normalizeGameConfig({ ...base, canOpenApps: false, hotkey: { on: true, taken: false } })
  assert.equal('openApps' in games.gameSavePlan(without, { ...settings, hotkey: true }).message, false)
  assert.equal(games.gameSavePlan(null, settings).message.closeApps[0], 'opera')
})

test('celular: gameKey é do PC (skip), nunca espelhado', () => {
  assert.equal(remote.MIRROR_KIND.gameKey, 'skip')
})
