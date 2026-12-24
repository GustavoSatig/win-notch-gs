// Perfis › Trocar sozinho (parte 3 de 5): limpeza do `profileAutoState`, textos do motivo e do que segura, resumo das condições e as opções de monitor e rede.
// Também confere que todo código que o host manda tem texto aqui
// Rodar (em notch2/ui): node --test tools/testes/perfis-auto.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const A = await import('../../src/lib/profile-auto.ts')
const HOST = fs.readFileSync(new URL('../../../host/profiles-auto.ps1', import.meta.url), 'utf8')

const NEVER = { game: false, monitor: null, network: null }
const DELL = { key: 'DELL|1', name: 'Dell' }
const HOME = { key: 'aaaa', name: 'Casa' }
const auto = (over = {}) => ({ ...A.NO_PROFILE_AUTO, ...over })
const item = (when = {}, fallback = false) => ({ id: 'p1', name: 'Casa', icon: 'home', layout: 'notch', fallback, when: { ...NEVER, ...when } })
const status = (reason, holding = null) => A.profileAutoStatus(auto({ reason, holding }))

test('profileAutoState: a mensagem boa passa igual', () => {
  const good = { monitors: [DELL], networks: [{ id: 'aaaa', name: 'Casa' }], reason: 'monitor', holding: null }
  assert.deepEqual(A.normalizeProfileAuto({ type: 'profileAutoState', ...good }), good)
})

test('profileAutoState: lixo vira o estado vazio, item sem id ou repetido sai', () => {
  for (const bad of [null, undefined, 5, 'x', [], {}, { monitors: {}, networks: 'x', reason: {}, holding: 3 }]) assert.deepEqual(A.normalizeProfileAuto(bad), A.NO_PROFILE_AUTO)
  const s = A.normalizeProfileAuto({ monitors: [null, { name: 'x' }, { key: 'k' }, { key: 'k', name: 'de novo' }, { key: 5 }], networks: [{ id: '' }, { id: 'n', name: 7 }], reason: '', holding: '' })
  assert.deepEqual(s, { monitors: [{ key: 'k', name: 'Monitor' }], networks: [{ id: 'n', name: 'Rede' }], reason: null, holding: null })
})

test('motivo e espera em português', () => {
  assert.equal(status('monitor'), 'Ligado sozinho: monitor externo')
  assert.equal(status('network+monitor'), 'Ligado sozinho: rede e monitor externo')
  assert.equal(status('game+network+monitor'), 'Ligado sozinho: Modo Jogo, rede e monitor externo')
  assert.equal(status('manual'), 'Ligado por você')
  assert.equal(status('fallback'), 'Ligado sozinho: nenhuma condição vale agora')
  assert.equal(status(null), '')
  assert.equal(status(null, 'panel'), 'Esperando para trocar: painel aberto')
  assert.equal(status('manual', 'panel'), 'Esperando para trocar: painel aberto')
  assert.equal(status(null, 'network'), 'Esperando saber em que rede o PC está')
})

test('código que esta interface não conhece vira o texto genérico', () => {
  assert.equal(status('hora'), 'Ligado sozinho')
  assert.equal(status('constructor'), 'Ligado sozinho')
  assert.equal(status(null, 'toString'), 'Esperando para trocar')
})

test('todo motivo de espera do host tem texto', () => {
  const body = HOST.slice(HOST.indexOf('function Test-ProfileHold'), HOST.indexOf('function Invoke-AutoSwitch'))
  const codes = [...body.matchAll(/return '(\w+)'/g)].map((m) => m[1])
  assert.ok(codes.length >= 10, codes.join())
  assert.ok(/\$hold = 'interval'/.test(HOST) && /\$holding = 'network'/.test(HOST))
  for (const code of [...codes, 'interval', 'network']) assert.notEqual(status(null, code), 'Esperando para trocar', code)
})

test('resumo da linha', () => {
  assert.equal(A.whenSummary(item()), 'Só quando você liga')
  assert.equal(A.whenSummary(item({}, true)), 'Quando nada casar')
  assert.equal(A.whenSummary(item({ game: true, monitor: 'any', network: HOME })), 'Modo Jogo + Casa + Monitor externo')
  assert.equal(A.whenSummary(item({ monitor: DELL }, true)), 'Dell, ou quando nada casar')
  assert.equal(A.whenSummary(item({ monitor: { key: 'k', name: '' }, network: { key: 'n', name: '' } })), 'Rede + Monitor')
})

test('o que volta ao host: monitor pela chave, rede guardada como keep', () => {
  assert.deepEqual(A.whenChoice(NEVER), NEVER)
  assert.deepEqual(A.whenChoice({ game: true, monitor: 'any', network: HOME }), { game: true, monitor: 'any', network: 'keep' })
  assert.deepEqual(A.whenChoice({ game: false, monitor: DELL, network: null }), { game: false, monitor: 'DELL|1', network: null })
})

const brief = (options) => options.map((o) => [o.value, o.label, o.on, o.away])
test('monitor: os ligados, o guardado desligado e nomes iguais numerados', () => {
  const two = auto({ monitors: [DELL, { key: 'DELL|2', name: 'Dell' }] })
  assert.deepEqual(brief(A.monitorOptions(NEVER, two)), [[null, 'Nenhum', true, false], ['any', 'Qualquer externo', false, false], ['DELL|1', 'Dell', false, false], ['DELL|2', 'Dell 2', false, false]])
  assert.deepEqual(brief(A.monitorOptions({ ...NEVER, monitor: DELL }, auto())).at(-1), ['DELL|1', 'Dell', true, true])
  assert.equal(A.monitorOptions({ ...NEVER, monitor: DELL }, two).filter((o) => o.on).length, 1)
  assert.deepEqual(A.monitorOptions({ ...NEVER, monitor: 'any' }, two).filter((o) => o.on).map((o) => o.value), ['any'])
})

test('rede: as de agora e a guardada, sem repetir', () => {
  const now = auto({ networks: [{ id: 'AAAA', name: 'Casa' }, { id: 'bbbb', name: 'Cabo' }] })
  assert.deepEqual(brief(A.networkOptions(NEVER, auto())), [[null, 'Nenhuma', true, false]])
  assert.deepEqual(brief(A.networkOptions({ ...NEVER, network: HOME }, now)), [[null, 'Nenhuma', false, false], ['keep', 'Casa', true, false], ['bbbb', 'Cabo', false, false]])
  assert.deepEqual(brief(A.networkOptions({ ...NEVER, network: HOME }, auto({ networks: [{ id: 'bbbb', name: 'Cabo' }] }))).at(-1), ['keep', 'Casa', true, true])
})
