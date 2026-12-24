// Entradas › Print vira cartão: o cartão (parte 3 de 3): conferência da mensagem do host, textos, a contagem de 8 s (mouse em cima, print mais novo, resultado),
// a vez do cartão (jogo, chamada, silêncio, Modo fino, dock, "Os dois"), o ajuste, a capacidade e o espelho do celular. O desenho está na cena print-cartao.mjs
// Rodar (em notch2/ui): node --test tools/testes/print-cartao.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const lib = await import('../../src/lib/screenshot.ts')
const { EMPTY_PHONE } = await import('../../src/lib/phone.ts')
const { resolveSurface, SELF_CARDS } = await import('../../src/lib/surface.ts')
const { resolveSurfaces, cardOwner } = await import('../../src/lib/surface-owner.ts')
const stack = await import('../../src/lib/card-stack.ts')
const { SIZES, NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')
const { MIRROR_KIND, RELAY_KIND, REMOTE_CAPS } = await import('../../src/lib/remote.ts')
const { DEFAULT_SETTINGS, normalizeSettings } = await import('../../src/lib/settings.ts')
const { PHONE_SETTINGS_KEYS } = await import('../../src/lib/remote-settings.ts')
const { canScreenshots, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')
const { SETTINGS_INDEX, searchSettings } = await import('../../src/lib/settings-index.ts')

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const THUMB = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
const raw = (over = {}) => ({ id: '0123456789abcdef', at: 1, w: 2560, h: 1600, bytes: 1_258_291, thumb: THUMB, ...over })

test('mensagem do host: print bom, apagado (null) e fora do formato (ignorada)', () => {
  assert.deepEqual(lib.parseScreenshot(raw()), { id: '0123456789abcdef', w: 2560, h: 1600, bytes: 1_258_291, thumb: THUMB })
  assert.equal(lib.parseScreenshot(null), null)
  for (const bad of [undefined, 5, 'x', [], {}, raw({ id: 'ABCDEF0123456789' }), raw({ id: '0123' }), raw({ id: 5 }), raw({ w: 0 }), raw({ w: 1.5 }), raw({ h: '1600' }), raw({ h: NaN }), raw({ bytes: 0 }), raw({ bytes: null })]) {
    assert.equal(lib.parseScreenshot(bad), undefined, JSON.stringify(bad))
  }
})

test('miniatura: só jpeg em base64 e até 60 mil caracteres; o resto vira o ícone e o cartão aparece do mesmo jeito', () => {
  for (const thumb of ['data:image/png;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'https://exemplo.com/a.jpg', 'data:image/jpeg;base64,AA"AA', 'data:image/jpeg;base64,', `data:image/jpeg;base64,${'A'.repeat(60_000)}`, '', null, 5]) {
    assert.equal(lib.parseScreenshot(raw({ thumb })).thumb, null, String(thumb).slice(0, 40))
  }
})

test('nome e caminho nunca passam pela interface, mesmo que venham na mensagem', () => {
  assert.deepEqual(Object.keys(lib.parseScreenshot(raw({ name: 'segredo.png', path: 'C:\\x' }))), ['id', 'w', 'h', 'bytes', 'thumb'])
})

test('textos: tamanho, copiado, falhas e a linha do envio sem o nome do arquivo', () => {
  assert.equal(lib.shotDetail(raw()), '2560x1600 · 1,2 MB')
  assert.equal(lib.shotDetail(raw({ w: 12, h: 9, bytes: 300 })), '12x9 · 300 B')
  assert.equal(lib.shotLine('idle', null), null)
  assert.deepEqual(lib.shotLine('copied', null), { text: 'Caminho copiado', tone: 'ok' })
  assert.deepEqual(lib.shotLine('copyFailed', null), { text: 'Não consegui copiar', tone: 'warn' })
  const out = { kind: 'file', state: 'waiting', name: 'Extrato do banco.png', size: 1_258_291 }
  assert.equal(lib.shotLine('sent', out).text, 'Esperando o celular baixar o print (1,2 MB)')
  assert.equal(lib.shotLine('sent', { ...out, state: 'taken', by: 'Xiaomi' }).text, 'Xiaomi baixou o print (1,2 MB)')
  assert.equal(lib.shotLine('sent', null).tone, 'busy')
  assert.equal(lib.shotLine('sendFailed', { kind: 'file', state: 'refused', reason: 'ocupado' }).text, 'Já há um arquivo esperando o celular.')
  // recusa calada do host: o envio de antes não vira a linha deste print
  assert.equal(lib.shotLine('sendFailed', { ...out, state: 'taken' }).text, 'Não consegui mandar')
})

test('resposta do host: copiou fecha em 1,5 s, mandou (ou não) em 4 s, abriu fecha já; falha ao copiar ou abrir deixa os botões', () => {
  assert.deepEqual(lib.shotOutcome('copyPath', true), { step: 'copied', closeMs: 1500 })
  assert.deepEqual(lib.shotOutcome('copyPath', false), { step: 'copyFailed', closeMs: null })
  assert.deepEqual(lib.shotOutcome('send', true), { step: 'sent', closeMs: 4000 })
  assert.deepEqual(lib.shotOutcome('send', false), { step: 'sendFailed', closeMs: 4000 })
  assert.equal(lib.shotOutcome('open', true).closeMs, 0)
  assert.deepEqual(lib.shotOutcome('open', false), { step: 'openFailed', closeMs: null })
  assert.deepEqual(['idle', 'copyFailed', 'openFailed', 'copied', 'sent', 'sendFailed'].map(lib.shotHasButtons), [true, true, true, false, false, false])
})

test('botão Celular: ajuste ligado, ponte sem erro e ao menos um aparelho', () => {
  const device = { id: '0123456789abcdef', name: 'Xiaomi', createdAt: '', seenAt: '' }
  const phone = (devices) => ({ available: true, reason: null, state: { tailscale: 'ok', serve: 'ok', url: null, pairing: null, devices, mirrorViewers: 0 } })
  assert.equal(lib.canSendShot(true, phone([device])), true)
  assert.equal(lib.canSendShot(false, phone([device])), false)
  assert.equal(lib.canSendShot(true, phone([])), false)
  assert.equal(lib.canSendShot(true, EMPTY_PHONE), false)
})

// Relógio falso: a contagem usa Date.now e setTimeout
const withClock = (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 })
  let ended = 0
  const clock = lib.createShotCountdown(() => { ended += 1 })
  return { clock, tick: (ms) => t.mock.timers.tick(ms), ended: () => ended }
}

test('contagem: 8 s e fecha uma vez só; o print mais novo recomeça', (t) => {
  const { clock, tick, ended } = withClock(t)
  clock.restart(); tick(7999); assert.equal(ended(), 0)
  clock.restart(); tick(7999); assert.equal(ended(), 0)
  tick(1); assert.equal(ended(), 1)
  tick(60_000); assert.equal(ended(), 1)
})

test('contagem: o mouse em cima para; ao sair segue de onde parou, com ao menos 1,5 s', (t) => {
  const { clock, tick, ended } = withClock(t)
  clock.restart(); tick(3000); clock.hover(true); tick(60_000); assert.equal(ended(), 0)
  clock.hover(false); tick(4999); assert.equal(ended(), 0)
  tick(1); assert.equal(ended(), 1)
  clock.restart(); tick(7900); clock.hover(true); tick(10_000); clock.hover(false); tick(1499); assert.equal(ended(), 1)
  tick(1); assert.equal(ended(), 2)
})

test('contagem: print novo com o mouse em cima espera ele sair; resultado fecha mesmo com o mouse em cima; parada não volta', (t) => {
  const { clock, tick, ended } = withClock(t)
  clock.restart(); clock.hover(true); clock.restart(); tick(60_000); assert.equal(ended(), 0)
  clock.hover(false); tick(7999); assert.equal(ended(), 0)
  clock.hover(true); clock.finish(1500); tick(1000)
  clock.hover(false); clock.hover(true); tick(500); assert.equal(ended(), 1)
  clock.restart(); clock.stop(); clock.hover(false); tick(60_000); assert.equal(ended(), 1)
})

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false, game: false, focusRunning: false, claudeActive: false,
  dockPeek: false, attention: false, open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, dockOverflow: false, appPeek: false,
  request: 'none', done: 'none', meeting: false, reminder: false, sent: false, focusDone: false, vpnGame: false, keyOsd: false, phoneClip: false, screenshot: true, battery: false,
  usage: false, summary: false, printer: false, remotePower: false, altTab: false, screenView: false, screenCard: false, shortcutCard: false, phoneInbox: false,
  held: false, quiet: false, scriptNotice: false,
}
const card = (over = {}) => resolveSurface({ ...NONE, ...over }).card

