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
  // a fila: o aviso do hook Stop fica no PC; colar e usar mexem na área de transferência e nas janelas do PC
  assert.equal(remote.MIRROR_KIND.queue, 'mirror')
  assert.equal(remote.MIRROR_KIND.queueSent, 'skip')
  assert.equal(remote.RELAY_KIND.queuePaste, 'drop')
  assert.equal(remote.RELAY_KIND.queueUse, 'drop')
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

test('relayBody: fila de prompts (adicionar, tirar, subir, destino) com os campos exatos e as mesmas regras da ponte', () => {
  assert.deepEqual(core.relayBody({ type: 'queue' }), { message: { type: 'queue' } })
  // texto com quebra de linha passa; \r\n vira \n; session vazio = qualquer sessão; campo extra some
  assert.deepEqual(core.relayBody({ type: 'queueAdd', text: 'linha 1\nlinha 2\tok', session: '', extra: 1 }), { message: { type: 'queueAdd', text: 'linha 1\nlinha 2\tok', session: '' } })
  assert.deepEqual(core.relayBody({ type: 'queueAdd', text: 'a\r\nb\rc', session: 'abc-123_X' }), { message: { type: 'queueAdd', text: 'a\nb\nc', session: 'abc-123_X' } })
  assert.deepEqual(core.relayBody({ type: 'queueAdd', text: 'x'.repeat(2000), session: 'a'.repeat(64) }), { message: { type: 'queueAdd', text: 'x'.repeat(2000), session: 'a'.repeat(64) } })
  // recusados
  for (const text of ['x'.repeat(2001), 'a\u0007b', 'a\u0000b', 'a\u007fb', '   \n\t ', '', 5, null, undefined]) assert.equal(core.relayBody({ type: 'queueAdd', text, session: '' }), null, String(text).slice(0, 12))
  for (const session of ['a/b', 'a'.repeat(65), 'a b', 'a\nb', 'é', 7, null, undefined]) assert.equal(core.relayBody({ type: 'queueAdd', text: 'ok', session }), null, String(session).slice(0, 12))
  for (const type of ['queueRemove', 'queueUp']) {
    assert.deepEqual(core.relayBody({ type, id: 'a1b2c3d4e5f6', extra: 1 }), { message: { type, id: 'a1b2c3d4e5f6' } }, type)
    for (const id of ['', 'a'.repeat(65), 'a/b', 'a\nb', 3, null, undefined]) assert.equal(core.relayBody({ type, id }), null, `${type} ${String(id).slice(0, 8)}`)
  }
  assert.deepEqual(core.relayBody({ type: 'queueTarget', id: 'a1b2c3d4e5f6', session: '' }), { message: { type: 'queueTarget', id: 'a1b2c3d4e5f6', session: '' } })
  assert.deepEqual(core.relayBody({ type: 'queueTarget', id: 'a1b2c3d4e5f6', session: 'sessao-1' }), { message: { type: 'queueTarget', id: 'a1b2c3d4e5f6', session: 'sessao-1' } })
  assert.equal(core.relayBody({ type: 'queueTarget', id: '', session: 'x' }), null)
  assert.equal(core.relayBody({ type: 'queueTarget', id: 'a1b2c3d4e5f6', session: 'a/b' }), null)
  assert.equal(core.relayBody({ type: 'queueTarget', id: 'a1b2c3d4e5f6' }), null)
  // colar e usar nunca saem do celular (área de transferência e janelas do PC)
  assert.equal(core.relayBody({ type: 'queuePaste', session: '' }), null)
  assert.equal(core.relayBody({ type: 'queueUse', id: 'a1b2c3d4e5f6', project: 'x' }), null)
})

