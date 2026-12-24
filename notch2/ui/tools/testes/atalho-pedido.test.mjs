// Claude › Atalho para permitir e negar (CC4): quando o host deve registrar as teclas (tabela verdade do passo 1), a trava de 1,5 s, a conferência do aperto
// (id trocado, trava de clique, Permitir ainda bloqueado), as dicas dos botões, o estado nos Ajustes e a ligação nos arquivos (host, ponte do celular, cartão).
// Mão rápida › Responder pergunta pelo teclado (MR3): o canal com dois donos, os números da pergunta, a espera a cada passo e a pergunta cortada.
// Sem React: o desenho está nas cenas (claude-atalho.mjs e pergunta-teclado.mjs)
// Rodar (em notch2/ui): node --test tools/testes/atalho-pedido.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const keys = await import('../../src/lib/ask-keys.ts')
const { createAskKeysChannel } = await import('../../src/lib/ask-keys-channel.ts')
const { parseRequests } = await import('../../src/lib/claude.ts')
const { askKind } = await import('../../src/lib/ask.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { canAskKeys } = await import('../../src/lib/capabilities.ts')
const { MIRROR_KIND, RELAY_KIND, REMOTE_CAPS } = await import('../../src/lib/remote.ts')

const ok = { id: 'a1', writable: true, queue: false, plan: undefined, questions: undefined, danger: null, cut: false }
const input = (over = {}, ask = {}) => ({ on: true, ask: { ...ok, ...ask }, shown: true, discreet: false, extraOpen: false, settled: true, ...over })
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('tabela verdade: tudo certo e cartão parado = Negar e Permitir', () => {
  assert.deepEqual(keys.askKeysTarget(input()), { id: 'a1', allow: true })
})

test('antes de 1,5 s parado: só o Negar (allow false)', () => {
  assert.deepEqual(keys.askKeysTarget(input({ settled: false })), { id: 'a1', allow: false })
})

test('perigoso, de perigo não conferido (ausente) ou comando cortado: só o Negar, mesmo parado', () => {
  assert.deepEqual(keys.askKeysTarget(input({}, { danger: 'apaga arquivos' })), { id: 'a1', allow: false })
  assert.deepEqual(keys.askKeysTarget(input({}, { danger: undefined })), { id: 'a1', allow: false })
  assert.deepEqual(keys.askKeysTarget(input({}, { cut: true })), { id: 'a1', allow: false })
  assert.deepEqual(keys.askKeysTarget(input({}, { danger: 'x', cut: true })), { id: 'a1', allow: false })
})

test('nada registrado (null): ajuste ou capacidade desligados, sem pedido, cartão fora da tela, painel aberto, em chamada, campo aberto', () => {
  assert.equal(keys.askKeysTarget(input({ on: false })), null)
  assert.equal(keys.askKeysTarget(input({ ask: undefined })), null)
  assert.equal(keys.askKeysTarget(input({ shown: false })), null)
  assert.equal(keys.askKeysTarget(input({ discreet: true })), null)
  assert.equal(keys.askKeysTarget(input({ extraOpen: true })), null)
})

test('nada registrado: hook antigo, fila, plano, pergunta e o pedido lido da janela do Claude Desktop', () => {
  assert.equal(keys.askKeysTarget(input({}, { writable: false })), null)
  assert.equal(keys.askKeysTarget(input({}, { queue: true })), null)
  assert.equal(keys.askKeysTarget(input({}, { plan: { text: 'x', cut: false, approvable: true } })), null)
  assert.equal(keys.askKeysTarget(input({}, { questions: [{ question: 'q', header: 'h', multi: false, options: [] }] })), null)
  assert.equal(keys.askKeysTarget(input({}, { id: 'desk-123' })), null)
})

test('pedidos reais do hook: o comum de formato 2 com perigo conferido vale; o do hook antigo e o perigoso não liberam o Permitir', () => {
  const base = { sessao: 's1', projeto: 'proj', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'npm test', tipo: 'comando', criado: '2026-12-22T10:00:00.000Z' }
  const [normal, perigoso, naoConferido, antigo, cortado] = parseRequests([
    { id: 'n1', ...base, formato: 2, perigo: null },
    { id: 'p1', ...base, formato: 2, perigo: { motivo: 'apaga arquivos' }, criado: '2026-12-22T10:00:01.000Z' },
    { id: 'u1', ...base, formato: 2, criado: '2026-12-22T10:00:02.000Z' },
    { id: 'o1', ...base, perigo: null, criado: '2026-12-22T10:00:03.000Z' },
    { id: 'c1', ...base, formato: 2, perigo: null, alvoCortado: true, criado: '2026-12-22T10:00:04.000Z' },
  ])
  const t = (r) => keys.askKeysTarget({ ...input(), ask: r })
  assert.deepEqual(t(normal), { id: 'n1', allow: true })
  assert.deepEqual(t(perigoso), { id: 'p1', allow: false })
  assert.deepEqual(t(naoConferido), { id: 'u1', allow: false })
  assert.equal(t(antigo), null)
  assert.deepEqual(t(cortado), { id: 'c1', allow: false })
  assert.equal(askKind(normal), 'permission')
})

test('conferir o aperto: pedido trocado, sem alvo e a trava de clique de 350 ms', () => {
  const target = { id: 'a1', allow: true }
  assert.equal(keys.acceptAskKey(target, true, { id: 'a1', action: 'deny' }), true)
  assert.equal(keys.acceptAskKey(target, true, { id: 'a1', action: 'allow' }), true)
  assert.equal(keys.acceptAskKey(target, true, { id: 'a2', action: 'deny' }), false, 'o pedido trocou: aperto atrasado do pedido antigo')
  assert.equal(keys.acceptAskKey(null, true, { id: 'a1', action: 'deny' }), false, 'o cartão saiu da tela')
  assert.equal(keys.acceptAskKey(target, false, { id: 'a1', action: 'deny' }), false, 'a trava de clique ainda vale')
})

test('conferir o aperto: o Permitir bloqueado nunca passa, mesmo que o host avise', () => {
  const target = { id: 'a1', allow: false }
  assert.equal(keys.acceptAskKey(target, true, { id: 'a1', action: 'allow' }), false)
  assert.equal(keys.acceptAskKey(target, true, { id: 'a1', action: 'deny' }), true)
  assert.equal(keys.acceptAskKey({ id: 'a1', allow: true }, true, { id: 'a1', action: 'abrir' }), false, 'ação desconhecida')
})

test('dicas dos botões: só as teclas que o host registrou', () => {
  const on = { state: 'on', reason: null }
  assert.deepEqual(keys.askKeyHints({ id: 'a', allow: true }, on), { allow: true, deny: true })
  assert.deepEqual(keys.askKeyHints({ id: 'a', allow: false }, on), { allow: false, deny: true })
  assert.deepEqual(keys.askKeyHints(null, on), { allow: false, deny: false })
  assert.deepEqual(keys.askKeyHints({ id: 'a', allow: true }, { state: 'paused', reason: 'game' }), { allow: false, deny: false })
  assert.deepEqual(keys.askKeyHints({ id: 'a', allow: true }, { state: 'off', reason: null }), { allow: false, deny: false })
  assert.deepEqual(keys.askKeyHints({ id: 'a', allow: true }, { state: 'conflict', reason: 'allow' }), { allow: false, deny: true })
  assert.deepEqual(keys.askKeyHints({ id: 'a', allow: true }, { state: 'conflict', reason: 'deny' }), { allow: true, deny: false })
  assert.deepEqual(keys.askKeyHints({ id: 'a', allow: true }, { state: 'conflict', reason: 'both' }), { allow: false, deny: false })
})

test('os Ajustes: texto de cada estado', () => {
  const s = (on, state, reason = null) => keys.askKeysStatus(on, { state, reason })
  assert.equal(s(false, 'on').tone, 'off')
  assert.equal(s(true, 'on').tone, 'ok')
  assert.equal(s(true, 'idle').tone, 'off')
  assert.deepEqual(s(true, 'conflict', 'allow'), { text: 'Outro programa já usa Ctrl+Alt+Enter', tone: 'bad' })
  assert.deepEqual(s(true, 'conflict', 'deny'), { text: 'Outro programa já usa Ctrl+Alt+Backspace', tone: 'bad' })
  assert.equal(s(true, 'conflict', 'both').tone, 'bad')
  assert.deepEqual(s(true, 'paused', 'anticheat'), { text: 'Pausados: anti-cheat aberto', tone: 'warn' })
  assert.deepEqual(s(true, 'paused', 'game'), { text: 'Pausados: Modo Jogo', tone: 'warn' })
})

test('ajuste: ligado por padrão; só false desliga; chave ausente ou lixo = ligado', () => {
  assert.equal(DEFAULT_SETTINGS.askKeys, true)
  assert.equal(normalizeSettings({}).askKeys, true)
  assert.equal(normalizeSettings({ askKeys: false }).askKeys, false)
  assert.equal(normalizeSettings({ askKeys: 'não' }).askKeys, true)
})

test('capacidade: chave ausente ou false = sem atalho (host antigo e Linux)', () => {
  const caps = (map) => ({ platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: map })
  assert.equal(canAskKeys(caps({})), false)
  assert.equal(canAskKeys(caps({ askKeys: false })), false)
  assert.equal(canAskKeys(caps({ askKeys: true })), true)
  assert.match(read('../../../linux/capabilities.js'), /askKeys: false/)
})

test('o celular nunca registra nem recebe os atalhos (política de mensagens e de capacidades)', () => {
  assert.equal(RELAY_KIND.askKeys, 'drop')
  assert.equal(MIRROR_KIND.askKey, 'skip')
  assert.equal(MIRROR_KIND.askKeysState, 'skip')
  assert.equal(REMOTE_CAPS.askKeys, 'off')
  assert.ok(!/askKeys/.test(read('../../src/lib/remote-settings.ts')), 'o celular não mexe no ajuste')
})

test('ligação: o notch passa o cartão, a trava e os campos abertos; os botões mostram a dica; o hook não decide sozinho', () => {
  const notch = read('../../src/components/notch.tsx')
  assert.match(notch, /useAskKeys\(\{/)
  assert.match(notch, /shown: card === 'permission' \|\| dockSideKind === 'permission'/)
  assert.match(notch, /extraOpen: askExtra\.reasonOpen \|\| askExtra\.alwaysOpen/)
  assert.match(notch, /keyHints=\{askKeys\}/)
  const hook = read('../../src/hooks/use-ask-keys.ts')
  assert.match(hook, /useCardSettled\(/)
  assert.match(hook, /acceptAskKey\(/)
  assert.match(hook, /askKeysChannel\.set\('permission'/)
  const settled = read('../../src/hooks/use-card-settled.ts')
  assert.match(settled, /ASK_KEYS_SETTLE_MS/)
  assert.match(settled, /visibilitychange/)
  assert.match(settled, /message\.type === 'wake'/)
  const actions = read('../../src/components/permission-actions.tsx')
  assert.match(actions, /aria-keyshortcuts/)
  assert.match(actions, /ASK_KEY_NAMES/)
})

test('mensagens existem no contrato', () => {
  const m = read('../../src/contracts/messages.ts')
  assert.match(m, /type: 'askKey'; id: string; action: AskKeyAction/)
  assert.match(m, /type: 'askKeysState'/)
  assert.match(m, /type: 'askKeys'; id: string \| null; allow: boolean/)
})

// ---------- pergunta pelo teclado (MR3) ----------

const q = (over = {}) => ({ on: true, id: 'q1', step: 0, options: 3, multi: false, picked: 0, whole: true, blocked: false, settled: true, ...over })
const ON = { state: 'on', reason: null }

test('pergunta: os números vão até a quantidade de opções, no máximo 6; enviar só na de várias escolhas com algo marcado', () => {
  assert.deepEqual(keys.questionKeysTarget(q()), { id: 'q1', step: 0, options: 3, allow: false })
  assert.equal(keys.questionKeysTarget(q({ options: 6 })).options, 6)
  assert.equal(keys.questionKeysTarget(q({ options: 7 })).options, 6, 'da 7ª em diante, só clique')
  assert.equal(keys.questionKeysTarget(q({ multi: true })).allow, false, 'nada marcado: não envia')
  assert.equal(keys.questionKeysTarget(q({ multi: true, picked: 2 })).allow, true)
  assert.equal(keys.questionKeysTarget(q({ picked: 1 })).allow, false, 'escolha única não tem enviar')
})

test('pergunta: nada registrado antes de 1,5 s, cortada, com "Outra resposta" aberta, fora da tela ou sem opção', () => {
  for (const over of [{ settled: false }, { whole: false }, { blocked: true }, { on: false }, { options: 0 }, { id: '' }]) assert.equal(keys.questionKeysTarget(q(over)), null, JSON.stringify(over))
})

test('pergunta cortada: o texto rola ou o cartão passa do teto', () => {
  const size = { textFull: 40, textShown: 40, height: 200, maxHeight: 334 }
  assert.equal(keys.questionInView(size), true)
  assert.equal(keys.questionInView({ ...size, textFull: 41 }), true, '1 px é arredondamento')
  assert.equal(keys.questionInView({ ...size, textFull: 60 }), false)
  assert.equal(keys.questionInView({ ...size, height: 336 }), false)
})

test('quais pedidos aceitam os números: só pergunta de hook; fila, plano, permissão e a lida do Claude Desktop, não', () => {
  const ask = { id: 'q1', queue: false, plan: undefined, questions: [{ text: 'q', header: '', multi: false, options: [] }] }
  assert.equal(keys.canQuestionKeys(ask), true)
  assert.equal(keys.canQuestionKeys({ ...ask, id: 'desk-1' }), false)
  assert.equal(keys.canQuestionKeys({ ...ask, queue: true }), false)
  assert.equal(keys.canQuestionKeys({ ...ask, plan: { text: 'x', cut: false, approvable: true } }), false)
  assert.equal(keys.canQuestionKeys({ ...ask, questions: undefined }), false)
  assert.equal(keys.canQuestionKeys({ ...ask, questions: [] }), false)
})

test('selos: só o que o host registrou; número em conflito some e os outros ficam; AltGr e pausas apagam todos', () => {
  const target = { id: 'q1', step: 0, options: 3, allow: true }
  const hints = (state, reason = null, taken) => keys.questionKeyHints(target, { state, reason, taken })
  assert.deepEqual(hints('on'), { options: [1, 2, 3], send: true })
  assert.deepEqual(hints('conflict', 'options', [2]), { options: [1, 3], send: true })
  assert.deepEqual(hints('conflict', 'options'), { options: [], send: true }, 'sem dizer quais: nenhum')
  assert.deepEqual(hints('conflict', 'allow'), { options: [1, 2, 3], send: false }, 'conflito da outra tecla')
  assert.deepEqual(hints('conflict', 'both', [1]), { options: [2, 3], send: false })
  assert.deepEqual(hints('paused', 'altgr'), { options: [], send: false })
  assert.deepEqual(hints('idle'), { options: [], send: false })
  assert.deepEqual(keys.questionKeyHints(null, ON), { options: [], send: false })
  assert.equal(keys.questionKeyHints({ ...target, allow: false }, ON).send, false)
})

test('conferir o número: mesmo pedido, trava vencida, opção que existe e selo à vista', () => {
  const target = { id: 'q1', step: 0, options: 3, allow: false }
  const hints = keys.questionKeyHints(target, ON)
  const press = (option, over = {}) => ({ id: 'q1', action: 'option', option, ...over })
  assert.equal(keys.acceptQuestionKey(target, hints, true, press(1)), true)
  assert.equal(keys.acceptQuestionKey(target, hints, true, press(3)), true)
  for (const bad of [0, 4, 1.5, -1, undefined, '1']) assert.equal(keys.acceptQuestionKey(target, hints, true, press(bad)), false, String(bad))
  assert.equal(keys.acceptQuestionKey(target, hints, false, press(1)), false, 'trava de clique')
  assert.equal(keys.acceptQuestionKey(target, hints, true, press(1, { id: 'q2' })), false, 'pedido trocado')
  assert.equal(keys.acceptQuestionKey(null, hints, true, press(1)), false, 'passo novo, ainda na espera')
  assert.equal(keys.acceptQuestionKey(target, { options: [1, 3], send: false }, true, press(2)), false, 'sem selo não vale')
  assert.equal(keys.acceptQuestionKey(target, hints, true, { id: 'q1', action: 'allow' }), false, 'nada para enviar')
  assert.equal(keys.acceptQuestionKey({ ...target, allow: true }, { options: [], send: true }, true, { id: 'q1', action: 'allow' }), true)
  assert.equal(keys.acceptQuestionKey({ ...target, allow: true }, { options: [], send: true }, true, { id: 'q1', action: 'deny' }), false, 'pergunta não tem negar')
})

test('um número nunca permite nem nega o cartão de permissão', () => {
  assert.equal(keys.acceptAskKey({ id: 'a1', allow: true }, true, { id: 'a1', action: 'option', option: 1 }), false)
})

// Canal com o fim do ciclo na mão: `turn()` faz o que o queueMicrotask faria
function channel() {
  const sent = []
  let run = null
  const c = createAskKeysChannel((m) => sent.push(m), (fn) => { assert.equal(run, null, 'um envio por ciclo'); run = fn })
  return { set: c.set, sent, turn: () => { const fn = run; run = null; fn?.() } }
}

test('canal: o "nada" da permissão não solta os números da pergunta; sai uma mensagem só por ciclo', () => {
  const c = channel()
  c.set('permission', { id: 'a1', allow: false }); c.turn()
  assert.deepEqual(c.sent, [{ type: 'askKeys', id: 'a1', allow: false }], 'permissão: a mensagem de sempre, sem options')
  c.set('question', { id: 'q1', allow: false, options: 3 }); c.set('permission', null); c.turn()
  assert.deepEqual(c.sent.slice(1), [{ type: 'askKeys', id: 'q1', allow: false, options: 3 }], 'permissão → pergunta sem soltar no meio')
  c.set('permission', null); c.turn()
  assert.equal(c.sent.length, 2, 'nada mudou: nada enviado')
})

test('canal: marcar na de várias escolhas muda só o allow; passo novo solta; permissão ganha da pergunta que está saindo', () => {
  const c = channel()
  c.set('question', null); c.set('permission', null); c.turn()
  assert.equal(c.sent.length, 0, 'nada na tela desde o começo: nada a dizer')
  c.set('question', { id: 'q1', allow: false, options: 4 }); c.turn()
  c.set('question', { id: 'q1', allow: true, options: 4 }); c.turn()
  c.set('question', null); c.turn() // passo seguinte: a espera recomeça
  assert.deepEqual(c.sent, [
    { type: 'askKeys', id: 'q1', allow: false, options: 4 },
    { type: 'askKeys', id: 'q1', allow: true, options: 4 },
    { type: 'askKeys', id: null, allow: false },
  ])
  c.set('question', { id: 'q1', allow: false, options: 2 }); c.turn()
  c.set('permission', { id: 'a2', allow: false }); c.turn()
  assert.deepEqual(c.sent.at(-1), { type: 'askKeys', id: 'a2', allow: false }, 'pilha: a permissão da tela')
  c.set('question', null); c.turn()
  assert.equal(c.sent.length, 5, 'a pergunta saindo depois não mexe na permissão')
})

test('os Ajustes: número em conflito e AltGr em palavras', () => {
  const s = (state, reason, taken) => keys.askKeysStatus(true, { state, reason, taken })
  assert.deepEqual(s('conflict', 'options', [2]), { text: 'Outro programa já usa Ctrl+Alt+2', tone: 'bad' })
  assert.equal(s('conflict', 'options', [1, 2, 5]).text, 'Outro programa já usa Ctrl+Alt+1, 2 e 5')
  assert.equal(s('conflict', 'options').text, 'Outro programa já usa Ctrl+Alt+número')
  assert.deepEqual(s('paused', 'altgr'), { text: 'Pausados: AltGr em uso nesta pergunta', tone: 'warn' })
})

test('ligação da pergunta: só o cartão do notch passa as teclas; o painel não; a espera é por pedido e passo', () => {
  assert.match(read('../../src/components/notch.tsx'), /questionKeysOn = canAskKeys\(capabilities\) && settings\.askKeys && !quiet\.discreet/)
  assert.match(read('../../src/components/peeks.tsx'), /keys=\{canQuestionKeys\(request\)/)
  assert.ok(!/keys=/.test(read('../../src/components/request-body.tsx')), 'o painel fica sem teclas')
  const hook = read('../../src/hooks/use-question-keys.ts')
  assert.match(hook, /useCardSettled\(on \? `\$\{id\}\|\$\{step\}` : ''\)/)
  assert.match(hook, /askKeysChannel\.set\('question'/)
  const m = read('../../src/contracts/messages.ts')
  assert.match(m, /action: 'option'; option: number/)
  assert.match(m, /type: 'askKeys'; id: string \| null; allow: boolean; options\?: number/)
})
