// Impressora 3D (lib/printer.ts): mensagem do host, textos, ponto do botão, aviso na tela e configuração do módulo
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const P = await import('../../src/lib/printer.ts')
const { normalizeSettings } = await import('../../src/lib/settings.ts')
const { buildDayContext, formatDayContext } = await import('../../src/lib/day-context.ts')

const base = (o = {}) => ({ ...P.EMPTY_PRINTER, status: 'ok', phase: 'operational', ...o })
const NOW = Date.parse('2026-12-10T15:00:00Z')

test('mensagem do host: lixo vira o estado vazio e valores inválidos viram null', () => {
  assert.deepEqual(P.parsePrinterMessage(null), P.EMPTY_PRINTER)
  assert.deepEqual(P.parsePrinterMessage('x'), P.EMPTY_PRINTER)
  const s = P.parsePrinterMessage({ status: 'maluco', phase: 'voando', progress: Number.NaN, timeLeft: 'x', tool: { actual: Infinity, target: '210' }, hotMinutes: -3, hasKey: 'sim' })
  assert.equal(s.status, 'unreachable')
  assert.equal(s.phase, null)
  assert.equal(s.progress, null)
  assert.equal(s.timeLeft, null)
  assert.deepEqual(s.tool, { actual: null, target: null })
  assert.equal(s.hotMinutes, 1)
  assert.equal(s.hasKey, false)
  assert.equal(P.parsePrinterMessage({ progress: 140 }).progress, 100)
})

test('mensagem do host: campos válidos passam e a chave nunca existe no estado', () => {
  const s = P.parsePrinterMessage({ status: 'ok', phase: 'printing', progress: 42.5, timeLeft: 3720, hasKey: true, apiKey: 'SEGREDO', tool: { actual: 209.8, target: 210 }, notice: { id: 'finished:x', kind: 'finished', at: '2026-12-10T14:59:00Z', printTime: 100 } })
  assert.equal(s.status, 'ok')
  assert.equal(s.progress, 42.5)
  assert.equal(s.hasKey, true)
  assert.equal(s.notice.kind, 'finished')
  assert.equal(JSON.stringify(s).includes('SEGREDO'), false)
  assert.equal(P.parsePrinterMessage({ notice: { id: 'a', kind: 'outro', at: 'x' } }).notice, null)
  assert.equal(P.parsePrinterMessage({ action: { kind: 'cool', state: 'xx' } }).action.state, 'error')
})

test('estado em português', () => {
  assert.equal(P.phaseLabel(null, null), 'Desconectada')
  assert.equal(P.phaseLabel('operational', 'Operational'), 'Pronta')
  assert.equal(P.phaseLabel('printing', 'Printing'), 'Imprimindo')
  assert.equal(P.phaseLabel('paused', 'Paused'), 'Pausada')
  assert.equal(P.phaseLabel('printing', 'Pausing'), 'Pausando')
  assert.equal(P.phaseLabel('other', 'Starting'), 'Starting')
  assert.equal(P.phaseLabel('other', null), 'Em outro estado')
})

test('duração', () => {
  assert.equal(P.formatDuration(0), 'menos de 1 min')
  assert.equal(P.formatDuration(59), 'menos de 1 min')
  assert.equal(P.formatDuration(60), '1 min')
  assert.equal(P.formatDuration(3720), '1 h 02 min')
  assert.equal(P.formatDuration(null), '–')
  assert.equal(P.formatDuration(-5), '–')
})

test('temperatura', () => {
  assert.equal(P.formatTemp({ actual: 209.8, target: 210 }), '209,8° → 210°')
  assert.equal(P.formatTemp({ actual: 24.1, target: 0 }), '24,1°')
  assert.equal(P.formatTemp({ actual: 24.1, target: null }), '24,1°')
  assert.equal(P.formatTemp({ actual: null, target: 210 }), '–')
})

test('idade da leitura e minutos aquecida', () => {
  assert.equal(P.formatAge(null, NOW), 'sem leitura')
  assert.equal(P.formatAge('lixo', NOW), 'sem leitura')
  assert.equal(P.formatAge(new Date(NOW - 1000).toISOString(), NOW), 'agora')
  assert.equal(P.formatAge(new Date(NOW - 12_000).toISOString(), NOW), 'há 12 s')
  assert.equal(P.formatAge(new Date(NOW - 120_000).toISOString(), NOW), 'há 2 min')
  assert.equal(P.formatAge(new Date(NOW - 3_700_000).toISOString(), NOW), 'há 1 h')
  assert.equal(P.hotMinutes(null, NOW), null)
  assert.equal(P.hotMinutes(new Date(NOW - 15 * 60_000 - 5000).toISOString(), NOW), 15)
  assert.equal(P.hotMinutes(new Date(NOW + 60_000).toISOString(), NOW), 0)
})

