// Previsão da cota do Claude (lib/usage-forecast.ts + textos e applyForecast em lib/usage.ts)
// Rodar (em notch2/ui): node --test tools/testes/uso-previsao.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { forecastWindow, recordSample, samplesOf, MAX_SAMPLES } = await import('../../src/lib/usage-forecast.ts')
const { parseUsageSources, applyForecast, forecastText, forecastBasis, forecastTitle, forecastColor, levelColor, formatSpan, formatReturn, usageTooltip } = await import('../../src/lib/usage.ts')

const MIN = 60_000
const H = 60 * MIN
const D = 24 * H
const NOW = Date.parse('2026-12-11T12:00:00Z')

// Janela de 5 h com "passado" ms já decorridos (o início da janela = resetsAt - 5 h)
const w5 = (exact, passado = 2 * H, over = {}) => ({ id: '5h', exact, resetsAt: NOW + 5 * H - passado, ...over })
const wk = (exact, passado = 3.5 * D, over = {}) => ({ id: 'semana', exact, resetsAt: NOW + 7 * D - passado, ...over })
const smp = (agoMs, pct, over = {}) => ({ source: 'claude', window: '5h', at: NOW - agoMs, pct, resetsAt: NOW + 3 * H, ...over })

test('40% com 2 h passadas e 3 h restantes: dura até voltar (borda exata)', () => {
  assert.deepEqual(forecastWindow(w5(40), [], NOW), { state: 'lasts', at: null, basis: 'window' })
})

test('um pouco acima da borda: acaba antes de voltar, na hora certa', () => {
  const f = forecastWindow(w5(50), [], NOW) // 25% por hora, faltam 50%: 2 h
  assert.equal(f.state, 'runsOut')
  assert.equal(f.basis, 'window')
  assert.equal(f.at, NOW + 2 * H)
})

test('um pouco abaixo da borda: dura até voltar', () => {
  assert.equal(forecastWindow(w5(39.9), [], NOW).state, 'lasts')
})

test('ritmo recente vence o da janela', () => {
  // Janela inteira: 40% em 2 h (dura). Última meia hora: 30% -> 40%: 10 pontos em 29 min, faltam 60 -> ~2 h 54 < 3 h
  const f = forecastWindow(w5(40), [smp(30 * MIN, 30), smp(1 * MIN, 40)], NOW)
  assert.equal(f.state, 'runsOut')
  assert.equal(f.basis, 'recent')
  assert.equal(f.at, NOW + (60 * 29 * MIN) / 10)
})

test('ritmo recente parado vale 0: dura até voltar mesmo se a média da janela diria o contrário', () => {
  assert.equal(forecastWindow(w5(60), [], NOW).state, 'runsOut') // sem amostras: 30% por hora, faltam 40 -> 1 h 20
  const f = forecastWindow(w5(60), [smp(30 * MIN, 60), smp(2 * MIN, 60)], NOW)
  assert.deepEqual(f, { state: 'lasts', at: null, basis: 'recent' })
})

test('ritmo recente que caiu (leitura menor) também vale 0', () => {
  assert.equal(forecastWindow(w5(60), [smp(30 * MIN, 61), smp(2 * MIN, 60)], NOW).state, 'lasts')
})

test('última amostra velha (40 min ou mais) cai no ritmo da janela', () => {
  const f = forecastWindow(w5(50), [smp(60 * MIN, 45), smp(45 * MIN, 47)], NOW) // última tem 45 min (as duas cobrem 15 min: só a idade derruba)
  assert.equal(f.basis, 'window')
  assert.equal(f.at, NOW + 2 * H)
  // exatamente 40 min já é velha; 39 min ainda vale (o host consulta o uso a cada 30 min: a leitura de 35 min atrás ainda é recente)
  assert.equal(forecastWindow(w5(50), [smp(60 * MIN, 45), smp(40 * MIN, 47)], NOW).basis, 'window')
  assert.equal(forecastWindow(w5(50), [smp(60 * MIN, 45), smp(39 * MIN, 47)], NOW).basis, 'recent')
  assert.equal(forecastWindow(w5(50), [smp(60 * MIN, 45), smp(35 * MIN, 47)], NOW).basis, 'recent')
})

