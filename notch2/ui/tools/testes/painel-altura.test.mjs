// Altura do painel por tela (lib/panel-size.ts): cada tela em M (900x420) e G (782x365), nos três lugares; nunca passa do teto
// Rodar (em notch2/ui): node --test tools/testes/painel-altura.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { panelHeight, panelCeiling, currentPane } = await import('../../src/lib/panel-size.ts')

const VIEWS = { M: { w: 900, h: 420 }, G: { w: 782, h: 365 } }
const PANES = ['now', 'queue', 'work', 'device', 'apps', 'chat', 'settings', 'notices', 'calendar', 'agents', 'windows', 'media', 'notes', 'tasks']
const GAP = 30

test('tabela de alturas desejadas em M (sem teto apertando)', () => {
  const h = (pane, items = 0) => panelHeight({ pane, items, place: 'top', growsUp: false, gap: GAP, view: VIEWS.M })
  for (const p of ['now', 'work', 'agents', 'media']) assert.equal(h(p), 310, p)
  for (const p of ['device', 'apps', 'chat', 'settings', 'calendar', 'windows', 'notes', 'tasks']) assert.equal(h(p), 350, p)
  assert.equal(h('queue', 0), 236)
  assert.equal(h('queue', 2), 236)
  assert.equal(h('queue', 3), 310)
  assert.equal(h('notices', 2), 236)
  assert.equal(h('notices', 9), 310)
})

test('tetos: topo view.h-30, ilha view.h-gap-8, dock view.h-55 (M 350, G 335/327/310)', () => {
  const c = (place, view) => panelCeiling({ place, gap: GAP, view })
  assert.equal(Math.min(350, c('top', VIEWS.M)), 350)
  assert.equal(c('top', VIEWS.G), 335)
  assert.equal(c('island', VIEWS.G), 327)
  assert.equal(c('dock', VIEWS.G), 310)
  assert.equal(Math.min(350, c('island', VIEWS.M)), 350)
  assert.equal(Math.min(350, c('dock', VIEWS.M)), 350)
})

test('nunca passa do teto, em nenhuma tela, tamanho ou lugar', () => {
  for (const [size, view] of Object.entries(VIEWS)) {
    for (const place of ['top', 'island', 'dock']) {
      for (const growsUp of [false, true]) {
        for (const pane of PANES) {
          for (const items of [0, 2, 3, 20]) {
            const h = panelHeight({ pane, items, place, growsUp, gap: GAP, view })
            const ceil = panelCeiling({ place, gap: GAP, view })
            assert.ok(h <= ceil && h > 0, `${size} ${place} up=${growsUp} ${pane}/${items}: ${h} > ${ceil}`)
          }
        }
      }
    }
  }
})

test('growsUp: a mesma altura em todas as telas (350 com o teto)', () => {
  for (const [size, view] of Object.entries(VIEWS)) {
    for (const place of ['island', 'dock']) {
      const hs = new Set()
      for (const pane of PANES) for (const items of [0, 5]) hs.add(panelHeight({ pane, items, place, growsUp: true, gap: GAP, view }))
      assert.equal(hs.size, 1, `${size} ${place}: ${[...hs]}`)
      assert.equal([...hs][0], Math.min(350, panelCeiling({ place, gap: GAP, view })))
    }
  }
})

test('ilha com gap maior perde altura', () => {
  assert.equal(panelHeight({ pane: 'device', items: 0, place: 'island', growsUp: false, gap: 60, view: VIEWS.M }), 350)
  assert.equal(panelHeight({ pane: 'device', items: 0, place: 'island', growsUp: false, gap: 60, view: VIEWS.G }), 297)
})

test('currentPane segue a ordem do painel: janelas, avisos, ajustes, abas, agenda, agentes, Agora', () => {
  const base = { windows: false, notices: false, settings: false, tab: 'now', calendar: false, agents: false }
  assert.equal(currentPane(base), 'now')
  assert.equal(currentPane({ ...base, agents: true }), 'agents')
  assert.equal(currentPane({ ...base, calendar: true, agents: true }), 'calendar')
  assert.equal(currentPane({ ...base, notes: true }), 'notes')
  assert.equal(currentPane({ ...base, tasks: true }), 'tasks')
  assert.equal(currentPane({ ...base, notes: true, tasks: true }), 'notes', 'as Notas vêm antes de Hoje')
  assert.equal(currentPane({ ...base, tab: 'chat', tasks: true }), 'chat', 'a aba de conteúdo vence a tela Hoje')
  assert.equal(currentPane({ ...base, media: true, notes: true }), 'media', 'a Música vem antes das Notas')
  assert.equal(currentPane({ ...base, tab: 'chat', notes: true }), 'chat', 'a aba de conteúdo vence as Notas')
  assert.equal(currentPane({ ...base, tab: 'chat', calendar: true }), 'chat') // a aba de conteúdo vence a agenda
  assert.equal(currentPane({ ...base, tab: 'queue', settings: true }), 'settings')
  assert.equal(currentPane({ ...base, tab: 'device', settings: true, notices: true }), 'notices')
  assert.equal(currentPane({ ...base, tab: 'device', settings: true, notices: true, windows: true }), 'windows')
})
