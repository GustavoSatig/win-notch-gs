// Notch inteiro no celular (parte 1): listas fechadas do espelho (TS, ponte e host dizem o mesmo), capacidades, cache do espelho, o que o celular pode pedir
// Rodar (em notch2/ui): node --test tools/testes/notch-remoto.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'

globalThis.window = globalThis.window ?? {} // o bridge.ts escolhe o transporte ao carregar (sem host = none)
const require = createRequire(import.meta.url)
const remote = await import('../../src/lib/remote.ts')
const core = await import('../../src/phone/mirror-core.ts')
const logic = await import('../../src/phone/phone-logic.ts')
const bridge = await import('../../src/lib/bridge.ts')
const { MIRROR_TYPES } = require('../../../phone/mirror.js')
const { RULES, WATCH_TYPES } = require('../../../phone/relay.js')
const hostSource = fs.readFileSync(new URL('../../../host/phone-mirror.ps1', import.meta.url), 'utf8')
const messages = fs.readFileSync(new URL('../../src/contracts/messages.ts', import.meta.url), 'utf8')

const typesOf = (text) => [...new Set([...text.matchAll(/\{ type: '(\w+)'/g)].map((m) => m[1]))].sort()
const hostPart = messages.slice(messages.indexOf('export type HostMessage'), messages.indexOf('export type UiMessage'))
const uiPart = messages.slice(messages.indexOf('export type UiMessage'))

test('as três listas do espelho (TS, ponte, host) dizem o mesmo', () => {
  const ts = Object.entries(remote.MIRROR_KIND).filter(([, k]) => k === 'mirror').map(([t]) => t).sort()
  assert.deepEqual(ts, [...MIRROR_TYPES].sort())
  const ps = /\$PHONE_MIRROR_TYPES\s*=\s*@\(([^)]*)\)/.exec(hostSource)[1].match(/'(\w+)'/g).map((s) => s.slice(1, -1)).sort()
  assert.deepEqual(ps, ts)
  // volta: relay no TS = regras da ponte = casos do host (ConvertTo-PhoneUiMessage)
  const relay = Object.entries(remote.RELAY_KIND).filter(([, k]) => k === 'relay').map(([t]) => t).sort()
  assert.deepEqual(relay, Object.keys(RULES).sort())
  // Test-PhoneUiLight vem logo depois e tem os seus próprios casos (a lista leve): a região acaba nela
  const cases = [...hostSource.slice(hostSource.indexOf('function ConvertTo-PhoneUiMessage'), hostSource.indexOf('function Test-PhoneUiLight')).matchAll(/^\s+'(\w+)'\s*\{/gm)].map((m) => m[1]).sort()
  assert.deepEqual(cases, relay)
  // vigias (watch): TS = ponte (WATCH_TYPES) = host ($PHONE_WATCH_TYPES)
  const watch = Object.entries(remote.RELAY_KIND).filter(([, k]) => k === 'watch').map(([t]) => t).sort()
  assert.deepEqual(watch, [...WATCH_TYPES].sort())
  const psWatch = /\$PHONE_WATCH_TYPES\s*=\s*@\(([^)]*)\)/.exec(hostSource)[1].match(/'(\w+)'/g).map((s) => s.slice(1, -1)).sort()
  assert.deepEqual(psWatch, watch)
  // um tipo não é de dois grupos: watch fica fora das regras de relay
  for (const t of watch) assert.equal(RULES[t], undefined, t)
})

test('os records cobrem todo tipo do contrato (e só ele)', () => {
  assert.deepEqual(Object.keys(remote.MIRROR_KIND).sort(), typesOf(hostPart))
  assert.deepEqual(Object.keys(remote.RELAY_KIND).sort(), typesOf(uiPart))
})

test('nada perigoso vai nem volta: texto de notificação, senha do hotspot, pareamento, permissão', () => {
  for (const t of ['notifFeed', 'hotspotPassword', 'phone', 'work', 'fileResults', 'tray', 'dock', 'about', 'chatStream', 'agenda', 'audioPeaks', 'windows', 'appList']) assert.equal(remote.MIRROR_KIND[t], 'skip', t)
  for (const t of ['permission', 'ready', 'bounds', 'panel', 'keyboard', 'sound', 'soundTest', 'focus', 'mediaFocus', 'maintenance', 'phonePair', 'phoneForget', 'chatSend', 'notchConfigSave']) assert.equal(remote.RELAY_KIND[t], 'drop', t)
  // o que a aba Note espelha não leva o que abre janela ou pasta no PC, nem o teclado
  for (const t of ['keyboard', 'hotspotPassword', 'notifFeed']) assert.notEqual(remote.MIRROR_KIND[t], 'mirror', t)
})

