// Claude › Atalho para permitir e negar (CC4): quando o host deve registrar as teclas (tabela verdade do passo 1), a trava de 1,5 s, a conferência do aperto
// (id trocado, trava de clique, Permitir ainda bloqueado), as dicas dos botões, o estado nos Ajustes e a ligação nos arquivos (host, ponte do celular, cartão).
// Sem React: o desenho está nas cenas (claude-atalho.mjs)
// Rodar (em notch2/ui): node --test tools/testes/atalho-pedido.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const keys = await import('../../src/lib/ask-keys.ts')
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
  assert.match(hook, /ASK_KEYS_SETTLE_MS/)
  assert.match(hook, /acceptAskKey\(/)
  assert.match(hook, /type: 'askKeys'/)
  assert.match(hook, /visibilitychange/)
  assert.match(hook, /message\.type === 'wake'/)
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