test('amostras que cobrem menos de 15 min não valem como ritmo recente', () => {
  assert.equal(forecastWindow(w5(50), [smp(20 * MIN, 45), smp(6 * MIN, 49)], NOW).basis, 'window') // cobre 14 min
  assert.equal(forecastWindow(w5(50), [smp(21 * MIN, 45), smp(6 * MIN, 49)], NOW).basis, 'recent') // cobre 15 min
})

test('amostras fora da última hora não entram no ritmo recente', () => {
  // a de 70 min atrás sai; sobra uma só: sem ritmo recente
  assert.equal(forecastWindow(w5(50), [smp(70 * MIN, 10), smp(5 * MIN, 49)], NOW).basis, 'window')
  // a de exatamente 60 min entra
  assert.equal(forecastWindow(w5(50), [smp(60 * MIN, 40), smp(5 * MIN, 49)], NOW).basis, 'recent')
})

test('começo da janela: medindo (menos de 10 min na de 5 h)', () => {
  assert.deepEqual(forecastWindow(w5(3, 9 * MIN), [], NOW), { state: 'measuring', at: null, basis: 'window' })
  assert.equal(forecastWindow(w5(3, 10 * MIN), [], NOW).state, 'lasts') // 10 min: já mede (18% por hora... faltam 97%: ~5 h 23 > 4 h 50)
  assert.equal(forecastWindow(w5(3, -5 * MIN), [], NOW).state, 'measuring') // volta mais longe que a duração (relógio fora): não mede
})

test('100% ou mais: esgotado (com horário de volta)', () => {
  assert.deepEqual(forecastWindow(w5(100), [], NOW), { state: 'exhausted', at: null, basis: 'window' })
  assert.equal(forecastWindow(w5(130), [], NOW).state, 'exhausted')
  assert.equal(forecastWindow(w5(99.9), [], NOW).state, 'runsOut')
})

test('sem horário de volta e janela "Gasto" ou desconhecida: sem previsão', () => {
  assert.equal(forecastWindow(w5(50, 2 * H, { resetsAt: null }), [], NOW), null)
  assert.equal(forecastWindow(w5(100, 2 * H, { resetsAt: null }), [], NOW), null)
  assert.equal(forecastWindow({ id: 'gasto', exact: 50, resetsAt: NOW + H }, [], NOW), null)
  assert.equal(forecastWindow({ id: 'outra', exact: 50, resetsAt: NOW + H }, [], NOW), null)
})

test('uso zero: dura até voltar', () => {
  assert.equal(forecastWindow(w5(0), [], NOW).state, 'lasts')
})

test('semana: borda exata, acaba antes e ritmo recente de 24 h', () => {
  assert.equal(forecastWindow(wk(50), [], NOW).state, 'lasts') // 50% em 3,5 d: faltam 3,5 d
  const f = forecastWindow(wk(60), [], NOW) // 60% em 3,5 d: faltam 40% = 2 d 8 h 20
  assert.equal(f.state, 'runsOut')
  assert.equal(f.at, NOW + (40 * 3.5 * D) / 60)
  const sw = (agoMs, pct) => ({ source: 'claude', window: 'semana', at: NOW - agoMs, pct, resetsAt: NOW + 3.5 * D })
  // 24 h: 45% -> 50% em 20 h (>= 3 h de cobertura, última com 1 h): faltam 50 -> 200 h = 8 d 8 h > 3,5 d: dura
  const r = forecastWindow(wk(50), [sw(21 * H, 45), sw(1 * H, 50)], NOW)
  assert.deepEqual(r, { state: 'lasts', at: null, basis: 'recent' })
  // mesma coisa com ritmo mais forte: 40 -> 50 em 20 h: faltam 50 -> 100 h = 4 d 4 h > 3,5 d (ainda dura); 30 -> 50: 50 h = 2 d 2 h (acaba)
  assert.equal(forecastWindow(wk(50), [sw(21 * H, 30), sw(1 * H, 50)], NOW).state, 'runsOut')
  // última amostra com mais de 6 h cai no ritmo da semana inteira
  assert.equal(forecastWindow(wk(50), [sw(23 * H, 30), sw(7 * H, 40)], NOW).basis, 'window')
  // cobertura menor que 3 h cai no ritmo da semana inteira
  assert.equal(forecastWindow(wk(50), [sw(5 * H, 49), sw(3.5 * H, 49.5)], NOW).basis, 'window')
})