test('esfriar só aparece com a impressora respondendo, sem imprimir e com algum alvo ligado', () => {
  assert.equal(P.canCool(base({ phase: 'printing', tool: { actual: 200, target: 210 } })), false)
  assert.equal(P.canCool(base({ phase: 'paused', tool: { actual: 200, target: 210 } })), true)
  assert.equal(P.canCool(base({ bed: { actual: 50, target: 60 } })), true)
  assert.equal(P.canCool(base({ tool: { actual: 30, target: 0 }, bed: { actual: 24, target: 0 } })), false)
  assert.equal(P.canCool(base({ status: 'disconnected', phase: null, tool: { actual: 200, target: 210 } })), false)
})

test('ponto do botão', () => {
  assert.equal(P.printerDot(base()), null)
  assert.equal(P.printerDot(base({ status: 'unconfigured' })), null)
  assert.equal(P.printerDot(base({ status: 'auth' })).label, 'chave recusada')
  assert.equal(P.printerDot(base({ phase: 'error' })).label, 'com erro')
  assert.equal(P.printerDot(base({ phase: 'printing' })).label, 'imprimindo')
  assert.equal(P.printerDot(base({ phase: 'paused' })).label, 'pausada')
  assert.equal(P.printerDot(base({ hotSince: '2026-12-10T14:40:00Z' })).label, 'aquecida e parada')
  assert.equal(P.printerDot(base({ phase: 'printing' })).color, '#60A5FA')
})

test('textos do aviso', () => {
  const hot = { id: 'hotIdle:x', kind: 'hotIdle', at: '2026-12-10T14:55:00Z', paused: false, minutes: 15, printTime: null, tool: 210, bed: 60 }
  assert.equal(P.noticeTitle(hot, 'Ender'), 'Ender aquecida e parada há 15 min')
  assert.equal(P.noticeTitle({ ...hot, paused: true }, 'Ender'), 'Ender pausada e aquecida há 15 min')
  assert.equal(P.noticeText(hot), 'bico 210° · mesa 60°')
  assert.equal(P.noticeText({ ...hot, tool: 0 }), 'mesa 60°')
  const done = { ...hot, kind: 'finished', printTime: 8040 }
  assert.equal(P.noticeTitle(done, 'Ender'), 'Ender: impressão terminou')
  assert.equal(P.noticeText(done), 'em 2 h 14 min')
})

test('o aviso só aparece na tela se for recente e fora do Modo Jogo', () => {
  const n = (min) => ({ id: 'a', kind: 'hotIdle', at: new Date(NOW - min * 60_000).toISOString(), paused: false, minutes: 15, printTime: null, tool: 210, bed: 0 })
  assert.equal(P.shouldPeek(n(1), NOW, false), true)
  assert.equal(P.shouldPeek(n(11), NOW, false), false)
  assert.equal(P.shouldPeek(n(1), NOW, true), false)
  assert.equal(P.shouldPeek(null, NOW, false), false)
})

test('avisos já vistos: guarda os últimos 20, sem repetir', () => {
  let ids = []
  for (let i = 0; i < 21; i++) ids = P.rememberSeen(ids, 'id' + i)
  assert.equal(ids.length, 20)
  assert.equal(ids[0], 'id1')
  assert.deepEqual(P.rememberSeen(['a', 'b'], 'a'), ['b', 'a'])
})

test('configuração do módulo: ligado por padrão; valor estranho volta ao padrão; desligado vale', () => {
  assert.equal(normalizeSettings({}).modules.printer, true)
  assert.equal(normalizeSettings({ modules: { printer: 'x' } }).modules.printer, true)
  assert.equal(normalizeSettings({ modules: { printer: false } }).modules.printer, false)
})

test('contexto do dia do chat reconhece a Impressora como origem do aviso', () => {
  const NOW_D = new Date(2026, 11, 8, 14, 5)
  const n = { id: 'p1', source: 'printer', priority: 'normal', title: 'Ender aquecida e parada há 15 min', text: 'bico 210°', actions: [], at: NOW_D.getTime() }
  const t = formatDayContext(buildDayContext({ now: NOW_D, between: null, notices: [n], sessions: [], usage: null }, { agenda: false, notices: true, sessions: false, usage: false }))
  assert.match(t, /Impressora/)
})
