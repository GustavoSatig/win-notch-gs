// Jogo › Cartão "Vai jogar?" (a janela da FACEIT veio para a frente com o Modo Jogo desligado): conferência da mensagem do host (`gameAsk`), os textos com 0, 1 e N apps,
// a contagem de 12 s (mouse em cima, mínimo de 1,5 s ao sair; a do print segue em 8 s), a vez do cartão (permissão, reunião, print, Modo Jogo, silêncio, fino, dock, "Os dois"),
// o ajuste (`askFaceit` do gameConfig e do gameConfigSave) e o celular (nada vai). O desenho está na cena vai-jogar.mjs
// Rodar (em notch2/ui): node --test tools/testes/vai-jogar.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ask = await import('../../src/lib/game-ask.ts')
const shot = await import('../../src/lib/screenshot.ts')
const games = await import('../../src/lib/game-apps.ts')
const { resolveSurface, SELF_CARDS } = await import('../../src/lib/surface.ts')
const { resolveSurfaces, cardOwner, CARD_KINDS } = await import('../../src/lib/surface-owner.ts')
const stack = await import('../../src/lib/card-stack.ts')
const { SIZES, NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')
const { MIRROR_KIND } = await import('../../src/lib/remote.ts')

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

test('mensagem do host: show true leva a conta de apps; show false some; o que for torto é ignorado', () => {
  assert.deepEqual(ask.parseGameAsk({ show: true, apps: 6 }), { apps: 6 })
  assert.deepEqual(ask.parseGameAsk({ show: true, apps: 0 }), { apps: 0 })
  assert.equal(ask.parseGameAsk({ show: false, apps: 0 }), null)
  assert.equal(ask.parseGameAsk({ show: false }), null)
  for (const show of [undefined, null, 'true', 1, 0, {}, [], 'false']) assert.equal(ask.parseGameAsk({ show, apps: 3 }), undefined, JSON.stringify(show))
  assert.equal(ask.parseGameAsk({}), undefined)
})

test('apps torto vira 0 (o cartão diz "Deixa o PC pronto"); fração e negativo são arrumados', () => {
  for (const apps of [undefined, null, '6', NaN, Infinity, {}, [], -4]) assert.deepEqual(ask.parseGameAsk({ show: true, apps }), { apps: 0 }, String(apps))
  assert.deepEqual(ask.parseGameAsk({ show: true, apps: 3.9 }), { apps: 3 })
})

test('textos: título, botão e a linha com 0, 1 e N apps', () => {
  assert.equal(ask.GAME_ASK_TITLE, 'Vai jogar?')
  assert.equal(ask.GAME_ASK_BUTTON, 'Ligar Modo Jogo')
  assert.equal(ask.gameAskLine(0), 'Deixa o PC pronto para o jogo')
  assert.equal(ask.gameAskLine(1), 'O Modo Jogo fecha 1 app')
  assert.equal(ask.gameAskLine(2), 'O Modo Jogo fecha 2 apps')
  assert.equal(ask.gameAskLine(12), 'O Modo Jogo fecha 12 apps')
  assert.equal(ask.gameAskLine(-1), 'Deixa o PC pronto para o jogo')
})

// Relógio falso: a contagem usa Date.now e setTimeout
const withClock = (t, ms) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 })
  let ended = 0
  const clock = ms === undefined ? shot.createShotCountdown(() => { ended += 1 }) : shot.createShotCountdown(() => { ended += 1 }, ms)
  return { clock, tick: (n) => t.mock.timers.tick(n), ended: () => ended }
}

test('contagem do cartão: 12 s, fecha uma vez só; o mouse em cima para e ao sair fica ao menos 1,5 s', (t) => {
  assert.equal(ask.GAME_ASK_MS, 12_000)
  const { clock, tick, ended } = withClock(t, ask.GAME_ASK_MS)
  clock.restart(); tick(11_999); assert.equal(ended(), 0)
  tick(1); assert.equal(ended(), 1)
  tick(60_000); assert.equal(ended(), 1)
  clock.restart(); tick(5000); clock.hover(true); tick(60_000); assert.equal(ended(), 1)
  clock.hover(false); tick(6999); assert.equal(ended(), 1)
  tick(1); assert.equal(ended(), 2)
  clock.restart(); tick(11_900); clock.hover(true); tick(10_000); clock.hover(false); tick(1499); assert.equal(ended(), 2)
  tick(1); assert.equal(ended(), 3)
})

