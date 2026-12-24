// Claude › Ler o plano e escrever ao Claude (CC1): o pedido de plano e o formato 2 lidos do hook (lib/claude.ts), o pedido que a tela mostra,
// o motivo ao negar, "Outra resposta" e as mensagens ao host (lib/ask.ts). Sem React: o desenho está nas cenas (claude-plano.mjs)
// Rodar (em notch2/ui): node --test tools/testes/claude-cartao.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { parseRequests } = await import('../../src/lib/claude.ts')
const ask = await import('../../src/lib/ask.ts')

const base = { sessao: 's1', projeto: 'proj', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'ls', tipo: 'comando', criado: '2026-12-22T10:00:00.000Z' }
const raw = (id, extra = {}) => ({ id, ...base, ...extra })
const PLANO = { texto: '# Plano\n1. fazer', cortado: false, aprovar: true }

test('pedido de plano: tipo plano vira plan {text, cut, approvable}; formato 2 vira writable', () => {
  const [plano, comum, antigo] = parseRequests([
    raw('p1', { ferramenta: 'ExitPlanMode', tipo: 'plano', titulo: 'Plano pronto para revisar', alvo: 'Plano', plano: PLANO, formato: 2 }),
    raw('c1', { formato: 2, criado: '2026-12-22T10:00:01.000Z' }),
    raw('a1', { criado: '2026-12-22T10:00:02.000Z' }),
  ])
  assert.deepEqual(plano.plan, { text: '# Plano\n1. fazer', cut: false, approvable: true })
  assert.equal(plano.writable, true)
  assert.equal(plano.kind, 'plano')
  assert.equal(comum.plan, undefined)
  assert.equal(comum.writable, true)
  assert.equal(antigo.writable, false, 'hook antigo (sem formato): a interface não oferece texto')
})

test('plano cortado e plano sem aprovar vêm do hook; sem o objeto plano (hook de outra versão) o plano fica vazio e não aprovável', () => {
  const [cortado, vazio] = parseRequests([
    raw('p1', { tipo: 'plano', plano: { texto: 'x'.repeat(20000), cortado: true, aprovar: false }, formato: 2 }),
    raw('p2', { tipo: 'plano', criado: '2026-12-22T10:00:01.000Z' }),
  ])
  assert.deepEqual([cortado.plan.cut, cortado.plan.approvable, cortado.plan.text.length], [true, false, 20000])
  assert.deepEqual(vazio.plan, { text: '', cut: false, approvable: false })
  assert.equal(ask.planMode(cortado.plan), 'review')
  assert.equal(ask.planMode(vazio.plan), 'open', 'sem texto (espelho do celular): só abrir no Claude')
  assert.equal(ask.planNeedsApp(cortado.plan), true)
  assert.equal(ask.planNeedsApp(parseRequests([raw('p3', { tipo: 'plano', plano: PLANO, formato: 2 })])[0].plan), false)
  assert.match(ask.planAppReason(cortado.plan), /grande demais/)
  assert.match(ask.planAppReason({ text: 'x', cut: false, approvable: false }), /origem/)
})

test('o pedido da tela: o mais antigo; o tipo vem de plano > fila > pergunta > permissão', () => {
  const list = parseRequests([
    raw('b', { criado: '2026-12-22T10:00:05.000Z' }),
    raw('a', { tipo: 'plano', plano: PLANO, formato: 2, criado: '2026-12-22T10:00:01.000Z' }),
    raw('f', { tipo: 'fila', criado: '2026-12-22T10:00:09.000Z' }),
    raw('q', { perguntas: [{ pergunta: 'Q?', opcoes: [{ rotulo: 'A' }] }], criado: '2026-12-22T10:00:07.000Z' }),
  ])
  assert.equal(ask.currentAsk(list)?.id, 'a')
  assert.equal(ask.currentAsk([]), undefined)
  const kinds = Object.fromEntries(list.map((r) => [r.id, ask.askKind(r)]))
  assert.deepEqual(kinds, { a: 'plan', b: 'permission', q: 'question', f: 'queue' })
})

test('superfície: o plano conta como pergunta (cartão alto); fila e permissão como permissão; sem pedido, nada', () => {
  assert.equal(ask.surfaceRequest(false, false), 'none')
  assert.equal(ask.surfaceRequest(false, true), 'none')
  assert.equal(ask.surfaceRequest(true, true), 'question')
  assert.equal(ask.surfaceRequest(true, false), 'permission')
})

test('altura: permissão 62 e 112 com o motivo aberto; o plano divide o teto com o campo; estimativa dentro do teto', () => {
  assert.equal(ask.permissionHeight(false), 62)
  assert.equal(ask.permissionHeight(true), 112)
  const fechado = ask.planTextMaxHeight(360, false)
  const aberto = ask.planTextMaxHeight(360, true)
  assert.ok(fechado > aberto && aberto >= ask.PLAN_TEXT_MIN_H, `${fechado} > ${aberto}`)
  assert.equal(ask.planTextMaxHeight(360, false) - ask.planTextMaxHeight(360, true), ask.PLAN_FIELD_H)
  assert.equal(ask.planTextMaxHeight(100, true), ask.PLAN_TEXT_MIN_H, 'nunca abaixo do mínimo')
  const longo = { text: 'linha\n'.repeat(500), cut: false, approvable: true }
  const curto = { text: 'um plano pequeno', cut: false, approvable: true }
  assert.equal(ask.planPeekHeightGuess(longo, 360), 96 + 220, 'a estimativa para antes do teto (o cartão mede logo em seguida)')
  assert.equal(ask.planPeekHeightGuess(longo, 300), 300, 'e nunca passa do teto (o do dock é menor)')
  assert.ok(ask.planPeekHeightGuess(curto, 360) < 200)
})

