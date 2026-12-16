// Cartão "Hoje" da aba Agora (lib/today.ts + components/today-card.tsx): textos do evento, soma dos subagentes e o que o painel monta
// Rodar (em notch2/ui): node --test tools/testes/agora-hoje.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { todayHeader, todayEvent, agentsSummary, clockText } = await import('../../src/lib/today.ts')
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const read = (p) => readFileSync(here(p), 'utf8')

// 16/12/2026 é uma quarta-feira; 10:30 (hora local)
const NOW = new Date(2026, 11, 16, 10, 30)
const event = (title, start, end) => ({ uid: title, title, location: '', start, end, allDay: false, meetingUrl: null })
const run = (state) => ({ id: Math.random().toString(36), sessionId: 's', state })
const group = (sessionId, ...states) => ({ sessionId, info: null, agents: states.map(run) })

test('cabeçalho: dia da semana, dia e mês curtos', () => {
  assert.equal(todayHeader(NOW), 'Qua, 16 dez')
  assert.equal(todayHeader(new Date(2026, 0, 3)), 'Sáb, 3 jan')
  assert.equal(clockText(new Date(2026, 11, 16, 9, 5)), '09:05')
})

test('evento: os 4 tons e os textos', () => {
  assert.deepEqual(todayEvent(event('Daily', new Date(2026, 11, 16, 10, 0), new Date(2026, 11, 16, 11, 0)), NOW, true), { tone: 'live', time: 'agora', title: 'Daily' })
  assert.deepEqual(todayEvent(event('Cliente', new Date(2026, 11, 16, 14, 0), new Date(2026, 11, 16, 15, 0)), NOW, true), { tone: 'next', time: '14:00', title: 'Cliente' })
  assert.deepEqual(todayEvent(null, NOW, true), { tone: 'none', time: '', title: 'Nada mais na agenda hoje' })
  // Agenda desligada vale mesmo que haja evento
  assert.deepEqual(todayEvent(event('X', new Date(2026, 11, 16, 14, 0), new Date(2026, 11, 16, 15, 0)), NOW, false), { tone: 'off', time: '', title: 'Agenda desligada · ligar em Módulos' })
  // começa neste minuto = acontecendo
  assert.equal(todayEvent(event('Agora', NOW, new Date(2026, 11, 16, 11, 0)), NOW, true).tone, 'live')
})

test('subagentes: soma todas as sessões e conta os que rodam; null sem nenhum', () => {
  assert.equal(agentsSummary([]), null)
  assert.equal(agentsSummary([group('a'), group('b')]), null)
  assert.deepEqual(agentsSummary([group('a', 'running', 'done'), group('b', 'running', 'running', 'failed')]), { total: 5, running: 3 })
  assert.deepEqual(agentsSummary([group('a'), group('b', 'done')]), { total: 1, running: 0 })
})

test('painel: monta o cartão Hoje e não monta mais o relógio nem o Neko; o celular continua com os dois', () => {
  const view = read('../../src/components/panel-view.tsx')
  assert.match(view, /<TodayCard/)
  assert.ok(!/ClockCard|MascotCard/.test(view), 'o painel não usa mais ClockCard nem MascotCard')
  assert.ok(!/mood=|look=|nekoHint/.test(view.slice(view.indexOf('<TodayCard'))), 'o cartão não recebe o humor do Neko')
  // ligações do cartão
  assert.match(view, /onAgenda=\{\(\) => \(active\.agenda \? setCalendarOpen\(true\) : openSettings\('modules'\)\)\}/)
  assert.match(view, /onUsage=\{\(\) => openSettings\('usage'\)\}/)
  assert.match(view, /onAgents=\{active\.agents \? \(\) => setAgentsOpen\(true\) : undefined\}/)
  assert.match(view, /usage=\{active\.usage \? usageState\.sources : null\}/)
  assert.match(view, /agents=\{active\.agents \? agentsSummary\(agentGroups\) : null\}/)
  // o notch não passa mais o Neko para o painel
  const notch = read('../../src/components/notch.tsx')
  const panel = notch.slice(notch.indexOf('<PanelView'), notch.indexOf('/>', notch.indexOf('<PanelView')))
  assert.ok(!/mood=|look=|nekoHint=/.test(panel))
  // o celular reaproveita os dois cartões antigos
  const side = read('../../src/components/side-cards.tsx')
  assert.match(side, /export function ClockCard/)
  assert.match(side, /export function MascotCard/)
  const remote = read('../../src/phone/notch-remote.tsx')
  assert.match(remote, /ClockCard/)
  assert.match(remote, /MascotCard/)
})

test('cartão: inteiro clicável, botões internos não disparam a Agenda e a hora é pequena', () => {
  const card = read('../../src/components/today-card.tsx')
  assert.match(card, /data-part="today"/)
  assert.match(card, /onClick=\{onAgenda\}/)
  assert.ok((card.match(/stopPropagation\(\)/g) ?? []).length >= 2, 'uso e agentes param a propagação')
  assert.ok(!/text-\[24px\]/.test(card), 'sem a hora grande')
  assert.match(card, /text-\[11\.5px\][^"]*tabular-nums/)
})
