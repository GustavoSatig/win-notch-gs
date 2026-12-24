// Visual › Abas e agentes de relance (V3): o resumo das sessões do Claude (lib/session-overview.ts) e o que o painel, o cartão e o celular montam.
// Sem React: o desenho está nas cenas (abas-icones.mjs). Rodar (em notch2/ui): node --test tools/testes/agentes-resumo.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const o = await import('../../src/lib/session-overview.ts')
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const read = (p) => readFileSync(here(p), 'utf8')

const session = (id, state, extra = {}) => ({ id, project: 'proj-' + id, topic: '', origin: 'cli', state, message: '', summary: '', prompt: '', updatedAt: 0, tools: 0, ...extra })
const request = (sessionId, extra = {}) => ({ id: 'r-' + sessionId, sessionId, project: 'proj-' + sessionId, topic: '', origin: 'cli', title: 'Rodando comando', ...extra })
const group = (sessionId, context) => ({ sessionId, info: { name: '', model: '', modelId: '', effort: '', context }, agents: [] })

test('sem sessão: tudo zero e nenhuma linha', () => {
  assert.deepEqual(o.sessionOverview([], [], []), { needs: 0, working: 0, done: 0, rows: [] })
  assert.equal(o.overviewText({ needs: 0, working: 0, done: 0 }), '')
})

test('precisa de você = pedido aberto OU esperando; ordem precisa, trabalhando, terminou', () => {
  const sessions = [session('a', 'done'), session('b', 'working'), session('c', 'waiting'), session('d', 'working'), session('e', 'done')]
  const v = o.sessionOverview(sessions, [request('d')], [])
  assert.deepEqual([v.needs, v.working, v.done], [2, 1, 2])
  // d trabalha mas tem pedido aberto: precisa de você; dentro do grupo vale a ordem que veio
  assert.deepEqual(v.rows.map((r) => [r.id, r.need]), [['c', 'needs'], ['d', 'needs'], ['b', 'working'], ['a', 'done'], ['e', 'done']])
})

test('a linha diz o que a sessão faz: pedido, atividade ou resumo; o contexto vem dos agentes', () => {
  const sessions = [
    session('a', 'working', { activity: { kind: 'edit', text: 'Editando notch.tsx' } }),
    session('b', 'working'),
    session('c', 'done', { summary: 'Corrigi o cálculo' }),
    session('d', 'done'),
    session('e', 'waiting', { message: 'Qual banco usar?' }),
    session('f', 'waiting'),
  ]
  const v = o.sessionOverview(sessions, [request('b', { title: 'Editar arquivo' })], [group('a', 42), group('c', null)])
  const line = (id) => v.rows.find((r) => r.id === id).line
  assert.equal(line('a'), 'Editando notch.tsx')
  assert.equal(line('b'), 'Editar arquivo', 'o pedido aberto vence a atividade')
  assert.equal(line('c'), 'Corrigi o cálculo')
  assert.equal(line('d'), 'Resposta pronta.')
  assert.equal(line('e'), 'Qual banco usar?')
  assert.equal(line('f'), 'Esperando sua resposta')
  const ctx = (id) => v.rows.find((r) => r.id === id).context
  assert.deepEqual([ctx('a'), ctx('c'), ctx('d')], [42, null, null], 'sem o hook novo o contexto é null')
})

test('pedido de uma sessão que o notch não conhece também vira linha, sem duplicar', () => {
  const v = o.sessionOverview([session('a', 'done')], [request('x'), request('x', { id: 'r2' }), request('a')], [])
  assert.deepEqual(v.rows.map((r) => [r.id, r.need]), [['a', 'needs'], ['x', 'needs']])
  assert.equal(v.needs, 2)
})

test('texto do resumo: singular e plural, partes zeradas somem, cor de cada estado', () => {
  const text = (needs, working, done) => o.overviewText({ needs, working, done })
  assert.equal(text(1, 2, 1), '1 precisa de você · 2 trabalhando · 1 terminou')
  assert.equal(text(2, 1, 3), '2 precisam de você · 1 trabalhando · 3 terminaram')
  assert.equal(text(0, 3, 0), '3 trabalhando')
  assert.equal(text(0, 0, 1), '1 terminou')
  assert.equal(text(1, 0, 2), '1 precisa de você · 2 terminaram')
  assert.deepEqual(o.overviewParts({ needs: 1, working: 0, done: 1 }).map((p) => p.need), ['needs', 'done'])
  assert.deepEqual(o.STATE_COLOR, { working: '#F5A524', waiting: '#38BDF8', done: '#34D399' })
  assert.equal(o.STATE_COLOR[o.NEED_STATE.needs], '#38BDF8')
})

