// Usos › Avisos empilhados (parte 3 de 3): os cartões que esperam atrás do de cima (lib/card-stack.ts), o pedido escolhido pelo id, o contador, as bordas,
// e o que o atalho do pedido (Ctrl+Alt+Enter / Backspace) e a trava de clique fazem ao trocar de pedido. Sem React: o desenho está na cena avisos-pilha.mjs
// Rodar (em notch2/ui): node --test tools/testes/avisos-pilha.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { resolveSurface } = await import('../../src/lib/surface.ts')
const { resolveSurfaces } = await import('../../src/lib/surface-owner.ts')
const stack = await import('../../src/lib/card-stack.ts')
const keys = await import('../../src/lib/ask-keys.ts')
const { currentAsk } = await import('../../src/lib/ask.ts')

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false,
  game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
  open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, dockOverflow: false, appPeek: false, request: 'none', done: 'none',
  meeting: false, reminder: false, sent: false, focusDone: false, vpnGame: false, keyOsd: false, phoneClip: false, screenshot: false, phoneInbox: false, battery: false, usage: false, summary: false, printer: false,
  remotePower: false, altTab: false, screenView: false, screenCard: false, shortcutCard: false, scriptNotice: false, news: false, quiet: false, held: false,
}
const pend = (o) => stack.pendingCards({ ...NONE, ...o })
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const req = (id, extra = {}) => ({ id, writable: true, queue: false, plan: undefined, questions: undefined, danger: null, cut: false, ...extra })

test('a ordem é a de hoje: o primeiro da lista é o cartão que resolveSurface mostra', () => {
  const cases = [
    { request: 'permission', meeting: true, battery: true },
    { meeting: true, battery: true, usage: true },
    { request: 'question', done: 'plain', focusDone: true },
    { phoneInbox: true, done: 'next', sent: true, vpnGame: true },
    { shortcutCard: true, summary: true, printer: true, screenCard: true },
  ]
  for (const c of cases) {
    const list = pend(c)
    assert.equal(list[0], resolveSurface({ ...NONE, ...c }).card, JSON.stringify(c))
  }
})

test('pedido + reunião + bateria: três cartões, na prioridade de resolveSurface', () => {
  assert.deepEqual(pend({ request: 'permission', meeting: true, battery: true }), ['permission', 'meeting', 'battery'])
  assert.deepEqual(pend({ request: 'question', meeting: true, battery: true, usage: true }), ['question', 'meeting', 'battery', 'usage'])
  assert.deepEqual(pend({ meeting: true, battery: true }), ['meeting', 'battery'])
  assert.deepEqual(pend({}), [])
})

test('painel, menus, volume, Alt+Tab e energia do celular não contam (cobrem a tela por um momento)', () => {
  const cover = { open: true, menu: true, appMenu: true, trayMenu: true, powerMenu: true, dockOverflow: true, keyOsd: true, altTab: true, remotePower: true }
  assert.deepEqual(pend({ ...cover, request: 'permission', meeting: true }), ['permission', 'meeting'])
  assert.deepEqual(pend(cover), [])
  assert.equal(stack.pendingCards({ ...NONE, ...cover, layout: 'both' })[0], undefined)
})

test('em chamada e no Modo fino: bateria, uso, resumo, terminou e fila mandada ficam de fora; reunião e pedido continuam', () => {
  const all = { request: 'permission', meeting: true, battery: true, usage: true, summary: true, printer: true, done: 'plain', sent: true }
  assert.deepEqual(pend({ ...all, quiet: true }), ['permission', 'meeting'])
  assert.deepEqual(pend({ ...all, thin: true }), ['permission', 'meeting'])
})

test('Modo Jogo: pedido e "terminou" não aparecem; reunião e o resto seguem', () => {
  assert.deepEqual(pend({ game: true, request: 'permission', done: 'plain', meeting: true, battery: true }), ['meeting', 'battery'])
})

test('Modo Dock: "terminou" sem próximo vira trecho ao lado do Neko, não cartão; o pedido e a reunião contam', () => {
  assert.deepEqual(pend({ layout: 'dock', request: 'permission', done: 'plain', meeting: true, battery: true }), ['permission', 'meeting'])
  assert.deepEqual(pend({ layout: 'dock', done: 'next' }), ['done'])
})

test('"Os dois": o notch resolve como o Modo Notch e fica com os pedidos', () => {
  const input = { ...NONE, layout: 'both', request: 'permission', meeting: true }
  assert.deepEqual(stack.pendingCards(input), ['permission', 'meeting'])
  assert.equal(resolveSurfaces(input, 'notch', 'notch').notch.card, 'permission')
  assert.equal(resolveSurfaces(input, 'notch', 'notch').dock.card, null)
})