test('semana: medindo nas primeiras 6 h', () => {
  assert.equal(forecastWindow(wk(2, 5 * H), [], NOW).state, 'measuring')
  assert.notEqual(forecastWindow(wk(2, 6 * H), [], NOW).state, 'measuring')
})

test('recordSample: amostras duplicadas (mesma hora) são ignoradas', () => {
  const store = new Map()
  const a = { source: 'claude', window: '5h', at: NOW - 5 * MIN, pct: 10, resetsAt: NOW + H }
  recordSample(store, a)
  recordSample(store, { ...a })
  recordSample(store, { ...a, pct: 11 }) // mesma hora, valor diferente: continua a primeira
  assert.equal(samplesOf(store, 'claude', '5h').length, 1)
  assert.equal(samplesOf(store, 'claude', '5h')[0].pct, 10)
  recordSample(store, { ...a, at: a.at + MIN, pct: 12 })
  assert.equal(samplesOf(store, 'claude', '5h').length, 2)
})

test('recordSample: leitura mais velha que a última é ignorada', () => {
  const store = new Map()
  recordSample(store, { source: 'claude', window: '5h', at: NOW, pct: 20, resetsAt: NOW + H })
  recordSample(store, { source: 'claude', window: '5h', at: NOW - 10 * MIN, pct: 5, resetsAt: NOW + H })
  assert.deepEqual(samplesOf(store, 'claude', '5h').map((s) => s.pct), [20])
})

test('recordSample: janela que recomeçou (horário de volta mudou) apaga as amostras dela, só dela', () => {
  const store = new Map()
  const mk = (at, pct, window = '5h', resetsAt = NOW + H) => ({ source: 'claude', window, at, pct, resetsAt })
  recordSample(store, mk(NOW - 20 * MIN, 50))
  recordSample(store, mk(NOW - 10 * MIN, 60))
  recordSample(store, mk(NOW - 10 * MIN, 30, 'semana', NOW + 2 * D))
  recordSample(store, mk(NOW, 4, '5h', NOW + 5 * H)) // nova janela de 5 h
  assert.deepEqual(samplesOf(store, 'claude', '5h').map((s) => s.pct), [4])
  assert.deepEqual(samplesOf(store, 'claude', 'semana').map((s) => s.pct), [30]) // a semana não mexeu
})

test('recordSample: o % caiu (mesmo horário de volta) também apaga; queda pequena (leituras de fontes diferentes) não', () => {
  const store = new Map()
  const mk = (at, pct) => ({ source: 'claude', window: '5h', at, pct, resetsAt: NOW + H })
  recordSample(store, mk(NOW - 20 * MIN, 50))
  recordSample(store, mk(NOW - 10 * MIN, 49.6)) // 0,4 a menos: ruído
  assert.equal(samplesOf(store, 'claude', '5h').length, 2)
  recordSample(store, mk(NOW, 10))
  assert.deepEqual(samplesOf(store, 'claude', '5h').map((s) => s.pct), [10])
})

test('recordSample: horário de volta com pequena variação (segundos) é a mesma janela', () => {
  const store = new Map()
  const mk = (at, pct, resetsAt) => ({ source: 'claude', window: '5h', at, pct, resetsAt })
  recordSample(store, mk(NOW - 20 * MIN, 50, NOW + H))
  recordSample(store, mk(NOW - 10 * MIN, 51, NOW + H + 800))
  recordSample(store, mk(NOW, 52, NOW + H - 1500))
  assert.equal(samplesOf(store, 'claude', '5h').length, 3)
})