test('remoteCapabilities: só as da lista de manter valem o que o PC disse; o resto vira false explícito', () => {
  const real = { platform: 'windows', shell: 'wpf-webview2', hostVersion: '2', caps: { avell: true, gpu: false, dock: true, phone: true, work: true } }
  const r = remote.remoteCapabilities(real)
  assert.equal(r.caps.avell, true)
  assert.equal(r.caps.gpu, false, 'o PC disse que não tem')
  assert.equal(r.caps.docker, true, 'ausente = true nas que o celular mantém')
  for (const off of ['dock', 'phone', 'work', 'tray', 'winKey', 'taskbar', 'api']) assert.equal(r.caps[off], false, off)
  assert.equal(Object.keys(r.caps).length, Object.keys(remote.REMOTE_CAPS).length)
  assert.equal(r.platform, 'windows')
})

const res = (over) => ({ epoch: 'aaaaaaaaaaaaaaaa', seq: 1, reset: false, problem: null, msgs: [], ...over })

test('parseMirror: só tipos espelhados, epoch no formato, problema conhecido', () => {
  assert.equal(core.parseMirror(null), null)
  assert.equal(core.parseMirror({ seq: 'x', msgs: [] }), null)
  const ok = core.parseMirror({ epoch: 'aaaaaaaaaaaaaaaa', seq: 4, reset: true, problem: 'fechado', msgs: [{ type: 'game', on: true }, { type: 'dock' }, { type: 'notifFeed' }, 'x', null] })
  assert.equal(ok.reset, true)
  assert.equal(ok.problem, 'fechado')
  assert.deepEqual(ok.msgs, [{ type: 'game', on: true }])
  assert.equal(core.parseMirror({ epoch: 'ZZ', seq: 0, msgs: [], problem: 'bobagem' }).epoch, '')
  assert.equal(core.parseMirror({ epoch: 'ZZ', seq: 0, msgs: [], problem: 'bobagem' }).problem, null)
})

test('applyResponse e replayOf: último de cada tipo (imagem por chave), época nova começa do zero, ordem do replay', () => {
  const cache = core.newCache()
  core.applyResponse(cache, res({ seq: 3, reset: true, msgs: [{ type: 'media', sessions: [] }, { type: 'image', key: 'a', data: 'x' }, { type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: {} }, { type: 'claude', sessions: [], requests: [], limit: null }] }))
  core.applyResponse(cache, res({ seq: 4, msgs: [{ type: 'media', sessions: [{ id: 'novo' }] }, { type: 'image', key: 'b', data: 'y' }] }))
  assert.equal(cache.seq, 4)
  assert.deepEqual(core.replayOf(cache).map((m) => (m.type === 'image' ? `image:${m.key}` : m.type)), ['capabilities', 'image:a', 'image:b', 'claude', 'media'])
  assert.deepEqual(core.replayOf(cache).find((m) => m.type === 'media').sessions, [{ id: 'novo' }])
  // época nova: cache esvaziado antes de aplicar
  core.applyResponse(cache, res({ epoch: 'bbbbbbbbbbbbbbbb', seq: 1, msgs: [{ type: 'game', on: false }] }))
  assert.deepEqual(core.replayOf(cache).map((m) => m.type), ['game'])
  assert.equal(cache.epoch, 'bbbbbbbbbbbbbbbb')
})

test('relayBody: media e notchConfig só com os campos conhecidos; o que o celular não pede vira null', () => {
  assert.deepEqual(core.relayBody({ type: 'media', id: 'a', action: 'next' }), { message: { type: 'media', id: 'a', action: 'next' } })
  assert.deepEqual(core.relayBody({ type: 'notchConfig' }), { message: { type: 'notchConfig' } })
  for (const m of [{ type: 'permission', id: 'x', decision: 'permitir' }, { type: 'usageStatus' }, { type: 'bounds', x: 0, y: 0, w: 1, h: 1 }, { type: 'launch', target: 'taskmgr' }, { type: 'maintenance', action: 'openData' }, { type: 'soundTest' }]) assert.equal(core.relayBody(m), null, m.type)
})