test('texto digitado: aparado, de 1 a 2000 caracteres', () => {
  assert.equal(ask.askText('  oi  '), 'oi')
  assert.equal(ask.askText(''), null)
  assert.equal(ask.askText('  \n\t '), null)
  assert.equal(ask.askText('x'.repeat(2000))?.length, 2000)
  assert.equal(ask.askText('x'.repeat(2001)), null)
  assert.equal(ask.askText(`  ${'x'.repeat(2000)}  `)?.length, 2000, 'os espaços das pontas não contam')
})

test('outra resposta: na escolha única o texto é a resposta; na múltipla entra depois das marcadas, na ordem das opções', () => {
  const unica = { multi: false, options: [{ label: 'A', description: '' }, { label: 'B', description: '' }] }
  const multipla = { multi: true, options: [{ label: 'A', description: '' }, { label: 'B', description: '' }, { label: 'C', description: '' }] }
  assert.equal(ask.otherAnswer(unica, new Set(), ' use ROXO '), 'use ROXO')
  assert.equal(ask.otherAnswer(unica, new Set(['A']), 'ROXO'), 'ROXO', 'na única as opções marcadas não entram')
  assert.equal(ask.otherAnswer(multipla, new Set(['C', 'A']), 'e mais isto'), 'A, C, e mais isto')
  assert.equal(ask.otherAnswer(multipla, new Set(), 'só o texto'), 'só o texto')
  assert.equal(ask.otherAnswer(multipla, new Set(['A']), '   '), null)
  assert.equal(ask.otherAnswer(unica, new Set(), 'x'.repeat(2001)), null)
  assert.equal(ask.otherAnswer(multipla, new Set(['A', 'B', 'C']), 'x'.repeat(1995)), null, 'o total com as opções também passa de 2000')
})

test('mensagens ao host: o motivo só vai com Negar e com o hook novo; o texto livre só com o hook novo', () => {
  const novo = { id: 'r1', writable: true }
  const antigo = { id: 'r2', writable: false }
  assert.deepEqual(ask.decisionMessage(novo, 'permitir'), { type: 'permission', id: 'r1', decision: 'permitir' })
  assert.deepEqual(ask.decisionMessage(novo, 'terminal', 'texto'), { type: 'permission', id: 'r1', decision: 'terminal' }, 'motivo fora do Negar não vai')
  assert.deepEqual(ask.decisionMessage(novo, 'negar'), { type: 'permission', id: 'r1', decision: 'negar' })
  assert.deepEqual(ask.decisionMessage(novo, 'negar', 'agora não'), { type: 'permission', id: 'r1', decision: 'negar', message: 'agora não' })
  assert.deepEqual(ask.decisionMessage(antigo, 'negar', 'agora não'), { type: 'permission', id: 'r2', decision: 'negar' }, 'hook antigo: sem motivo (se perderia calado)')
  assert.deepEqual(ask.answerMessage(novo, { Q: 'A' }), { type: 'permission', id: 'r1', decision: 'responder', answers: { Q: 'A' } })
  assert.deepEqual(ask.answerMessage(novo, { Q: 'texto' }, ['Q']), { type: 'permission', id: 'r1', decision: 'responder', answers: { Q: 'texto' }, free: ['Q'] })
  assert.deepEqual(ask.answerMessage(novo, { Q: 'A' }, []), { type: 'permission', id: 'r1', decision: 'responder', answers: { Q: 'A' } }, 'lista vazia não vai')
  assert.deepEqual(ask.answerMessage(antigo, { Q: 'texto' }, ['Q']), { type: 'permission', id: 'r2', decision: 'responder', answers: { Q: 'texto' } })
})

test('campo de texto: só com o hook novo e fora da fila', () => {
  assert.equal(ask.canWriteAsk({ writable: true, queue: false }), true)
  assert.equal(ask.canWriteAsk({ writable: false, queue: false }), false)
  assert.equal(ask.canWriteAsk({ writable: true, queue: true }), false)
})

test('o notch.tsx pega o pedido de um lugar só (useAskPick → currentAsk) e não indexa requests[0] pela tela', () => {
  const src = readFileSync(new URL('../../src/components/notch.tsx', import.meta.url), 'utf8')
  assert.equal(/requests\[0\]/.test(src), false, 'use `ask` (useAskPick) em vez de requests[0]')
  assert.match(src, /useAskPick\(requests\)/)
  const hook = readFileSync(new URL('../../src/hooks/use-ask-pick.ts', import.meta.url), 'utf8')
  assert.match(hook, /currentAsk\(requests, choice\)/)
})

test('o texto que a pessoa digita nunca é guardado nem registrado pela interface', () => {
  for (const file of ['ask-text.tsx', 'plan-review.tsx', 'request-body.tsx']) {
    const src = readFileSync(new URL(`../../src/components/${file}`, import.meta.url), 'utf8')
    assert.equal(/console\.|localStorage|sessionStorage|indexedDB/.test(src), false, file)
  }
  const hooks = ['use-ask-extra.ts', 'use-answers.ts'].map((f) => readFileSync(new URL(`../../src/hooks/${f}`, import.meta.url), 'utf8')).join('\n')
  assert.equal(/console\.|localStorage|sessionStorage|indexedDB/.test(hooks), false)
})