test('recordSample: no máximo 60 por janela; ao passar, sai uma do meio e ficam a primeira e a última (cobre mais tempo)', () => {
  const store = new Map()
  const N = 200
  for (let i = 0; i < N; i++) {
    recordSample(store, { source: 'claude', window: '5h', at: NOW - (N - i) * MIN, pct: i / 10, resetsAt: NOW + H })
    assert.ok(samplesOf(store, 'claude', '5h').length <= 60)
  }
  const list = samplesOf(store, 'claude', '5h')
  assert.equal(MAX_SAMPLES, 60)
  assert.equal(list.length, 60)
  assert.equal(list[0].pct, 0) // a primeira nunca sai
  assert.equal(list[59].pct, 19.9) // a última (a mais nova) também não
  assert.equal(list[59].at - list[0].at, (N - 1) * MIN) // cobre o tempo todo, não só os últimos 60 min
  for (let i = 1; i < list.length; i++) assert.ok(list[i].at > list[i - 1].at) // continua em ordem, sem repetir
})

test('recordSample: ao passar de 60, sai a do meio com os vizinhos mais próximos no tempo', () => {
  const store = new Map()
  // 60 amostras a cada 10 min, menos a 30ª, que fica 1 min depois da 29ª (a 29ª tem os vizinhos mais próximos: 280 e 291)
  const at = (i) => NOW - 700 * MIN + (i === 30 ? 291 : i * 10) * MIN
  for (let i = 0; i < 60; i++) recordSample(store, { source: 'claude', window: '5h', at: at(i), pct: i / 10, resetsAt: NOW + H })
  assert.equal(samplesOf(store, 'claude', '5h').length, 60) // ainda no limite: ninguém sai
  recordSample(store, { source: 'claude', window: '5h', at: NOW - 100 * MIN, pct: 8, resetsAt: NOW + H })
  const list = samplesOf(store, 'claude', '5h')
  assert.equal(list.length, 60)
  assert.ok(!list.some((s) => s.at === at(29))) // saiu a 29ª
  assert.ok(list.some((s) => s.at === at(30))) // a vizinha dela ficou
  assert.equal(list[0].at, at(0))
  assert.equal(list[59].pct, 8)
})

test('recordSample: com o espaçamento igual, a previsão da semana ainda acha ritmo recente depois de passar de 60 leituras', () => {
  // 1 leitura por minuto por 4 h (240): se saísse sempre a mais velha, sobrariam só 60 min e a cobertura de 3 h da semana nunca fecharia
  const store = new Map()
  const t = (i) => NOW - (240 - i) * MIN
  for (let i = 0; i < 240; i++) recordSample(store, { source: 'claude', window: 'semana', at: t(i), pct: 50 + i / 240, resetsAt: NOW + 3.5 * D })
  const f = forecastWindow(wk(51), samplesOf(store, 'claude', 'semana'), NOW)
  assert.equal(f.basis, 'recent')
})

test('recordSample: fontes e janelas separadas', () => {
  const store = new Map()
  recordSample(store, { source: 'claude', window: '5h', at: NOW, pct: 1, resetsAt: null })
  recordSample(store, { source: 'outra', window: '5h', at: NOW, pct: 2, resetsAt: null })
  assert.equal(samplesOf(store, 'claude', '5h').length, 1)
  assert.equal(samplesOf(store, 'outra', '5h').length, 1)
  assert.equal(samplesOf(store, 'outra', 'semana').length, 0)
})

test('formatSpan', () => {
  assert.equal(formatSpan(20_000), '1 min')
  assert.equal(formatSpan(45 * MIN), '45 min')
  assert.equal(formatSpan(59.6 * MIN), '1 h')
  assert.equal(formatSpan(H + 20 * MIN), '1 h 20')
  assert.equal(formatSpan(H + 5 * MIN), '1 h 05')
  assert.equal(formatSpan(2 * H), '2 h')
  assert.equal(formatSpan(23 * H + 59 * MIN), '23 h 59')
  assert.equal(formatSpan(D + 3 * H), '1 d 3 h')
  assert.equal(formatSpan(2 * D), '2 d')
  assert.equal(formatSpan(8 * D + 8 * H + 20 * MIN), '8 d 8 h')
})