test('relayBody: controles da aba Note (som, brilho, rádios, energia, atalho) saem limpos e limitados', () => {
  assert.deepEqual(core.relayBody({ type: 'volume', value: 41.6, extra: 1 }), { message: { type: 'volume', value: 42 } })
  assert.deepEqual(core.relayBody({ type: 'brightness', value: 250 }), { message: { type: 'brightness', value: 100 } })
  assert.equal(core.relayBody({ type: 'volume', value: Number.NaN }), null)
  assert.deepEqual(core.relayBody({ type: 'mute', on: true }), { message: { type: 'mute', on: true } })
  assert.deepEqual(core.relayBody({ type: 'micMute', on: false }), { message: { type: 'micMute', on: false } })
  // Wi-Fi: só ligar (desligar cortaria o caminho de volta do celular)
  assert.deepEqual(core.relayBody({ type: 'radio', kind: 'wifi', on: true }), { message: { type: 'radio', kind: 'wifi', on: true } })
  assert.equal(core.relayBody({ type: 'radio', kind: 'wifi', on: false }), null)
  assert.deepEqual(core.relayBody({ type: 'radio', kind: 'bluetooth', on: false }), { message: { type: 'radio', kind: 'bluetooth', on: false } })
  assert.equal(core.relayBody({ type: 'radio', kind: 'airplane', on: true }), null)
  assert.deepEqual(core.relayBody({ type: 'avell', mode: 'Turbo' }), { message: { type: 'avell', mode: 'Turbo' } })
  assert.equal(core.relayBody({ type: 'avell', mode: 'Qualquer' }), null)
  assert.deepEqual(core.relayBody({ type: 'powerMode', mode: 'balanced' }), { message: { type: 'powerMode', mode: 'balanced' } })
  assert.equal(core.relayBody({ type: 'powerMode', mode: 'x' }), null)
  // atalhos: só bloquear
  assert.deepEqual(core.relayBody({ type: 'launch', target: 'lock' }), { message: { type: 'launch', target: 'lock' } })
  for (const target of ['settings', 'taskmgr', 'snip', 'avell', 'bluetooth']) assert.equal(core.relayBody({ type: 'launch', target }), null, target)
})

test('relayBody: som por app, Bluetooth, Docker e bateria', () => {
  assert.deepEqual(core.relayBody({ type: 'audioDefault', id: 'render:abc' }), { message: { type: 'audioDefault', id: 'render:abc' } })
  assert.deepEqual(core.relayBody({ type: 'audioApp', pid: 12, volume: 130.4, muted: 1 }), { message: { type: 'audioApp', pid: 12, volume: 100, muted: false } })
  assert.deepEqual(core.relayBody({ type: 'audioApp', pid: 12, muted: true }), { message: { type: 'audioApp', pid: 12, muted: true } })
  assert.equal(core.relayBody({ type: 'audioApp', pid: 12, volume: Number.NaN }), null)
  assert.deepEqual(core.relayBody({ type: 'btLink', id: 'bt:aa:bb', on: true }), { message: { type: 'btLink', id: 'bt:aa:bb', on: true } })
  assert.deepEqual(core.relayBody({ type: 'battery' }), { message: { type: 'battery' } })
  assert.deepEqual(core.relayBody({ type: 'dockerCheck' }), { message: { type: 'dockerCheck' } })
  assert.deepEqual(core.relayBody({ type: 'dockerAction', id: 'abc123', action: 'restart' }), { message: { type: 'dockerAction', id: 'abc123', action: 'restart' } })
  assert.equal(core.relayBody({ type: 'dockerAction', id: 'abc123', action: 'rm' }), null)
  assert.deepEqual(core.relayBody({ type: 'dockerProject', project: 'meu-app', action: 'stop' }), { message: { type: 'dockerProject', project: 'meu-app', action: 'stop' } })
  assert.equal(core.relayBody({ type: 'dockerProject', project: 'meu-app', action: 'down' }), null)
})