test('cada aviso da lista de apagar existe como cartão e some depois de entrar na lista (nenhum trava o laço)', () => {
  const flags = [
    ['permission', { request: 'permission' }], ['question', { request: 'question' }], ['done', { done: 'next' }], ['meeting', { meeting: true }],
    ['sent', { sent: true }], ['focus', { focusDone: true }], ['vpnGame', { vpnGame: true }], ['phoneClip', { phoneClip: true }], ['screenshot', { screenshot: true }], ['phoneInbox', { phoneInbox: true }],
    ['shortcut', { shortcutCard: true }], ['battery', { battery: true }], ['usage', { usage: true }], ['summary', { summary: true }], ['printer', { printer: true }], ['screenView', { screenCard: true }], ['news', { news: true }],
  ]
  for (const [card, flag] of flags) assert.deepEqual(pend(flag), [card], card)
  // permissão e pergunta dividem o campo request (a lista dos pedidos está em requests): num só pedido, um cartão a menos
  const everything = Object.assign({}, ...flags.map(([, f]) => f))
  assert.equal(pend(everything).length, flags.length - 1)
  assert.equal(new Set(pend(everything)).size, flags.length - 1)
})

test('cardStack: contagem, bordas (no máximo 2) e o que o contador e o chip mostram', () => {
  const none = stack.cardStack([], 0, 0)
  assert.deepEqual(none, stack.NO_STACK)
  const one = stack.cardStack(['permission'], 1, 0)
  assert.deepEqual([one.total, one.edges, stack.showsCounter(one), stack.showsMore(one)], [1, 0, false, false])
  const three = stack.cardStack(['permission'], 3, 1)
  assert.deepEqual([three.asks, three.index, three.total, three.edges, stack.showsCounter(three), stack.showsMore(three)], [3, 1, 3, 2, true, false])
  const mixed = stack.cardStack(['question', 'meeting', 'battery'], 2, 0)
  assert.deepEqual([mixed.asks, mixed.total, mixed.edges, mixed.others], [2, 4, 2, ['meeting', 'battery']])
  const notices = stack.cardStack(['meeting', 'battery'], 3, 2)
  assert.deepEqual([notices.asks, notices.total, notices.edges, stack.showsCounter(notices), stack.showsMore(notices)], [0, 2, 1, false, true])
  const huge = stack.cardStack(['permission'], 9, 20)
  assert.deepEqual([huge.edges, huge.index], [2, 8])
})

test('o chip "+2" tem o nome dos avisos na dica', () => {
  assert.equal(stack.moreTitle(['meeting', 'battery']), 'Também esperando: Reunião, Bateria')
  for (const kind of ['done', 'sent', 'focus', 'vpnGame', 'phoneClip', 'screenshot', 'phoneInbox', 'shortcut', 'usage', 'summary', 'printer', 'screenView', 'news']) assert.ok(stack.CARD_LABEL[kind], kind)
})

test('o pedido escolhido é guardado pelo id; sem escolha vale o mais antigo', () => {
  const list = [req('a'), req('b'), req('c')]
  assert.equal(currentAsk(list)?.id, 'a')
  assert.equal(currentAsk(list, null)?.id, 'a')
  assert.equal(currentAsk(list, { id: 'b', index: 1 })?.id, 'b')
  // a fila mudou de ordem: o id manda, não a posição
  assert.equal(currentAsk([req('c'), req('b'), req('a')], { id: 'b', index: 1 })?.id, 'b')
  assert.equal(currentAsk([req('c'), req('a'), req('b')], { id: 'b', index: 1 })?.id, 'b')
  assert.equal(currentAsk([], { id: 'b', index: 1 }), undefined)
})

test('pedido respondido no terminal enquanto estava escolhido: ocupa o lugar dele o que vinha depois (ou o último)', () => {
  assert.equal(currentAsk([req('a'), req('c')], { id: 'b', index: 1 })?.id, 'c')
  assert.equal(currentAsk([req('a'), req('b')], { id: 'c', index: 2 })?.id, 'b')
  assert.equal(currentAsk([req('c'), req('d')], { id: 'a', index: 0 })?.id, 'c')
  assert.equal(currentAsk([req('x')], { id: 'a', index: 5 })?.id, 'x')
})

test('as setas dão a volta nas pontas e partem do pedido que está na tela', () => {
  const list = [req('a'), req('b'), req('c')]
  assert.equal(stack.stepAsk(list, 'a', 1)?.id, 'b')
  assert.equal(stack.stepAsk(list, 'c', 1)?.id, 'a')
  assert.equal(stack.stepAsk(list, 'a', -1)?.id, 'c')
  assert.equal(stack.stepAsk(list, 'fantasma', 1)?.id, 'a')
  assert.equal(stack.stepAsk([], 'a', 1), undefined)
  assert.equal(stack.stepAsk([req('a')], 'a', 1)?.id, 'a')
})

test('o atalho só vale para o pedido escolhido na tela: a tecla do outro pedido é ignorada', () => {
  const input = (ask) => ({ on: true, ask, shown: true, discreet: false, extraOpen: false, settled: true })
  const onA = keys.askKeysTarget(input(req('a')))
  const onB = keys.askKeysTarget(input(req('b')))
  assert.deepEqual(onA, { id: 'a', allow: true })
  assert.deepEqual(onB, { id: 'b', allow: true })
  // o host avisou o aperto do pedido antigo depois da troca: o alvo agora é o B
  assert.equal(keys.acceptAskKey(onB, true, { id: 'a', action: 'allow' }), false)
  assert.equal(keys.acceptAskKey(onB, true, { id: 'a', action: 'deny' }), false)
  assert.equal(keys.acceptAskKey(onB, true, { id: 'b', action: 'deny' }), true)
})