test('relayBody da fila = regras da ponte (relay.js): o que um lado recusa o outro recusa', () => {
  const samples = [
    { type: 'queueAdd', text: 'oi', session: '' },
    { type: 'queueAdd', text: 'x'.repeat(2001), session: '' },
    { type: 'queueAdd', text: 'a\u0001b', session: '' },
    { type: 'queueAdd', text: '  ', session: '' },
    { type: 'queueAdd', text: 'oi', session: 'a/b' },
    { type: 'queueAdd', text: 'oi' },
    { type: 'queueRemove', id: 'abc' },
    { type: 'queueRemove', id: '' },
    { type: 'queueUp', id: 'a b' },
    { type: 'queueTarget', id: 'abc', session: 'def' },
    { type: 'queueTarget', id: 'abc', session: 'd e' },
    { type: 'queueTarget', id: 'abc', session: 1 },
  ]
  for (const message of samples) {
    const ts = core.relayBody(message)
    const bridgeSide = RULES[message.type].build(message)
    assert.equal(ts === null, bridgeSide === null, JSON.stringify(message).slice(0, 60))
    if (ts) assert.deepEqual(ts.message, bridgeSide)
  }
  for (const type of ['queue', 'queueAdd', 'queueRemove', 'queueUp', 'queueTarget']) assert.equal(RULES[type].light, true, `${type} vale no Modo Jogo`)
})

test('parseMirror mantém a fila (mirror) e descarta o aviso queueSent (skip)', () => {
  const parsed = core.parseMirror({ seq: 1, epoch: 'aaaaaaaaaaaaaaaa', reset: false, msgs: [{ type: 'queue', items: [{ id: 'a', text: 'x', session: '' }] }, { type: 'queueSent', id: 'a', session: '', text: 'segredo' }] })
  assert.deepEqual(parsed.msgs.map((m) => m.type), ['queue'])
})

test('countWithText: o campo do celular só limpa quando sobe a contagem de itens com aquele texto', async () => {
  const queue = await import('../../src/lib/queue.ts')
  const item = (id, text) => ({ id, text, session: '' })
  const items = [item('a', 'rodar testes'), item('b', 'outro'), item('c', 'rodar testes')]
  assert.equal(queue.countWithText(items, 'rodar testes'), 2, 'texto repetido conta todos')
  assert.equal(queue.countWithText(items, '  rodar testes \r\n'), 2, 'o host tira os espaços das pontas')
  assert.equal(queue.countWithText(items, 'nada'), 0)
  assert.equal(queue.countWithText(items, '   '), 0)
  // a ponte corta em 1000: o item volta cortado e ainda conta
  const long = 'z'.repeat(1500)
  assert.equal(queue.countWithText([item('d', 'z'.repeat(1000))], long), 1)
  // antes de enviar havia 2; com o terceiro de volta, sobe para 3 = confirmou; sem ele continua 2 = ainda não chegou
  const before = queue.countWithText(items, 'rodar testes')
  assert.equal(queue.countWithText([...items, item('e', 'rodar testes')], 'rodar testes') > before, true)
  assert.equal(queue.countWithText(items, 'rodar testes') > before, false)
})

