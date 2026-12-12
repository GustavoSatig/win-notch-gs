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
const { RULES } = require('../../../phone/relay.js')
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
  const cases = [...hostSource.slice(hostSource.indexOf('function ConvertTo-PhoneUiMessage'), hostSource.indexOf('function Invoke-PhoneUiPass')).matchAll(/^\s+'(\w+)'\s*\{/gm)].map((m) => m[1]).sort()
  assert.deepEqual(cases, relay)
})

test('os records cobrem todo tipo do contrato (e só ele)', () => {
  assert.deepEqual(Object.keys(remote.MIRROR_KIND).sort(), typesOf(hostPart))
  assert.deepEqual(Object.keys(remote.RELAY_KIND).sort(), typesOf(uiPart))
})

test('nada perigoso vai nem volta: texto de notificação, senha do hotspot, pareamento, permissão', () => {
  for (const t of ['notifFeed', 'hotspotPassword', 'phone', 'work', 'fileResults', 'tray', 'dock', 'about', 'chatStream', 'agenda', 'audioPeaks', 'windows', 'appList']) assert.equal(remote.MIRROR_KIND[t], 'skip', t)
  for (const t of ['permission', 'ready', 'bounds', 'panel', 'keyboard', 'sound', 'focus', 'mediaFocus', 'launch', 'phonePair', 'phoneForget', 'chatSend', 'notchConfigSave']) assert.equal(remote.RELAY_KIND[t], 'drop', t)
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

test('relayBody: só media e notchConfig, só os campos conhecidos', () => {
  assert.deepEqual(core.relayBody({ type: 'media', id: 'a', action: 'next' }), { message: { type: 'media', id: 'a', action: 'next' } })
  assert.deepEqual(core.relayBody({ type: 'notchConfig' }), { message: { type: 'notchConfig' } })
  for (const m of [{ type: 'permission', id: 'x', decision: 'permitir' }, { type: 'volume', value: 10 }, { type: 'usageStatus' }, { type: 'bounds', x: 0, y: 0, w: 1, h: 1 }, { type: 'launch', target: 'lock' }]) assert.equal(core.relayBody(m), null, m.type)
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