test('trocar de pedido recomeça os 1,5 s: o Permitir volta a ficar bloqueado e só o Negar vale', () => {
  const input = (ask, settled) => ({ on: true, ask, shown: true, discreet: false, extraOpen: false, settled })
  assert.deepEqual(keys.askKeysTarget(input(req('a'), true)), { id: 'a', allow: true })
  assert.deepEqual(keys.askKeysTarget(input(req('b'), false)), { id: 'b', allow: false })
  assert.equal(keys.acceptAskKey({ id: 'b', allow: false }, true, { id: 'b', action: 'allow' }), false)
  // pedido de outro tipo (pergunta, plano, fila) escolhido nas setas: sem atalho nenhum
  assert.equal(keys.askKeysTarget(input(req('q', { questions: [{}] }), true)), null)
  assert.equal(keys.askKeysTarget(input(req('p', { plan: { text: 'x' } }), true)), null)
  assert.equal(keys.askKeysTarget(input(req('f', { queue: true }), true)), null)
})

test('trocar de pedido rearma a trava de 350 ms e o relógio dos 1,5 s pelo id (conferido no código)', () => {
  const notch = read('../../src/components/notch.tsx')
  assert.match(notch, /const armKey = card && SELF_CARDS\.includes\(card\) \? `\$\{card\}\|\$\{ask\?\.id \?\? ''\}\|/)
  assert.match(notch, /const armed = !armKey \|\| armedKey === armKey/)
  assert.match(read('../../src/hooks/use-ask-keys.ts'), /useCardSettled\(shown && ask \? ask\.id : ''\)/)
  const hook = read('../../src/hooks/use-card-settled.ts')
  assert.match(hook, /const key = `\$\{watching\}\|\$\{epoch\}`/)
  assert.match(hook, /return Boolean\(watching\) && settledKey === `\$\{watching\}\|\$\{epoch\}`/)
  // o campo do motivo e a linha do Sempre também são do id: trocar de pedido fecha
  assert.match(read('../../src/hooks/use-ask-extra.ts'), /if \(extra && extra\.id !== askId\) setExtra\(null\)/)
  assert.match(notch, /useAskExtra\(ask\?\.id\)/)
})

test('o desenho: bordas só no Modo Notch, contador e chip pelo estado da pilha, pedido novo sobe (sem animação no nível econômico)', () => {
  const notch = read('../../src/components/notch.tsx')
  assert.match(notch, /stack=\{docked \? 0 : stack\.edges\}/, 'no dock só o contador, sem bordas')
  assert.match(notch, /pending\[0\] === card/, 'a pilha só vale quando o cartão da tela é o de cima da lista')
  const surface = read('../../src/components/notch-surface.tsx')
  assert.match(surface, /Array\.from\(\{ length: stack \}/)
  assert.match(surface, /left: 12 \* \(i \+ 1\), right: 12 \* \(i \+ 1\)/, 'recuadas 12 e 24 px')
  assert.match(surface, /-5 \* \(i \+ 1\)/, 'faixas de 5 px dentro da margem de 30 px')
  const css = read('../../src/index.css')
  assert.match(css, /animation: ask-rise 160ms/)
  assert.match(css, /:root\[data-motion='economy'\] \.ask-rise \{\s*animation: none/)
  const bounds = read('../../src/lib/bounds.ts')
  assert.match(bounds, /GLOW_MARGIN = 30/, 'bounds.ts continua com a margem de 30 px (a fase não mexe nele)')
})

test('a fase não toca o host nem os ajustes', () => {
  const surface = read('../../src/lib/surface.ts')
  assert.doesNotMatch(surface, /card-stack/)
})

test('a escolha segue o pedido que está na tela: pedido novo não toma o lugar dele, e fila vazia volta ao mais antigo', () => {
  const [p1, p2, p3, p4] = ['p1', 'p2', 'p3', 'p4'].map((id) => req(id))
  const chosen = { id: 'p3', index: 2 }
  assert.equal(stack.settleChoice([p1, p2, p3], chosen), chosen, 'nada mudou: a mesma')
  const after = stack.settleChoice([p1, p2], chosen) // p3 respondido: sobe o p2
  assert.deepEqual(after, { id: 'p2', index: 1 })
  assert.equal(currentAsk([p1, p2, p4], after).id, 'p2', 'chegou o p4: o p2 continua na tela')
  assert.deepEqual(stack.settleChoice([p2, p4], after), { id: 'p2', index: 0 }, 'a posição acompanha')
  assert.equal(stack.settleChoice([], after), null)
  assert.equal(stack.settleChoice([p1, p2], null), null)
})