test('textos da linha de previsão', () => {
  const win = (exact, forecastOver, passado = 2 * H) => {
    const w = { id: '5h', label: '5 h', percent: Math.round(exact), exact, resetsAt: NOW + 5 * H - passado }
    w.forecast = forecastWindow({ ...w }, [], NOW)
    return { ...w, ...forecastOver }
  }
  const runs = win(50)
  assert.equal(forecastText(runs, NOW), `No ritmo atual acaba em ~2 h (${formatReturn(NOW + 2 * H, NOW)})`)
  assert.equal(forecastBasis(runs), 'ritmo desde o início da janela')
  const recent = { ...runs, forecast: { state: 'runsOut', at: NOW + 80 * MIN, basis: 'recent' } }
  assert.equal(forecastText(recent, NOW), `No ritmo atual acaba em ~1 h 20 (${formatReturn(NOW + 80 * MIN, NOW)})`)
  assert.equal(forecastBasis(recent), 'ritmo da última hora')
  assert.equal(forecastBasis({ ...recent, id: 'semana' }), 'ritmo das últimas 24 h')
  assert.equal(forecastTitle(recent, NOW), `${forecastText(recent, NOW)} · ritmo da última hora`)
  assert.equal(forecastText({ ...runs, forecast: { state: 'runsOut', at: NOW + 20_000, basis: 'recent' } }, NOW), `No ritmo atual acaba em menos de 1 min (${formatReturn(NOW + 20_000, NOW)})`)

  const lasts = win(40)
  assert.equal(forecastText(lasts, NOW), 'No ritmo atual dura até voltar')
  assert.equal(forecastTitle(lasts, NOW), 'No ritmo atual dura até voltar · ritmo desde o início da janela')

  const out = win(100)
  assert.equal(forecastText(out, NOW), `Esgotado · volta ${formatReturn(out.resetsAt, NOW)}`)
  assert.equal(forecastBasis(out), '')
  assert.equal(forecastText({ ...out, resetsAt: null }, NOW), 'Esgotado')

  const measuring = win(3, null, 5 * MIN)
  assert.equal(forecastText(measuring, NOW), 'Medindo o ritmo…')
  assert.equal(forecastTitle(measuring, NOW), 'Medindo o ritmo…')

  assert.equal(forecastText({ ...runs, forecast: null }, NOW), '')
  assert.equal(forecastText({ ...runs, forecast: undefined }, NOW), '')
})

test('cor da linha: acaba antes de voltar = âmbar, menos de 1 h para acabar = vermelho, dura até voltar = cor do %', () => {
  const AMBER = levelColor(50)
  const RED = levelColor(90)
  assert.equal(AMBER, '#FBBF24')
  assert.equal(RED, '#F87171')
  const w = (percent, forecast) => ({ id: '5h', label: '5 h', percent, exact: percent, resetsAt: NOW + 3 * H, forecast })
  const runs = (ms, percent = 45) => w(percent, { state: 'runsOut', at: NOW + ms, basis: 'recent' })
  assert.equal(forecastColor(runs(106 * MIN), NOW), AMBER)
  assert.equal(forecastColor(runs(106 * MIN, 5), NOW), AMBER) // o % baixo não deixa verde: a cor é pela urgência
  assert.equal(forecastColor(runs(60 * MIN), NOW), AMBER) // exatamente 1 h ainda não é "menos de 1 h"
  assert.equal(forecastColor(runs(60 * MIN - 1), NOW), RED)
  assert.equal(forecastColor(runs(20 * MIN, 30), NOW), RED)
  assert.equal(forecastColor(runs(-5 * MIN), NOW), RED) // a hora já passou (texto ainda não recalculou): vermelho
  // semana: o limite é o mesmo (1 h)
  assert.equal(forecastColor({ ...runs(2 * D), id: 'semana' }, NOW), AMBER)
  // dura até voltar: cor do %
  for (const p of [10, 49, 50, 74, 75, 89, 90, 99]) assert.equal(forecastColor(w(p, { state: 'lasts', at: null, basis: 'window' }), NOW), levelColor(p))
  // esgotado, medindo e sem previsão: sem cor (a linha fica cinza)
  assert.equal(forecastColor(w(100, { state: 'exhausted', at: null, basis: 'window' }), NOW), null)
  assert.equal(forecastColor(w(3, { state: 'measuring', at: null, basis: 'window' }), NOW), null)
  assert.equal(forecastColor(w(3, null), NOW), null)
  assert.equal(forecastColor(w(3, undefined), NOW), null)
  assert.equal(forecastColor(w(3, { state: 'runsOut', at: null, basis: 'window' }), NOW), null)
})

