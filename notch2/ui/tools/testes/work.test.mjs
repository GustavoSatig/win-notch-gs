// Aba Trabalho (lib/work.ts): leitura defensiva da mensagem work, fim de build, botões de status e rótulos
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const w = await import('../../src/lib/work.ts')
const { buildDayContext, formatDayContext } = await import('../../src/lib/day-context.ts')

const item = (id, o = {}) => ({
  id,
  title: null,
  status: null,
  phase: 'ok',
  phaseText: 'Pronto',
  container: 'none',
  done: true,
  links: [],
  marks: ['EM_HOMOLOGACAO', 'CONCLUIDO'],
  repos: 1,
  pinned: false,
  checkedAt: '2026-12-08T10:00:00',
  error: null,
  ...o,
})

test('parseWorkMessage: lixo vira o estado vazio', () => {
  for (const raw of [null, undefined, 3, 'x', [], true]) assert.deepEqual(w.parseWorkMessage(raw), w.EMPTY_WORK)
  assert.equal(w.EMPTY_WORK.configured, false)
  assert.deepEqual(w.EMPTY_WORK.items, [])
})

test('parseWorkMessage: listas sempre arrays, enum desconhecido vira o padrão, item sem id sai', () => {
  const s = w.parseWorkMessage({
    type: 'work',
    configured: true,
    items: [
      { id: 'feat100001', phase: 'voando', container: 'lua', links: 'x', marks: ['CONCLUIDO', 'APAGAR', 3], repos: 2.6, pinned: 'sim', error: 'outro' },
      { phase: 'ok' },
      null,
      'feat100002',
    ],
    checking: 7,
    paused: 'ferias',
    error: { code: 'outro', message: 'x' },
    canMark: 'true',
    action: { id: 'feat100001', status: 'APAGAR', state: 'ok' },
  })
  assert.equal(s.configured, true)
  assert.equal(s.items.length, 1)
  const [i] = s.items
  assert.equal(i.phase, 'none')
  assert.equal(i.container, 'none')
  assert.deepEqual(i.links, [])
  assert.deepEqual(i.marks, ['CONCLUIDO'])
  assert.equal(i.repos, 3)
  assert.equal(i.pinned, false)
  assert.equal(i.error, null)
  assert.equal(i.phaseText, '')
  assert.equal(s.checking, null)
  assert.equal(s.paused, null)
  assert.equal(s.error, null)
  assert.equal(s.canMark, false)
  assert.equal(s.action, null, 'status fora da lista: sem ação')
})

test('parseWorkMessage: mensagem completa e links só http(s)', () => {
  const s = w.parseWorkMessage({
    configured: true,
    items: [
      {
        id: 'feat100001',
        title: 'Tela nova',
        status: 'EM_ANDAMENTO',
        phase: 'running',
        phaseText: 'Compilando 1/3',
        container: 'up',
        done: false,
        links: [
          { label: 'Build', url: 'https://exemplo.invalid/build/feat100001' },
          { label: 'Ruim', url: 'javascript:alert(1)' },
          { url: 'http://exemplo.invalid/x' },
        ],
        marks: ['EM_HOMOLOGACAO'],
        repos: 2,
        pinned: true,
        checkedAt: '2026-12-08T10:00:00',
        error: 'timeout',
      },
    ],
    checking: 'feat100001',
    updatedAt: '2026-12-08T10:00:00',
    paused: 'game',
    error: { code: 'login', message: 'Sem login', help: 'comando-de-login-falso' },
    canMark: true,
    action: { id: 'feat100001', status: 'CONCLUIDO', state: 'error', previous: null, error: 'conflict', at: '2026-12-08T10:01:00' },
  })
  const [i] = s.items
  assert.equal(i.phase, 'running')
  assert.equal(i.container, 'up')
  assert.deepEqual(i.links, [
    { label: 'Build', url: 'https://exemplo.invalid/build/feat100001' },
    { label: 'Link', url: 'http://exemplo.invalid/x' },
  ])
  assert.equal(i.error, 'timeout')
  assert.equal(s.paused, 'game')
  assert.deepEqual(s.error, { code: 'login', message: 'Sem login', help: 'comando-de-login-falso' })
  assert.equal(s.action.error, 'conflict')
  // erro sem código conhecido vira failed
  assert.equal(w.parseWorkMessage({ action: { id: 'a', status: 'CONCLUIDO', state: 'error', error: '???' } }).action.error, 'failed')
  // estado desconhecido vira error
  assert.equal(w.parseWorkMessage({ action: { id: 'a', status: 'CONCLUIDO', state: 'x' } }).action.state, 'error')
})