test('contagem do print segue em 8 s (o tempo por parâmetro não mexe no padrão)', (t) => {
  const { clock, tick, ended } = withClock(t)
  clock.restart(); tick(7999); assert.equal(ended(), 0)
  tick(1); assert.equal(ended(), 1)
})

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false, game: false, focusRunning: false, claudeActive: false,
  dockPeek: false, attention: false, open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, dockOverflow: false, appPeek: false,
  request: 'none', done: 'none', meeting: false, reminder: false, sent: false, focusDone: false, vpnGame: false, keyOsd: false, phoneClip: false, screenshot: false, gameAsk: true, battery: false,
  usage: false, summary: false, printer: false, remotePower: false, altTab: false, screenView: false, screenCard: false, shortcutCard: false, phoneInbox: false,
  held: false, quiet: false, scriptNotice: false, news: false,
}
const card = (over = {}) => resolveSurface({ ...NONE, ...over }).card

test('a vez do cartão: logo depois do print; pedido do Claude, volume, texto do celular, print e painel aberto vencem', () => {
  assert.equal(card(), 'gameAsk')
  for (const over of [{ phoneInbox: true }, { done: 'next' }, { meeting: true }, { reminder: true }, { held: true }, { shortcutCard: true }, { scriptNotice: true }, { battery: true }, { screenCard: true }, { news: true }]) assert.equal(card(over), 'gameAsk', JSON.stringify(over))
  for (const [over, top] of [[{ screenshot: true }, 'screenshot'], [{ phoneClip: true }, 'phoneClip'], [{ keyOsd: true }, 'volume'], [{ request: 'permission' }, 'permission'], [{ request: 'question' }, 'question'], [{ open: true }, 'panel'], [{ menu: true }, 'menu'], [{ altTab: true }, 'altTab'], [{ remotePower: true }, 'remotePower']]) assert.equal(card(over), top, JSON.stringify(over))
})

test('nada no Modo Jogo; em silêncio (e chamada), no Modo fino e em cima do dock aparece', () => {
  assert.equal(card({ game: true }), null)
  assert.equal(card({ quiet: true }), 'gameAsk')
  assert.equal(card({ thin: true }), 'gameAsk')
  assert.equal(card({ thin: true, layout: 'dock' }), 'gameAsk')
  assert.equal(card({ layout: 'dock', appPeek: true }), 'gameAsk')
  assert.equal(card({ gameAsk: false }), null)
})

test('tabelas: tamanho, botões armados, sem abrir o painel com o mouse, pilha e dono em "Os dois"', () => {
  assert.deepEqual(SIZES.gameAsk, { w: 460, h: 76, r: 24 })
  assert.equal(SIZES.gameAsk.h, SIZES.screenshot.h)
  assert.ok(SELF_CARDS.includes('gameAsk'))
  assert.ok(NO_AUTO_OPEN.includes('gameAsk'))
  assert.ok(CARD_KINDS.includes('gameAsk'))
  assert.deepEqual(stack.pendingCards({ ...NONE, meeting: true }), ['gameAsk', 'meeting'])
  assert.deepEqual(stack.pendingCards({ ...NONE, screenshot: true }), ['screenshot', 'gameAsk'])
  assert.equal(stack.CARD_LABEL.gameAsk, 'Modo Jogo')
  assert.equal(stack.moreTitle(['gameAsk']), 'Também esperando: Modo Jogo')
  assert.equal(cardOwner('gameAsk', 'dock'), 'notch')
  const both = resolveSurfaces({ ...NONE, layout: 'both' }, 'notch', 'notch')
  assert.deepEqual([both.notch.card, both.dock.card], ['gameAsk', null])
})

test('celular: nada do cartão vai ao espelho, e o botão não tem caminho próprio no celular', () => {
  assert.equal(MIRROR_KIND.gameAsk, 'skip')
  assert.doesNotMatch(read('../../../host/phone-mirror.ps1'), /gameAsk/)
})

const base = { closeApps: ['a'], killApps: [], stopWsl: false, avellTurbo: false, anticheatPause: false, apps: [] }
const settings = { closeApps: ['a'], killApps: [], stopWsl: false, avellTurbo: false, anticheatPause: false }

test('gameConfig: host sem o cartão (Linux, host antigo) não tem askFaceit e a tela não o inventa', () => {
  const c = games.normalizeGameConfig(base)
  assert.equal('askFaceit' in c, false)
  assert.equal(c.askFaceit, undefined)
})