test('parseQueueItems: a lista do host se defende do formato ({} do PowerShell, item torto, sessão ausente)', async () => {
  const queue = await import('../../src/lib/queue.ts')
  assert.deepEqual(queue.parseQueueItems({}), [])
  assert.deepEqual(queue.parseQueueItems(null), [])
  assert.deepEqual(queue.parseQueueItems([{ id: 'a', text: 'x' }, { id: 1, text: 'y' }, { id: 'b', text: 5 }, null, 'z', { id: 'c', text: 'w', session: 's' }]), [
    { id: 'a', text: 'x', session: '' },
    { id: 'c', text: 'w', session: 's' },
  ])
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

// ---------- Ajustes do notch pelo celular (notchConfigPatch) ----------
const rs = await import('../../src/lib/remote-settings.ts')
const settingsLib = await import('../../src/lib/settings.ts')
const phoneSettingsSource = fs.readFileSync(new URL('../../../host/phone-settings.ps1', import.meta.url), 'utf8')
const relaySource = fs.readFileSync(new URL('../../../phone/relay.js', import.meta.url), 'utf8')
const listOf = (text, re) => re.exec(text)[1].match(/'(\w+)'/g).map((s) => s.slice(1, -1))

test('notchConfigPatch: as listas de chaves (TS, ponte, host) são iguais e o tipo está nas três listas de relay', () => {
  const ts = [...rs.PHONE_SETTINGS_KEYS]
  assert.deepEqual(listOf(relaySource, /const SETTINGS_KEYS = \[([^\]]*)\]/), ts)
  assert.deepEqual(listOf(phoneSettingsSource, /\$PHONE_SETTINGS_KEYS\s*=\s*@\(([^)]*)\)/), ts)
  assert.equal(remote.RELAY_KIND.notchConfigPatch, 'relay')
  assert.ok(RULES.notchConfigPatch)
  assert.equal(RULES.notchConfigPatch.light, false, 'não vale no Modo Jogo')
  assert.ok(/'notchConfigPatch'\s*\{/.test(hostSource))
  assert.equal(core.isWatchMessage({ type: 'notchConfigPatch', patch: { thin: true } }), false)
  // módulos: a ponte e o host deixam de fora chat e work
  assert.deepEqual(listOf(phoneSettingsSource, /\$PHONE_SETTINGS_MODULES_OUT\s*=\s*@\(([^)]*)\)/), ['chat', 'work'])
  assert.deepEqual(listOf(relaySource, /const SETTINGS_MODULES = \[([^\]]*)\]/), settingsLib.MODULE_IDS.filter((m) => m !== 'chat' && m !== 'work'))
})

const body = (patch, options) => core.relayBody({ type: 'notchConfigPatch', patch }, options)
const fromJson = (text) => JSON.parse(text)

test('relayBody do notchConfigPatch: o que vale', () => {
  assert.deepEqual(body({ thin: true }), { message: { type: 'notchConfigPatch', patch: { thin: true } } })
  assert.deepEqual(body({ size: 'G' }).message.patch, { size: 'G' })
  assert.deepEqual(body({ modules: { docker: false } }).message.patch, { modules: { docker: false } })
  assert.deepEqual(body({ layout: 'dock' }, { confirm: true }), { message: { type: 'notchConfigPatch', patch: { layout: 'dock' } }, confirm: true })
  assert.deepEqual(body({ layout: 'both' }, { confirm: true }), { message: { type: 'notchConfigPatch', patch: { layout: 'both' } }, confirm: true }, 'Os dois (both) com a confirmação')
  assert.equal(body({ layout: 'both' }), null, 'Os dois sem a confirmação')
  for (const layout of ['ambos', 'Both', 'janela', 1, null, undefined]) assert.equal(body({ layout }, { confirm: true }), null, `layout ${String(layout)}`)
  assert.deepEqual(body({ usageAlerts: { on: true, levels: [90] } }).message.patch, { usageAlerts: { on: true, levels: [90] } })
})

test('relayBody do notchConfigPatch: o que nunca sai', () => {
  const nulls = [{}, { phone: { mirror: true } }, { api: {} }, { Phone: {} }, fromJson('{"__proto__":{"x":1}}'), { modules: { chat: false } }, { modules: { work: false } }, { layout: 'dock' },
    { variant: { notch: 'neko' } }, { focusMinutes: 30 }, { thin: 'sim' }, { usageAlerts: { on: true, levels: [60] } }, { usageAlerts: { on: true, levels: [90, 90] } },
    { thin: true, dock: {} }, { size: 'X' }, { closed: { foo: true } }, { neko: { lixo: 1 } }, { style: { lixo: 1 } }, 'x', null, [1]]
  for (const patch of nulls) {
    assert.equal(body(patch), null, JSON.stringify(patch))
    if (!(patch && patch.layout)) assert.equal(RULES.notchConfigPatch.build({ patch }), null, `ponte: ${JSON.stringify(patch)}`) // layout: a ponte recusa pela confirmação (needsConfirm)
  }
  assert.equal(core.relayBody({ type: 'notchConfigSave', size: 'G' }), null, 'o salvar inteiro do PC continua drop')
})