test('relayBody: Modo Jogo e esfriar a impressora só saem com a confirmação feita na tela', () => {
  assert.equal(core.relayBody({ type: 'gameMode', on: true }), null)
  assert.equal(core.relayBody({ type: 'gameMode', on: true }, { confirm: false }), null)
  assert.deepEqual(core.relayBody({ type: 'gameMode', on: true }, { confirm: true }), { message: { type: 'gameMode', on: true }, confirm: true })
  assert.deepEqual(core.relayBody({ type: 'gameMode', on: false }), { message: { type: 'gameMode', on: false } })
  assert.deepEqual(core.relayBody({ type: 'printerAction', action: 'refresh' }), { message: { type: 'printerAction', action: 'refresh' } })
  assert.equal(core.relayBody({ type: 'printerAction', action: 'cool' }), null)
  assert.deepEqual(core.relayBody({ type: 'printerAction', action: 'cool', confirm: true }), { message: { type: 'printerAction', action: 'cool', confirm: true }, confirm: true })
  // abrir pasta e copiar modelo ficam no PC
  assert.equal(core.relayBody({ type: 'printerAction', action: 'copyTemplate' }), null)
})

test('relayBody: vigias levam só o tipo e o booleano', () => {
  for (const type of ['deviceWatch', 'audioWatch', 'btWatch', 'dockerWatch', 'printerWatch']) {
    assert.equal(core.isWatchMessage({ type, on: true }), true, type)
    assert.deepEqual(core.relayBody({ type, on: true, extra: 'x' }), { message: { type, on: true } }, type)
    assert.deepEqual(core.relayBody({ type, on: 'sim' }), { message: { type, on: false } }, type)
  }
  assert.equal(core.isWatchMessage({ type: 'volume', value: 1 }), false)
})

test('createSlider: um pedido por intervalo e o último valor sempre sai', () => {
  const clock = { t: 1000, timers: [] }
  const tick = (ms) => {
    clock.t += ms
    for (const h of clock.timers.filter((x) => x.at <= clock.t)) {
      clock.timers = clock.timers.filter((x) => x !== h)
      h.fn()
    }
  }
  const slider = core.createSlider(
    150,
    () => clock.t,
    (fn, ms) => {
      const h = { fn, at: clock.t + ms }
      clock.timers.push(h)
      return h
    },
    (h) => {
      clock.timers = clock.timers.filter((x) => x !== h)
    },
  )
  const out = []
  const emit = (m) => out.push(m.value)
  slider.push('volume', { type: 'volume', value: 10 }, emit)
  assert.deepEqual(out, [10], 'o primeiro sai na hora')
  for (const value of [20, 30, 40]) slider.push('volume', { type: 'volume', value }, emit)
  assert.deepEqual(out, [10], 'rajada fica esperando')
  tick(149)
  assert.deepEqual(out, [10])
  tick(1)
  assert.deepEqual(out, [10, 40], 'depois do intervalo sai só o último')
  slider.push('brightness', { type: 'brightness', value: 70 }, emit)
  assert.deepEqual(out, [10, 40, 70], 'brilho e volume não se seguram um ao outro')
  // pedido pendente cancelado ao parar
  tick(200)
  slider.push('volume', { type: 'volume', value: 5 }, emit)
  slider.push('volume', { type: 'volume', value: 6 }, emit)
  slider.clear()
  tick(500)
  assert.deepEqual(out, [10, 40, 70, 5])
})

test('answersToIndexes: rótulo -> índice, múltipla separada por ", ", resposta que não bate = null', () => {
  const q = [
    { text: 'Qual?', multi: false, options: [{ label: 'A' }, { label: 'B' }] },
    { text: 'Quais?', multi: true, options: [{ label: 'X' }, { label: 'Y' }, { label: 'Z' }] },
  ]
  assert.deepEqual(logic.answersToIndexes(q, { 'Qual?': 'B', 'Quais?': 'X, Z' }), [[1], [0, 2]])
  assert.equal(logic.answersToIndexes(q, { 'Qual?': 'C', 'Quais?': 'X' }), null)
  assert.equal(logic.answersToIndexes(q, { 'Qual?': 'A' }), null)
  assert.equal(logic.answersToIndexes(q, { 'Qual?': 'A', 'Quais?': 'X, X' }), null)
})

test('installTransport: troca para o relay, assina nele e restaura', () => {
  const heard = []
  const relay = { kind: 'relay', send: (m) => heard.push(['send', m.type]), subscribe: (l) => { l({ type: 'game', on: true }); return () => {} } }
  const restore = bridge.installTransport(relay)
  bridge.send({ type: 'notchConfig' })
  bridge.onHostMessage((m) => heard.push(['host', m.type]))
  restore()
  assert.deepEqual(heard, [['send', 'notchConfig'], ['host', 'game']])
  assert.equal(heard.length, 2)
})