test('gameConfig: askFaceit só vale com booleano de verdade (o PowerShell 5.1 escreve {} no lugar de null)', () => {
  assert.equal(games.normalizeGameConfig({ ...base, askFaceit: true }).askFaceit, true)
  assert.equal(games.normalizeGameConfig({ ...base, askFaceit: false }).askFaceit, false)
  for (const askFaceit of [{}, null, 'sim', 'true', 1, 0, [], [true]]) assert.equal('askFaceit' in games.normalizeGameConfig({ ...base, askFaceit }), false, JSON.stringify(askFaceit))
})

test('gameConfig: o resto da config e o atalho seguem intactos com askFaceit', () => {
  const c = games.normalizeGameConfig({ ...base, hasAvell: false, canOpenApps: true, hotkey: { on: true, taken: false }, askFaceit: true })
  assert.deepEqual([c.hasAvell, c.canOpenApps, c.hotkey, c.askFaceit], [false, true, { on: true, taken: false }, true])
})

test('salvar: sem askFaceit no gameConfig o campo nem vai (o host mantém o salvo)', () => {
  const current = games.normalizeGameConfig(base)
  const plan = games.gameSavePlan(current, { ...settings, askFaceit: true })
  assert.equal('askFaceit' in plan.message, false)
  assert.equal('askFaceit' in plan.apply(current), false)
})

test('salvar: com askFaceit no gameConfig o campo vai e a tela muda na hora', () => {
  const current = games.normalizeGameConfig({ ...base, askFaceit: true })
  const plan = games.gameSavePlan(current, { ...settings, askFaceit: false })
  assert.equal(plan.message.askFaceit, false)
  assert.equal(plan.apply(current).askFaceit, false)
  assert.equal(games.gameSavePlan(current, { ...settings, askFaceit: true }).message.askFaceit, true)
})

test('salvar: outra linha leva o askFaceit salvo junto; os dois campos novos e velhos convivem; não booleano nunca vai', () => {
  const current = games.normalizeGameConfig({ ...base, hotkey: { on: false, taken: false }, askFaceit: false })
  const plan = games.gameSavePlan(current, { ...settings, hotkey: false, askFaceit: false, stopWsl: true })
  assert.deepEqual([plan.message.hotkey, plan.message.askFaceit, plan.message.stopWsl], [false, false, true])
  assert.equal('askFaceit' in games.gameSavePlan(current, { ...settings, askFaceit: 'sim' }).message, false)
})

test('a linha do ajuste: texto e só existe quando o host mandou askFaceit', () => {
  assert.equal(games.GAME_ASK_LABEL, 'Perguntar ao abrir a FACEIT')
  const view = read('../../src/components/game-config.tsx')
  assert.match(view, /typeof settings\.askFaceit === 'boolean' &&/)
  assert.match(view, /typeof config\.askFaceit === 'boolean' \? \{ askFaceit: config\.askFaceit \}/)
})

test('nunca liga sozinho: só o botão manda gameMode on, uma vez; o cartão e o host não têm outro caminho', () => {
  const hook = read('../../src/hooks/use-game-ask.ts')
  assert.equal((hook.match(/send\(/g) ?? []).length, 1)
  assert.match(hook, /const start = useCallback\(\(\) => \{\n    send\(\{ type: 'gameMode', on: true \}\)\n    dismiss\(\)/)
  const cardSrc = read('../../src/components/game-ask-card.tsx')
  assert.doesNotMatch(cardSrc, /send\(|type: 'sound'|gameConfigSave/)
  assert.match(cardSrc, /onClick=\{start\}/)
  const host = read('../../../host/game-ask.ps1')
  assert.doesNotMatch(host, /Invoke-DeviceAction|Start-NoteScript|modo-jogo\.ps1'|New-Item|GAME_FLAG/)
})

test('o cartão só reage à mensagem gameAsk, ao Modo Jogo ligar e ao mouse; sem som e sem título de janela', () => {
  const hook = read('../../src/hooks/use-game-ask.ts')
  assert.match(hook, /message\.type === 'gameAsk'/)
  assert.match(hook, /message\.type === 'game' && message\.on/)
  assert.doesNotMatch(hook + read('../../src/components/game-ask-card.tsx'), /title:|MainWindowTitle|type: 'sound'/)
  assert.match(read('../../src/components/notch.tsx'), /useGameAsk\(canGame && !game\)/)
})