test('notchConfigPatch: TS e ponte aceitam e recusam os mesmos patches', () => {
  const samples = [{ thin: true }, { size: 'P' }, { size: 'p' }, { openPanel: 'click' }, { openPanel: 'x' }, { focusMinutes: 50 }, { sound: false }, { meetingAlerts: true }, { autoQueue: false },
    { variant: { notch: 'strip', dock: 'full' } }, { variant: { notch: 'strip', dock: 'neko', x: 1 } }, { closed: { time: false, fps: true } }, { closed: { time: 1 } },
    { modules: { claude: false, printer: true } }, { modules: { ia: false } }, { usageAlerts: { on: false, levels: [] } }, { usageAlerts: { on: true, levels: [50, 75, 90, 95] } },
    { neko: { glow: 0.5, moods: {} } }, { neko: { glow: 1, extra: 1 } }, { style: { limitOnEdge: true } }, { style: { notch: {}, dockSameAsNotch: false } },
    { thin: true, size: 'G', sound: true }]
  for (const patch of samples) {
    const ts = body(patch)
    const bridgeSide = RULES.notchConfigPatch.build({ patch })
    assert.equal(ts === null, bridgeSide === null, JSON.stringify(patch))
    if (ts) assert.deepEqual(ts.message, bridgeSide, JSON.stringify(patch))
  }
  // a ponte só pede a confirmação quando há layout
  assert.equal(RULES.notchConfigPatch.needsConfirm({ patch: { layout: 'dock' } }), true)
  assert.equal(RULES.notchConfigPatch.needsConfirm({ patch: { layout: 'both' } }), true)
  for (const layout of ['notch', 'dock', 'both']) assert.deepEqual(RULES.notchConfigPatch.build({ patch: { layout } }), { type: 'notchConfigPatch', patch: { layout } }, `ponte aceita ${layout}`)
  for (const layout of ['ambos', 'Both', 'x', 1]) assert.equal(RULES.notchConfigPatch.build({ patch: { layout } }), null, `ponte recusa ${layout}`)
  assert.equal(RULES.notchConfigPatch.needsConfirm({ patch: { thin: true } }), false)
  // objeto novo: não devolve o mesmo objeto que veio
  const input = { neko: { glow: 1 } }
  assert.notEqual(RULES.notchConfigPatch.build({ patch: input }).patch.neko, input.neko)
})

test('settingsPatch: só o que mudou, só das chaves da lista, sem chat e work', () => {
  const base = settingsLib.normalizeSettings({})
  const other = (edit) => ({ ...base, ...edit })
  assert.equal(rs.settingsPatch(base, base), null)
  assert.deepEqual(rs.settingsPatch(base, other({ phone: { ...base.phone, mirror: !base.phone.mirror }, size: 'G' })), { size: 'G' }, 'phone fora; size dentro')
  assert.equal(rs.settingsPatch(base, other({ phone: { ...base.phone, mirror: !base.phone.mirror } })), null)
  assert.equal(rs.settingsPatch(base, other({ modules: { ...base.modules, chat: !base.modules.chat } })), null, 'chat não sai')
  assert.equal(rs.settingsPatch(base, other({ modules: { ...base.modules, work: !base.modules.work } })), null, 'work não sai')
  assert.deepEqual(rs.settingsPatch(base, other({ modules: { ...base.modules, docker: !base.modules.docker, chat: !base.modules.chat } })), { modules: { docker: !base.modules.docker } })
  assert.deepEqual(rs.settingsPatch(base, other({ closed: { ...base.closed, time: !base.closed.time } })), { closed: { time: !base.closed.time } })
  assert.deepEqual(rs.settingsPatch(base, other({ thin: !base.thin, sound: !base.sound })), { sound: !base.sound, thin: !base.thin })
  assert.equal(rs.settingsPatch(base, other({ keyOsd: !base.keyOsd, hideTaskbar: { notch: true, dock: true }, usageAutoRefresh: !base.usageAutoRefresh })), null, 'o que nunca sai do PC não vira patch')
})