// Arquivo de uso como o host manda (uso com 0,1; volta em ISO)
const file = (atualizadoMs, janelas, over = {}) => ({
  versao: 1, fonte: 'claude', nome: 'Claude', via: 'cache', atualizado: new Date(atualizadoMs).toISOString(),
  janelas: janelas.map(([id, rotulo, uso, volta]) => ({ id, rotulo, uso, volta: volta === null ? null : new Date(volta).toISOString() })), ...over,
})

test('parseUsageSources: guarda o % sem arredondar e o inteiro', () => {
  const [s] = parseUsageSources([file(NOW - MIN, [['5h', '5 h', 41.6, NOW + 3 * H]])], NOW)
  assert.equal(s.windows[0].percent, 42)
  assert.equal(s.windows[0].exact, 41.6)
})

test('applyForecast: junta as leituras ao longo do tempo e passa do "medindo" para o ritmo recente', () => {
  const store = new Map()
  const volta = NOW + 3 * H
  // primeira leitura: 2 h passadas, 30%; sem outra amostra ainda: ritmo da janela (15% por hora, dura)
  const a = applyForecast(parseUsageSources([file(NOW - 40 * MIN, [['5h', '5 h', 30, volta]])], NOW - 40 * MIN), store, NOW - 40 * MIN)
  assert.equal(a[0].windows[0].forecast.basis, 'window')
  // 25 min depois: 30 -> 40 em 25 min (24 por hora), faltam 60 -> 2,5 h < 2 h 35 restantes? restam 3 h - 15 min = 2 h 45: acaba
  const t = NOW - 15 * MIN
  const b = applyForecast(parseUsageSources([file(t, [['5h', '5 h', 40, volta]])], t), store, t)
  assert.equal(b[0].windows[0].forecast.basis, 'recent')
  assert.equal(b[0].windows[0].forecast.state, 'runsOut')
  assert.equal(b[0].windows[0].forecast.at, t + (60 * 25 * MIN) / 10)
  // a mesma leitura vista de novo (tick) não duplica
  applyForecast(parseUsageSources([file(t, [['5h', '5 h', 40, volta]])], NOW), store, NOW)
  assert.equal(samplesOf(store, 'claude', '5h').length, 2)
  // a semana e a janela "gasto" no mesmo arquivo
  const c = applyForecast(parseUsageSources([file(t, [['semana', 'Semana', 20, NOW + 5 * D], ['gasto', 'Gasto', 5, null]])], NOW), store, NOW)
  assert.equal(c[0].windows[0].forecast.state, 'lasts')
  assert.equal(c[0].windows[1].forecast, null)
})

test('usageTooltip: a previsão vem embaixo da janela, com a base do ritmo', () => {
  const store = new Map()
  const sources = applyForecast(parseUsageSources([file(NOW - MIN, [['5h', '5 h', 50, NOW + 3 * H], ['semana', 'Semana', 20, NOW + 5 * D]])], NOW), store, NOW)
  const lines = usageTooltip(sources, NOW).split('\n')
  const i = lines.findIndex((l) => l.startsWith('Claude · 5 h: 50%'))
  assert.ok(i > 0)
  assert.equal(lines[i + 1], `    No ritmo atual acaba em ~2 h (${formatReturn(NOW + 2 * H, NOW)}) · ritmo desde o início da janela`)
  assert.ok(lines[i + 2].startsWith('Claude · Semana: 20%'))
  // sem previsão (janela sem horário de volta): a dica fica como era
  const plain = parseUsageSources([file(NOW - MIN, [['5h', '5 h', 50, null]])], NOW)
  assert.equal(usageTooltip(applyForecast(plain, new Map(), NOW), NOW).split('\n').filter((l) => l.startsWith('    ')).length, 0)
})