test('a vez do cartão: depois do texto do celular e antes do que ele mandou; pedido do Claude e painel aberto vencem', () => {
  assert.equal(card(), 'screenshot')
  for (const over of [{ phoneInbox: true }, { done: 'next' }, { meeting: true }, { reminder: true }, { held: true }, { shortcutCard: true }, { scriptNotice: true }, { battery: true }, { screenCard: true }]) assert.equal(card(over), 'screenshot', JSON.stringify(over))
  for (const [over, top] of [[{ phoneClip: true }, 'phoneClip'], [{ keyOsd: true }, 'volume'], [{ request: 'permission' }, 'permission'], [{ request: 'question' }, 'question'], [{ open: true }, 'panel'], [{ menu: true }, 'menu'], [{ altTab: true }, 'altTab'], [{ remotePower: true }, 'remotePower']]) assert.equal(card(over), top)
})

test('some só no Modo Jogo; em silêncio (e chamada), no Modo fino e em cima do dock aparece', () => {
  assert.equal(card({ game: true }), null)
  assert.equal(card({ quiet: true }), 'screenshot')
  assert.equal(card({ thin: true }), 'screenshot')
  assert.equal(card({ thin: true, layout: 'dock' }), 'screenshot')
  assert.equal(card({ layout: 'dock', appPeek: true }), 'screenshot')
})