test('mergePatch junta rajadas e applyPatch não altera o original', () => {
  const merged = rs.mergePatch(rs.mergePatch(null, { size: 'G', modules: { docker: false } }), { size: 'P', modules: { claude: false }, thin: true })
  assert.deepEqual(merged, { size: 'P', modules: { docker: false, claude: false }, thin: true })
  const base = settingsLib.normalizeSettings({})
  const frozen = JSON.stringify(base)
  const applied = rs.applyPatch(base, { size: 'G', modules: { docker: false }, closed: { time: false } })
  assert.equal(JSON.stringify(base), frozen, 'original intacto')
  assert.equal(applied.size, 'G')
  assert.equal(applied.modules.docker, false)
  assert.equal(applied.modules.claude, base.modules.claude)
  assert.equal(applied.closed.time, false)
  assert.equal(rs.applyPatch(base, null), base)
})

test('telas do bloco "Notch do PC": sete, com título e detalhe, e os patches das telas novas passam no validador', () => {
  assert.deepEqual(rs.PAGES, ['general', 'look', 'closed', 'style', 'neko', 'claude', 'modules'])
  for (const p of rs.PAGES) assert.ok(rs.PAGE_TITLE[p] && rs.PAGE_DETAIL[p], `título e detalhe de ${p}`)
  const base = settingsLib.normalizeSettings({})
  // Indicadores: só o item que mudou
  assert.deepEqual(rs.sanitizePatch({ closed: { time: false } }, false), { closed: { time: false } })
  assert.equal(rs.sanitizePatch({ closed: { time: 'não' } }, false), null)
  // Estilo e Neko saem inteiros e passam no raso; chave estranha recusa
  assert.deepEqual(rs.sanitizePatch({ style: base.style }, false), { style: base.style })
  assert.equal(rs.sanitizePatch({ style: { ...base.style, extra: 1 } }, false), null)
  assert.deepEqual(rs.sanitizePatch({ neko: { ...base.neko, species: 'raposa' } }, false).neko.species, 'raposa')
  assert.equal(rs.sanitizePatch({ neko: { ...base.neko, hack: 1 } }, false), null)
  // a camada que mostra o valor na hora cobre as três chaves novas
  const shown = rs.applyPatch(base, { closed: { fps: false }, style: { ...base.style, limitOnEdge: false }, neko: { ...base.neko, gestures: 'none' } })
  assert.equal(shown.closed.fps, false)
  assert.equal(shown.style.limitOnEdge, false)
  assert.equal(shown.neko.gestures, 'none')
  assert.equal(base.style.limitOnEdge, true, 'original intacto')
})

test('layoutChoices: Os dois só com a capacidade dockWindow (ou já ligado)', () => {
  const values = (current, caps) => rs.layoutChoices(current, caps).map((c) => c.value)
  assert.deepEqual(values('notch', { dock: true, dockWindow: false }), ['notch', 'dock'])
  assert.deepEqual(values('notch', { dock: true, dockWindow: true }), ['notch', 'dock', 'both'])
  assert.deepEqual(values('notch', { dock: false, dockWindow: false }), ['notch'])
  assert.deepEqual(values('dock', { dock: false, dockWindow: false }), ['notch', 'dock'], 'já no dock: a opção não some')
  assert.deepEqual(values('both', { dock: false, dockWindow: false }), ['notch', 'both'], 'já nos dois: a opção não some')
  assert.deepEqual(rs.layoutChoices('notch', { dock: true, dockWindow: true }).map((c) => c.label), ['Notch', 'Dock', 'Os dois'])
})
