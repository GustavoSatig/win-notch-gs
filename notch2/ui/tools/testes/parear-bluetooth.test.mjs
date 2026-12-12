// Bluetooth › Parear aparelho novo: regras da interface (etapas, textos, sinal), a capacidade btPair e o contrato com o host
// (os valores que o C# e o .ps1 mandam têm que existir nos tipos e textos da interface)
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = (...p) => fs.readFileSync(path.join(HERE, '..', '..', '..', ...p), 'utf8')

const pair = await import('../../src/lib/bluetooth-pair.ts')
const { pairActive, needsSettings, signalBars, pairName, pairStageText, PAIR_REASON_TEXT, PAIR_DONE_HOLD_MS } = pair
const { BT_KIND_LABEL } = await import('../../src/lib/bluetooth.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

const STAGES = ['pairing', 'confirmPin', 'showPin', 'paired', 'failed']
const REASONS = ['timeout', 'rejected', 'needsPin', 'notReady', 'failed']

test('etapas: pareando, confirmar e mostrar PIN estão em andamento; pareado e falha não', () => {
  assert.deepEqual(STAGES.filter(pairActive), ['pairing', 'confirmPin', 'showPin'])
})

test('só needsPin manda para as Configurações', () => {
  assert.deepEqual(REASONS.filter(needsSettings), ['needsPin'])
  assert.equal(needsSettings(null), false)
})

test('toda falha tem mensagem em português; needsPin cita as Configurações', () => {
  assert.deepEqual(Object.keys(PAIR_REASON_TEXT).sort(), [...REASONS].sort())
  for (const reason of REASONS) assert.ok(PAIR_REASON_TEXT[reason].length > 10, reason)
  assert.match(PAIR_REASON_TEXT.needsPin, /PIN digitado/)
  assert.match(PAIR_REASON_TEXT.needsPin, /Configurações/)
  assert.match(PAIR_REASON_TEXT.notReady, /modo de pareamento/)
})

test('barras de sinal: sem informação não desenha; 1 a 4 pelos limites', () => {
  assert.equal(signalBars(null), 0)
  assert.deepEqual([0, 10, 20, 29].map(signalBars), [1, 1, 1, 1])
  assert.deepEqual([30, 40, 54].map(signalBars), [2, 2, 2])
  assert.deepEqual([55, 70, 79].map(signalBars), [3, 3, 3])
  assert.deepEqual([80, 90, 100].map(signalBars), [4, 4, 4])
})

test('nome do aparelho em pareamento vem da lista; sem ele, um nome neutro', () => {
  const devices = [{ id: 'n1', name: 'Fone A', kind: 'headset', le: false, signal: 70 }, { id: 'n2', name: 'Mouse B', kind: 'mouse', le: true, signal: null }]
  assert.equal(pairName(devices, 'n2'), 'Mouse B')
  assert.equal(pairName(devices, 'n9'), 'o aparelho')
  assert.equal(pairName([], 'n1'), 'o aparelho')
})

test('textos de cada etapa: o nome entra onde faz sentido e o PIN tem instrução', () => {
  assert.equal(pairStageText('pairing', 'Fone A').title, 'Pareando com Fone A…')
  assert.match(pairStageText('pairing', 'Fone A').hint, /modo de pareamento/)
  assert.match(pairStageText('confirmPin', 'Celular X').title, /PIN confere/)
  assert.match(pairStageText('confirmPin', 'Celular X').hint, /Celular X/)
  assert.match(pairStageText('showPin', 'Teclado K').title, /Digite este PIN/)
  assert.match(pairStageText('showPin', 'Teclado K').hint, /Enter/)
  assert.equal(pairStageText('paired', 'Fone A').title, 'Fone A pareado')
  assert.equal(pairStageText('failed', 'Fone A').title, 'Não deu para parear Fone A')
  for (const stage of STAGES) assert.ok(pairStageText(stage, 'X').title.length > 0, stage)
})

test('o "pareado" fica um instante na tela antes de voltar à lista', () => {
  assert.ok(PAIR_DONE_HOLD_MS >= 1500 && PAIR_DONE_HOLD_MS <= 5000)
})

test('capacidade btPair: ausente vale sim (host antigo); falsa esconde o botão', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'btPair'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { btPair: false } }, 'btPair'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { btPair: true } }, 'btPair'), true)
})

// ----- contrato com o host: o que o C# e o .ps1 mandam tem que caber nos tipos e textos daqui -----

test('contrato: as etapas do C# são as da interface', () => {
  const cs = read('host', 'winrt', 'bluetooth-pair.cs')
  const stages = new Set([...cs.matchAll(/stage = "(\w+)"/g)].map((m) => m[1]))
  stages.add('paired'); stages.add('failed') // o Finish escolhe entre os dois por stage = r == null ? "paired" : "failed"
  assert.ok(cs.includes('stage = r == null ? "paired" : "failed"'))
  assert.deepEqual([...stages].sort(), [...STAGES].sort())
})

test('contrato: os motivos do C# são os da interface', () => {
  const cs = read('host', 'winrt', 'bluetooth-pair.cs')
  const body = cs.slice(cs.indexOf('public static string Reason('), cs.indexOf('/// <summary>Busca e pareamento'))
  const reasons = new Set([...body.matchAll(/return "(\w+)"/g)].map((m) => m[1]))
  assert.deepEqual([...reasons].sort(), [...REASONS].sort())
})

test('contrato: os tipos de aparelho do C# existem na interface', () => {
  const cs = read('host', 'winrt', 'bluetooth-pair.cs')
  const body = cs.slice(cs.indexOf('static string FromCod('), cs.indexOf('/// <summary>RSSI'))
  const kinds = new Set([...body.matchAll(/return "(\w+)"/g)].map((m) => m[1]))
  for (const kind of kinds) assert.ok(kind in BT_KIND_LABEL, kind)
  assert.ok(kinds.has('other'))
})

test('contrato: o .ps1 trata as 4 mensagens da interface e manda as 2 do host', () => {
  const ps = read('host', 'bluetooth-pair.ps1')
  for (const type of ['btScan', 'btPair', 'btPairAnswer', 'btPairCancel']) assert.ok(ps.includes(`'${type}'`), type)
  assert.ok(ps.includes("type = 'btFound'"))
  assert.ok(ps.includes("type = 'btPairState'"))
  const messages = read('ui', 'src', 'contracts', 'messages.ts')
  for (const type of ['btScan', 'btPair', 'btPairAnswer', 'btPairCancel', 'btFound', 'btPairState']) assert.ok(messages.includes(`type: '${type}'`), type)
})

test('contrato: as mensagens de parear pertencem ao módulo de acessórios (host Windows)', () => {
  const modules = read('host', 'modules.ps1')
  for (const type of ['btScan', 'btPair', 'btPairAnswer', 'btPairCancel']) assert.ok(new RegExp(`${type} = 'acessorios'`).test(modules), type)
})

test('contrato: o Linux não pareia pelo notch (btPair falso) e o Windows detecta', () => {
  assert.match(read('linux', 'capabilities.js'), /btPair: false/)
  assert.match(read('host', 'capabilities.ps1'), /btPair\s+= \{/)
})