test('tabelas: tamanho, botões armados, sem abrir o painel com o mouse, pilha e dono em "Os dois"', () => {
  assert.deepEqual(SIZES.screenshot, { w: 600, h: 76, r: 24 })
  assert.ok(SELF_CARDS.includes('screenshot'))
  assert.ok(NO_AUTO_OPEN.includes('screenshot'))
  assert.deepEqual(stack.pendingCards({ ...NONE, meeting: true }), ['screenshot', 'meeting'])
  assert.equal(stack.moreTitle(['screenshot']), 'Também esperando: Print')
  assert.equal(cardOwner('screenshot', 'dock'), 'notch')
  const both = resolveSurfaces({ ...NONE, layout: 'both' }, 'notch', 'notch')
  assert.deepEqual([both.notch.card, both.dock.card], ['screenshot', null])
})

test('celular: nada do print vai ao espelho nem volta dele, e o ajuste fica fora dos ajustes do celular', () => {
  assert.deepEqual([MIRROR_KIND.screenshot, MIRROR_KIND.screenshotResult, RELAY_KIND.screenshotAct, REMOTE_CAPS.screenshots], ['skip', 'skip', 'drop', 'off'])
  assert.doesNotMatch(read('../../../host/phone-mirror.ps1'), /'screenshot/)
  assert.ok(!PHONE_SETTINGS_KEYS.includes('screenshotCard'))
})

test('ajuste e capacidade: ligado por padrão; capacidade ausente vale não (host antigo e Linux)', () => {
  assert.equal(DEFAULT_SETTINGS.screenshotCard, true)
  assert.deepEqual([{}, { screenshotCard: false }, { screenshotCard: 'não' }].map((s) => normalizeSettings(s).screenshotCard), [true, false, true])
  const caps = (map) => canScreenshots({ ...DEFAULT_CAPABILITIES, caps: map })
  assert.deepEqual([caps({}), caps({ screenshots: false }), caps({ screenshots: true })], [false, false, true])
  assert.match(read('../../../linux/capabilities.js'), /screenshots: false/)
  const entry = SETTINGS_INDEX.find((e) => e.id === 'general.screenshots')
  assert.deepEqual([entry.page, entry.caps], ['general', ['screenshots']])
  assert.equal(searchSettings('print').entries[0]?.id, 'general.screenshots')
  assert.ok(!searchSettings('print', [], (c) => c !== 'screenshots').entries.some((e) => e.id === 'general.screenshots'))
})

test('sem som: nem o hook nem o cartão pedem som ao host, e o cartão usa a discrição da chamada', () => {
  assert.doesNotMatch(read('../../src/hooks/use-screenshot.ts') + read('../../src/components/screenshot-card.tsx'), /type: 'sound'/)
  assert.match(read('../../src/components/notch.tsx'), /<ScreenshotCard [^>]*discreet=\{quiet\.discreet\}/)
})