test('finishedItems: só running → ok, failed ou error', () => {
  const prev = [item('a', { phase: 'running' }), item('b', { phase: 'running' }), item('c', { phase: 'running' }), item('d', { phase: 'ok' }), item('e', { phase: 'running' })]
  const next = [item('a', { phase: 'ok' }), item('b', { phase: 'failed' }), item('c', { phase: 'error' }), item('d', { phase: 'ok' }), item('e', { phase: 'running' }), item('f', { phase: 'ok' })]
  assert.deepEqual(
    w.finishedItems(prev, next).map((i) => i.id),
    ['a', 'b', 'c'],
  )
  assert.deepEqual(w.finishedItems([], next), [], 'a primeira lista só serve de referência')
  assert.deepEqual(w.finishedItems([item('a', { phase: 'running' })], [item('a', { phase: 'none' })]), [], 'running → none não avisa')
})

test('markOptions: só com canMark, os do adaptador, menos o status já conhecido', () => {
  assert.deepEqual(w.markOptions(item('a'), false), [])
  assert.deepEqual(w.markOptions(item('a'), true), ['EM_HOMOLOGACAO', 'CONCLUIDO'])
  assert.deepEqual(w.markOptions(item('a', { status: 'EM_HOMOLOGACAO' }), true), ['CONCLUIDO'])
  assert.deepEqual(w.markOptions(item('a', { marks: [] }), true), [])
})

test('rótulos em português', () => {
  assert.deepEqual(['running', 'ok', 'failed', 'error', 'none'].map(w.phaseLabel), ['rodando', 'pronto', 'falhou', 'erro', 'sem build'])
  assert.deepEqual(['up', 'down', 'offNetwork', 'none'].map(w.containerLabel), ['no ar', 'fora do ar', 'fora da rede', ''])
  assert.deepEqual(['A_FAZER', 'EM_ANDAMENTO', 'EM_HOMOLOGACAO', 'CONCLUIDO', 'OUTRO_X'].map(w.statusLabel), ['A fazer', 'Em andamento', 'Em homologação', 'Concluído', 'OUTRO_X'])
  assert.equal(w.pauseLabel('game'), 'pausado no Modo Jogo')
  assert.equal(w.actionErrorLabel('conflict'), 'Alguém salvou no meio: tente de novo')
  assert.equal(w.markButtonLabel('EM_HOMOLOGACAO'), 'Homologação')
  assert.equal(w.whereLabel(item('a', { repos: 2 })), 'no workspace · 2 repos')
  assert.equal(w.whereLabel(item('a', { repos: 1 })), 'no workspace · 1 repo')
  assert.equal(w.whereLabel(item('a', { repos: 0, pinned: true })), 'fixado')
  const now = Date.parse('2026-12-08T10:00:00Z')
  assert.equal(w.updatedLabel(null, now), 'ainda sem leitura')
  assert.equal(w.updatedLabel('2026-12-08T09:59:30Z', now), 'atualizado agora')
  assert.equal(w.updatedLabel('2026-12-08T09:58:00Z', now), 'atualizado há 2 min')
  assert.equal(w.updatedLabel('2026-12-08T08:30:00Z', now), 'atualizado há 1 h')
  assert.equal(w.anyRunning({ ...w.EMPTY_WORK, items: [item('a'), item('b', { phase: 'running' })] }), true)
  assert.equal(w.anyRunning(w.EMPTY_WORK), false)
})

test('avisos do trabalho ficam fora do contexto do Chat', () => {
  const NOW = new Date(2026, 11, 8, 14, 5)
  const notices = [
    { id: 'work:feat100001:1', source: 'work', priority: 'normal', title: 'feat100001 · pronto', text: 'Pronto em 4 min', actions: [], at: NOW.getTime() - 60_000 },
    { id: 'm1', source: 'meeting', priority: 'normal', title: 'Reunião', text: '', actions: [], at: NOW.getTime() - 60_000 },
  ]
  const t = formatDayContext(buildDayContext({ now: NOW, between: null, notices, sessions: [], usage: null }, { agenda: false, notices: true, sessions: false, usage: false }))
  assert.doesNotMatch(t, /feat100001/)
  assert.match(t, /Reunião/)
})