test('bolinhas: até 8; passou disso aparece "+N" e a escolhida nunca fica sem bolinha', () => {
  const list = Array.from({ length: 12 }, (_, i) => ({ id: 's' + i }))
  const ids = (d) => d.shown.map((s) => s.id).join(',')
  // poucas sessões: todas, sem "+N"
  assert.deepEqual(o.sessionDots(list.slice(0, 8), 's0'), { shown: list.slice(0, 8), more: 0, next: null })
  const first = o.sessionDots(list, 's0')
  assert.equal(first.shown.length, 8)
  assert.equal(first.more, 4)
  assert.equal(first.next.id, 's8', 'o "+N" leva à primeira escondida')
  // escolhida além da 8ª: toma o lugar da última bolinha
  const far = o.sessionDots(list, 's10')
  assert.equal(ids(far), 's0,s1,s2,s3,s4,s5,s6,s10')
  assert.equal(far.more, 4)
  assert.equal(far.next.id, 's11', 'depois da escolhida')
  // a última escondida: o "+N" volta para a primeira escondida
  const last = o.sessionDots(list, 's11')
  assert.equal(last.shown[7].id, 's11')
  assert.equal(last.next.id, 's7')
})

test('a sessão escolhida é guardada por id: a lista muda de ordem e a escolha continua; se some, volta para a primeira', () => {
  const a = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.equal(o.pickSession(a, null).id, 'a')
  assert.equal(o.pickSession(a, 'c').id, 'c')
  // a lista reordenou: o 'c' continua escolhido (por posição seria o 'a')
  assert.equal(o.pickSession([{ id: 'c' }, { id: 'a' }, { id: 'b' }], 'c').id, 'c')
  assert.equal(o.pickSession([{ id: 'a' }, { id: 'b' }], 'c').id, 'a')
  const card = read('../../src/components/claude-card.tsx')
  assert.match(card, /const \[selectedId, setSelectedId\] = useState<string \| null>\(null\)/)
  assert.match(card, /const current = pickSession\(list, selectedId\)/)
  assert.ok(!/useState\(0\)|setIndex|ChevronLeft|ChevronRight/.test(card), 'sem posição nem setas')
})

test('cartão do Claude: bolinhas coloridas (alvo de 32 px no celular) e o corpo do pedido (com o "Sempre") intacto', () => {
  const card = read('../../src/components/claude-card.tsx')
  assert.match(card, /<SessionDots list=\{list\} requests=\{requests\} currentId=\{current\.id\} onPick=\{setSelectedId\} large=\{remote\} \/>/)
  assert.match(card, /const target = large \? 'size-8' : 'size-5'/)
  assert.match(card, /onClick=\{\(e\) => e\.stopPropagation\(\)\}/, 'trocar de bolinha não abre a janela da sessão')
  assert.match(card, /<RequestBody request=\{request\} onDecide=\{onDecide\} onAnswer=\{onAnswer\} onOpen=\{onOpen\} onAlways=\{onAlways\} onTyping=\{onTyping\} \/>/)
  assert.match(card, /import \{ pickSession, sessionDots, STATE_COLOR \} from '\.\.\/lib\/session-overview'/)
})

test('tela Agentes: o resumo e as linhas vêm no topo da mesma rolagem; o celular monta o mesmo e sem clique', () => {
  const view = read('../../src/components/agents-view.tsx')
  assert.match(view, /sessionOverview\(tab\.sessions, requests, tab\.groups\)/)
  assert.match(view, /<AgentsTab \{\.\.\.tab\} lead=\{<SessionStrip overview=\{overview\} onFocus=\{tab\.onFocus\} \/>\} \/>/)
  assert.match(read('../../src/components/panel-view.tsx'), /<AgentsView groups=\{agentGroups\} requests=\{requests\}/)
  assert.match(read('../../src/components/agents-tab.tsx'), /\{lead\}\s*\{!groups\.length && empty\}/)
  const strip = read('../../src/components/session-strip.tsx')
  assert.match(strip, /onFocus=\{remote \? undefined : onFocus\}/, 'no celular a linha não é botão')
  assert.match(strip, /width=\{RING\}/)
  assert.match(strip, /const RING = 18/)
  assert.ok(!/animate-|infinite|transition-\[stroke/.test(strip), 'o anel é parado')
  assert.match(read('../../src/phone/notch-remote.tsx'), /<AgentsTab groups=\{agentGroups\} sessions=\{sessions\} now=\{now\} onFocus=\{NO_OP\} lead=\{<SessionStrip overview=\{sessionOverview\(sessions, requests, agentGroups\)\} onFocus=\{NO_OP\} \/>\} \/>/)
})
