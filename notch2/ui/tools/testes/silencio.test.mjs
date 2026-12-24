// Avisos e tempo › Silêncio por 1 hora (parte 1 de 4): a fonte única que decide "quieto ou não" (tabela de motivos, união, prazo, JSON torto),
// o som calado num lugar só (bridge), o que fica retido no sino, o cartão ao sair, o menu rápido, a busca e o que o pedido do Claude nunca perde.
// Sem React: o desenho está na cena silencio.mjs
// Rodar (em notch2/ui): node --test tools/testes/silencio.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// localStorage e janela com host de mentira (o store lê e grava no localStorage; o bridge escolhe o transporte ao carregar)
const disk = new Map()
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) }
const posted = []
globalThis.window = { chrome: { webview: { postMessage: (m) => posted.push(m), addEventListener() {}, removeEventListener() {} } } }

const q = await import('../../src/lib/quiet.ts')
const store = await import('../../src/lib/quiet-store.ts')
const notices = await import('../../src/lib/notices.ts')
const bridge = await import('../../src/lib/bridge.ts')
const { resolveSurface, SELF_CARDS } = await import('../../src/lib/surface.ts')
const { resolveSurfaces, cardOwner, CARD_KINDS } = await import('../../src/lib/surface-owner.ts')
const stack = await import('../../src/lib/card-stack.ts')
const { SIZES, NO_AUTO_OPEN, quickMenuWidth } = await import('../../src/lib/notch-modes.ts')
const launcher = await import('../../src/lib/launcher.ts')
const keys = await import('../../src/lib/ask-keys.ts')

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const MIN = 60_000
const NOW = new Date(2026, 11, 24, 14, 40, 0).getTime()
const off = { game: false, call: false, focus: false, windows: false }
const on = (...names) => Object.fromEntries(Object.keys(off).map((k) => [k, names.includes(k)]))
const hour = { since: NOW, until: NOW + 60 * MIN }
const reset = () => {
  store.stopManual()
  store.setQuietInputs(off)
  store.clearHeld()
  posted.length = 0
}

// ---------- a tabela de motivos ----------

test('tabela: cada motivo liga as colunas do plano (som, avisos baixos, texto do pedido)', () => {
  const row = (s) => [s.muted, s.hush, s.discreet]
  assert.deepEqual(row(q.quietState(off, null, NOW)), [false, false, false])
  assert.deepEqual(row(q.quietState(on('game'), null, NOW)), [true, false, false], 'jogo: sem som, e as regras próprias do jogo ficam como estão')
  assert.deepEqual(row(q.quietState(on('call'), null, NOW)), [true, true, true], 'chamada: o único que esconde o texto do pedido')
  assert.deepEqual(row(q.quietState(off, hour, NOW)), [true, true, false])
  assert.deepEqual(row(q.quietState(on('focus'), null, NOW)), [true, true, false])
  assert.deepEqual(row(q.quietState(on('windows'), null, NOW)), [true, true, false])
})

test('vários motivos juntos valem pela união das colunas e o primeiro da ordem é o que a tela mostra', () => {
  const s = q.quietState(on('game', 'call', 'focus'), hour, NOW)
  assert.deepEqual(s.reasons, ['game', 'call', 'manual', 'focus'])
  assert.equal(s.reason, 'game')
  assert.deepEqual([s.muted, s.hush, s.discreet], [true, true, true])
  assert.equal(q.quietState(on('windows', 'focus'), null, NOW).reason, 'focus')
  assert.equal(q.quietState(on('windows'), hour, NOW).reason, 'manual')
  // jogo + foco: o foco liga o hush, o jogo sozinho não
  assert.equal(q.quietState(on('game', 'focus'), null, NOW).hush, true)
  assert.equal(q.quietState(on('game'), null, NOW).hush, false)
  // sem motivo: nenhum
  const none = q.quietState(off, null, NOW)
  assert.equal(none.reason, null)
  assert.deepEqual(none.reasons, [])
  assert.equal(none.until, null)
})

test('o Modo fino não é motivo: aparência, continua com som (a superfície cuida dele)', () => {
  assert.deepEqual(q.QUIET_ORDER, ['game', 'call', 'manual', 'focus', 'windows'])
  assert.ok(!q.QUIET_ORDER.includes('thin'))
})

test('prazo: vence no instante dele; sem prazo vale sempre; o until só aparece com o silêncio manual', () => {
  assert.equal(q.manualActive(hour, NOW), true)
  assert.equal(q.manualActive(hour, NOW + 60 * MIN - 1), true)
  assert.equal(q.manualActive(hour, NOW + 60 * MIN), false, 'no instante do fim já acabou')
  assert.equal(q.manualActive({ since: NOW, until: null }, NOW + 1000 * 60 * MIN), true)
  assert.equal(q.manualActive(null, NOW), false)
  assert.equal(q.quietState(off, hour, NOW + 61 * MIN).muted, false, 'vencido = sem silêncio')
  assert.equal(q.quietState(off, hour, NOW).until, NOW + 60 * MIN)
  assert.equal(q.quietState(off, { since: NOW, until: null }, NOW).until, null)
  assert.equal(q.quietState(on('call'), null, NOW).until, null)
  assert.equal(q.quietState(on('call'), hour, NOW + 61 * MIN).until, null, 'prazo vencido não aparece nem com outro motivo ligado')
})

test('texto: "até 15:40", minutos que faltam e a conferência no máximo a cada 60 s', () => {
  assert.equal(q.untilLabel(new Date(2026, 11, 24, 15, 40).getTime()), 'até 15:40')
  assert.equal(q.untilLabel(new Date(2026, 11, 24, 9, 5).getTime()), 'até 09:05')
  assert.equal(q.manualLine(null), 'Até eu desligar')
  assert.equal(q.chipLabel(NOW + 42 * MIN, NOW), '42 min')
  assert.equal(q.chipLabel(NOW + 30_000, NOW), '1 min', 'nunca "0 min"')
  assert.equal(q.chipLabel(null, NOW), '', 'sem prazo, só o ícone')
  assert.equal(q.nextCheckIn(hour, NOW, 60_000), 60_000, 'uma hora de prazo = volta de 60 s')
  assert.equal(q.nextCheckIn(hour, NOW + 60 * MIN - 5000, 60_000), 5020)
  assert.equal(q.nextCheckIn({ since: NOW, until: null }, NOW, 60_000), null)
  assert.equal(q.nextCheckIn(null, NOW, 60_000), null)
  assert.equal(q.nextCheckIn(hour, NOW + 2 * 60 * MIN, 60_000), null, 'já venceu: nada a agendar')
})

// ---------- o que fica guardado ----------

test('guardado: JSON torto, tipo errado ou prazo vencido = nada', () => {
  const none = { manual: null, heldSince: null }
  assert.deepEqual(q.loadQuiet(null, NOW), none)
  assert.deepEqual(q.loadQuiet('', NOW), none)
  assert.deepEqual(q.loadQuiet('{torto', NOW), none)
  assert.deepEqual(q.loadQuiet('null', NOW), none)
  assert.deepEqual(q.loadQuiet('[1,2]', NOW), none)
  assert.deepEqual(q.loadQuiet('"texto"', NOW), none)
  assert.deepEqual(q.loadQuiet(JSON.stringify({ manual: 'sim', heldSince: 'ontem' }), NOW), none)
  assert.deepEqual(q.loadQuiet(JSON.stringify({ manual: { since: 'x', until: 1 } }), NOW), none)
  assert.deepEqual(q.loadQuiet(JSON.stringify({ manual: { since: NOW, until: 'amanhã' } }), NOW), none)
  assert.deepEqual(q.loadQuiet(JSON.stringify({ manual: { since: NOW - 2 * 60 * MIN, until: NOW - 60 * MIN } }), NOW), none, 'prazo que passou com o notch fechado')
  assert.deepEqual(q.loadQuiet(JSON.stringify({ manual: hour, heldSince: NOW + 5 * MIN }), NOW), { manual: hour, heldSince: null }, 'heldSince no futuro não vale')
})

test('guardado: o que é válido volta inteiro (prazo ainda valendo e sem prazo)', () => {
  assert.deepEqual(q.loadQuiet(JSON.stringify({ manual: hour, heldSince: NOW - MIN }), NOW), { manual: hour, heldSince: NOW - MIN })
  const forever = { since: NOW - MIN, until: null }
  assert.deepEqual(q.loadQuiet(JSON.stringify({ manual: forever, heldSince: null }), NOW), { manual: forever, heldSince: null })
  assert.equal(q.QUIET_STORAGE_KEY, 'notch.quiet.v1')
})

// ---------- o store e o som calado num lugar só ----------

test('store: 1 hora a partir de agora, de novo = desliga, e o som sai do bridge só fora do silêncio', () => {
  reset()
  assert.equal(store.getQuiet().muted, false)
  bridge.send({ type: 'sound', kind: 'done' })
  assert.deepEqual(posted, [{ type: 'sound', kind: 'done' }], 'sem silêncio o som vai ao host')
  posted.length = 0

  store.startManual()
  const m = store.getManual()
  assert.ok(m && m.until !== null && Math.abs(m.until - Date.now() - 60 * MIN) < 5000, 'padrão = 1 hora')
  assert.equal(store.getQuiet().reason, 'manual')
  assert.equal(store.isMuted(), true)
  bridge.send({ type: 'sound', kind: 'done' })
  bridge.send({ type: 'sound', kind: 'attention' })
  bridge.send({ type: 'sound', kind: 'focus' })
  assert.deepEqual(posted, [], 'nenhum som em silêncio')
  bridge.send({ type: 'maintenance', action: 'restart' })
  assert.equal(posted.length, 1, 'o resto das mensagens passa')
  assert.ok(JSON.parse(disk.get('notch.quiet.v1')).manual, 'guardou')

  store.stopManual()
  assert.equal(store.getQuiet().muted, false)
  assert.equal(store.getManual(), null)
  posted.length = 0
  bridge.send({ type: 'sound', kind: 'done' })
  assert.equal(posted.length, 1)
  reset()
})

test('fim do foco: o próprio foco não cala o aviso dele; jogo, chamada e silêncio manual calam', () => {
  reset()
  // o que o onFocusDone do notch.tsx faz: tira o foco da conta e só então pede o som
  const focusEnds = () => {
    posted.length = 0
    store.setQuietInputs({ focus: false })
    bridge.send({ type: 'sound', kind: 'focus' })
    return posted.length
  }
  store.setQuietInputs({ focus: true })
  assert.equal(store.isMuted(), true)
  assert.equal(focusEnds(), 1, 'só o foco estava ligado: toca')
  for (const other of ['game', 'call']) {
    store.setQuietInputs({ focus: true, [other]: true })
    assert.equal(focusEnds(), 0, other)
    store.setQuietInputs({ [other]: false })
  }
  store.setQuietInputs({ focus: true })
  store.startManual()
  assert.equal(focusEnds(), 0, 'silêncio manual')
  assert.match(read('../../src/components/notch.tsx'), /setQuietInputs\(\{ focus: false \}\)[^\n]*\n\s*send\(\{ type: 'sound', kind: 'focus' \}\)/, 'nesta ordem no notch.tsx')
  reset()
})

test('store: "até eu desligar" não tem prazo e jogo, chamada e foco calam sem mexer no manual', () => {
  reset()
  store.startManual(null)
  assert.equal(store.getManual()?.until, null)
  assert.equal(store.getQuiet().until, null)
  assert.equal(store.getQuiet().reason, 'manual')
  store.stopManual()
  for (const reason of ['game', 'call', 'focus', 'windows']) {
    store.setQuietInputs({ [reason]: true })
    assert.equal(store.isMuted(), true, reason)
    assert.equal(store.getQuiet().reason, reason)
    store.setQuietInputs({ [reason]: false })
    assert.equal(store.isMuted(), false, reason)
  }
  reset()
})

test('store: assinantes só são chamados quando algo muda (a mesma referência enquanto nada muda)', () => {
  reset()
  let calls = 0
  const stop = store.subscribeQuiet(() => (calls += 1))
  const before = store.getQuiet()
  store.setQuietInputs({ call: false }) // igual: nada
  store.refreshQuiet()
  assert.equal(calls, 0)
  assert.equal(store.getQuiet(), before)
  store.setQuietInputs({ call: true })
  assert.equal(calls, 1)
  store.setQuietInputs({ call: true })
  assert.equal(calls, 1)
  store.setQuietInputs({ call: false })
  assert.equal(calls, 2)
  stop()
  reset()
})

test('store: o silêncio que começa marca heldSince; o fim sem cartão pendente zera no clearHeld', () => {
  reset()
  assert.equal(store.getHeldSince(), null)
  store.setQuietInputs({ call: true })
  const since = store.getHeldSince()
  assert.ok(since !== null && Math.abs(since - Date.now()) < 2000)
  store.setQuietInputs({ call: false })
  assert.equal(store.getHeldSince(), since, 'o microfone pisca: o começo continua o mesmo até o cartão ser resolvido')
  store.setQuietInputs({ call: true })
  assert.equal(store.getHeldSince(), since)
  store.setQuietInputs({ call: false })
  store.clearHeld()
  assert.equal(store.getHeldSince(), null)
  assert.equal(disk.get('notch.quiet.v1'), undefined, 'sem nada a guardar, a chave sai')
  reset()
})

// ---------- o que fica retido no sino ----------

test('retido: em silêncio o aviso entra no sino com held; lembrete e VPN nunca; reunião só no jogo', () => {
  const rule = (source, ...names) => q.isHeld(source, q.quietState(on(...names), null, NOW))
  for (const source of ['claude', 'battery', 'usage', 'agent', 'work', 'printer', 'game', 'email']) {
    assert.equal(rule(source, 'call'), true, source + ' em chamada')
    assert.equal(rule(source, 'focus'), true, source + ' no foco')
    assert.equal(rule(source, 'game'), true, source + ' no jogo')
    assert.equal(rule(source), false, source + ' sem silêncio')
  }
  assert.equal(q.isHeld('reminder', q.quietState(on('call', 'game'), hour, NOW)), false)
  assert.equal(q.isHeld('vpn', q.quietState(on('call', 'game'), hour, NOW)), false)
  assert.equal(rule('meeting', 'call'), false, 'a reunião atravessa o silêncio')
  assert.equal(rule('meeting', 'focus'), false)
  assert.equal(rule('meeting', 'game'), true, 'no jogo ela só entra no sino')
  assert.equal(q.isHeld('battery', q.quietState(off, hour, NOW)), true, 'silêncio manual')
})

test('pushNotice marca held e heldAt em silêncio e deixa limpo fora dele', () => {
  reset()
  const push = (id, source) => notices.pushNotice({ id, source, priority: 'normal', title: id, text: '', actions: [], at: 1 })
  const get = (id) => notices.getNotices().notices.find((n) => n.id === id)
  push('a', 'battery')
  assert.equal(get('a').held, undefined)
  store.setQuietInputs({ call: true })
  push('b', 'claude')
  push('c', 'reminder')
  push('d', 'meeting')
  push('e', 'vpn')
  assert.equal(get('b').held, true)
  assert.ok(Math.abs(get('b').heldAt - Date.now()) < 2000, 'heldAt é a chegada, não o `at` do fato')
  assert.equal(get('c').held, undefined, 'lembrete')
  assert.equal(get('d').held, undefined, 'reunião em chamada')
  assert.equal(get('e').held, undefined, 'vpn')
  store.setQuietInputs({ call: false, game: true })
  push('f', 'meeting')
  assert.equal(get('f').held, true, 'reunião no jogo')
  push('b', 'claude') // mesmo id substitui
  assert.equal(notices.getNotices().notices.filter((n) => n.id === 'b').length, 1)
  notices.clearNotices()
  reset()
})

test('contagem do cartão ao sair: só o retido, desde o começo, ainda não visto', () => {
  const list = [
    { id: 'a', held: true, at: 1000, title: 'NotchAPI terminou' },
    { id: 'b', held: true, at: 2000, title: 'Bateria baixa' },
    { id: 'c', at: 2500, title: 'não retido' },
    { id: 'd', held: true, at: 500, title: 'antes do silêncio' },
    { id: 'e', held: true, at: 3000, title: 'Fila mandada' },
  ]
  assert.deepEqual(q.heldSinceList(list, 1000, 0).map((n) => n.id), ['a', 'b', 'e'])
  assert.deepEqual(q.heldSinceList(list, 1000, 2000).map((n) => n.id), ['e'], 'o que o sino aberto já mostrou não conta')
  assert.deepEqual(q.heldSinceList(list, null, 0), [], 'sem começo, nada')
  assert.deepEqual(q.heldSinceList([], 1000, 0), [])
  assert.equal(q.heldLine([]), null, 'zero = nada a mostrar')
  assert.equal(q.heldLine([list[0]]), '1 aviso no silêncio · NotchAPI terminou')
  assert.equal(q.heldLine([list[0], list[1], list[4]]), '3 avisos no silêncio · Fila mandada', 'o último a chegar vai depois do ponto')
  // heldAt vale mais que `at` (a impressora traz a hora do fato, não a da chegada)
  const printer = { id: 'p', held: true, at: 100, heldAt: 5000, title: 'Impressão pronta' }
  assert.deepEqual(q.heldSinceList([printer], 4000, 0).map((n) => n.id), ['p'])
  assert.equal(q.heldLine([list[0], printer]), '2 avisos no silêncio · Impressão pronta')
})

// ---------- a superfície ----------

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false, game: false, focusRunning: false, claudeActive: false,
  dockPeek: false, attention: false, open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, dockOverflow: false, appPeek: false,
  request: 'none', done: 'none', meeting: false, reminder: false, sent: false, focusDone: false, vpnGame: false, keyOsd: false, phoneClip: false, screenshot: false, battery: false,
  usage: false, summary: false, printer: false, remotePower: false, altTab: false, screenView: false, screenCard: false, shortcutCard: false, scriptNotice: false, news: false, phoneInbox: false,
  held: false, quiet: false,
}
const s = (over) => resolveSurface({ ...NONE, ...over })

test('superfície: com `quiet` os avisos baixos somem; pedido, reunião, lembrete, foco e energia continuam', () => {
  for (const low of [{ done: 'plain' }, { done: 'next' }, { sent: true }, { battery: true }, { usage: true }, { summary: true }, { printer: true }]) {
    assert.equal(s({ ...low, quiet: true }).card, null, JSON.stringify(low))
    assert.ok(s(low).card, 'sem silêncio aparece: ' + JSON.stringify(low))
  }
  assert.equal(s({ request: 'permission', quiet: true }).card, 'permission')
  assert.equal(s({ request: 'question', quiet: true }).card, 'question')
  assert.equal(s({ meeting: true, quiet: true }).card, 'meeting')
  assert.equal(s({ reminder: true, quiet: true }).card, 'reminder')
  assert.equal(s({ focusDone: true, quiet: true }).card, 'focus')
  assert.equal(s({ remotePower: true, quiet: true }).card, 'remotePower')
  assert.equal(s({ keyOsd: true, quiet: true }).card, 'volume')
  assert.equal(s({ open: true, quiet: true }).card, 'panel')
  assert.equal(s({ menu: true, quiet: true }).card, 'menu')
})

test('cartão ao sair (held): abaixo do foco, acima do que sobra, não no Modo fino nem em silêncio', () => {
  assert.equal(s({ held: true }).card, 'held')
  assert.equal(s({ held: true, focusDone: true }).card, 'focus', 'o fim do foco vem antes')
  assert.equal(s({ held: true, vpnGame: true }).card, 'held')
  assert.equal(s({ held: true, battery: true }).card, 'held')
  assert.equal(s({ held: true, request: 'permission' }).card, 'permission')
  assert.equal(s({ held: true, meeting: true }).card, 'meeting')
  assert.equal(s({ held: true, open: true }).card, 'panel')
  assert.equal(s({ held: true, thin: true }).card, null, 'Modo fino: os avisos ficam no sino')
  assert.equal(s({ held: true, quiet: true }).card, null, 'ainda em silêncio: não é a hora')
  // Modo Dock: o cartão também vale
  assert.equal(s({ held: true, layout: 'dock' }).card, 'held')
})

test('held entra em todas as tabelas (tamanho, clique, cartão sozinho, pilha, dono)', () => {
  assert.deepEqual(SIZES.held, { w: 520, h: 54, r: 22 })
  assert.ok(NO_AUTO_OPEN.includes('held'), 'passar o mouse não abre o painel por cima do botão Ver')
  assert.ok(SELF_CARDS.includes('held'), 'aparece sozinho: o botão só responde depois da trava')
  assert.ok(CARD_KINDS.includes('held'))
  assert.equal(cardOwner('held', 'dock'), 'notch')
  assert.equal(stack.CARD_LABEL.held, 'Avisos retidos')
  // a pilha: quando o cartão de cima sai, o seguinte sobe
  const pend = stack.pendingCards({ ...NONE, layout: 'notch', meeting: true, held: true })
  assert.deepEqual(pend, ['meeting', 'held'])
  assert.deepEqual(stack.pendingCards({ ...NONE, held: true, focusDone: true }), ['focus', 'held'])
  // "Os dois": o cartão é do notch, o dock não mostra aviso
  const both = resolveSurfaces({ ...NONE, layout: 'both', held: true }, 'notch', 'notch')
  assert.equal(both.notch.card, 'held')
  assert.equal(both.dock.card, null)
})

test('menu rápido: o item do silêncio soma 38 px (e o do Modo fino, outros 38)', () => {
  globalThis.window.innerWidth = 1200
  const base = { multipleScreens: false, moved: false, canLayout: false }
  assert.equal(quickMenuWidth(base), 286 + 38 + 38)
  assert.equal(quickMenuWidth({ ...base, canGame: false }), 286 + 76 - 116)
})

// ---------- o pedido do Claude nunca perde o texto nem ganha som ----------

test('o pedido do Claude: o texto só some em chamada (discreet), nunca no silêncio manual, no foco ou no jogo', () => {
  for (const names of [['game'], ['focus'], ['windows']]) assert.equal(q.quietState(on(...names), null, NOW).discreet, false, names.join())
  assert.equal(q.quietState(off, hour, NOW).discreet, false)
  assert.equal(q.quietState(on('call'), null, NOW).discreet, true)
  assert.equal(q.quietState(on('call', 'focus'), hour, NOW).discreet, true)
  assert.equal(q.quietState(off, hour, NOW).muted, true, 'mas sem som')
  // as teclas do pedido seguem o texto escondido, não o silêncio
  const ask = { id: 'a1', writable: true, queue: false, plan: undefined, questions: undefined, danger: null, cut: false }
  const input = (discreet) => ({ on: true, ask, shown: true, discreet, extraOpen: false, settled: true })
  assert.deepEqual(keys.askKeysTarget(input(false)), { id: 'a1', allow: true })
  assert.equal(keys.askKeysTarget(input(true)), null)
})

test('notch.tsx e os hooks: `inCall` não decide mais nada do som nem do texto; o pedido soa só pelo bridge', () => {
  const notch = read('../../src/components/notch.tsx')
  assert.doesNotMatch(notch, /inCallNow/)
  assert.doesNotMatch(notch, /discreet=\{inCall\}/)
  assert.doesNotMatch(notch, /&& !?inCall\b/)
  assert.match(notch, /useQuiet\(\{ game, call: inCall, focus: focus\?\.phase === 'work', windowsFocus: settings\.quiet\.windowsFocus \}\)/, 'a pausa não silencia')
  const useQuiet = read('../../src/hooks/use-quiet.ts')
  assert.match(useQuiet, /const windows = windowsOn && windowsFocus\n/, 'o Foco do Windows só conta com o ajuste ligado')
  assert.match(useQuiet, /setQuietInputs\(\{ game, call, focus, windows \}\)/)
  assert.match(notch, /quiet: quiet\.hush,/)
  assert.match(notch, /held: Boolean\(held\)/)
  assert.match(notch, /discreet=\{quiet\.discreet\}/)
  assert.match(notch, /ask && quiet\.discreet && <DiscreetQuestionPeek/)
  assert.match(notch, /ask && !quiet\.discreet && ask\.plan/)
  assert.match(notch, /ask && !quiet\.discreet && !ask\.plan/)
  assert.match(notch, /quiet\.discreet \? SIZES\.permission/)
  assert.match(notch, /if \(askId && askId !== lastAsk\.current\) send\(\{ type: 'sound', kind: 'attention' \}\)/)
  assert.match(notch, /send\(\{ type: 'sound', kind: 'done' \}\)/)
  assert.match(notch, /send\(\{ type: 'sound', kind: 'focus' \}\)/, 'o fim do foco ainda pede o som; o bridge decide')
  assert.match(notch, /source: 'claude'/, '"terminou" vai para o sino')
  assert.match(read('../../src/hooks/use-limit-back.ts'), /send\(\{ type: 'sound', kind: 'attention' \}\)/)
  for (const f of ['use-limit-back.ts', 'use-reminders.ts', 'use-ask-keys.ts']) assert.doesNotMatch(read('../../src/hooks/' + f), /inCall/, f)
  assert.doesNotMatch(read('../../src/lib/surface.ts'), /inCall/)
  const bridgeSource = read('../../src/lib/bridge.ts')
  assert.match(bridgeSource, /message\.type === 'sound' && isMuted\(\)/)
  assert.doesNotMatch(read('../../src/lib/quiet-store.ts'), /from '\.\/(bridge|notices)'/, 'o store não importa o bridge nem o sino (fecharia um ciclo)')
  assert.doesNotMatch(read('../../src/lib/quiet.ts'), /from '\.\/(bridge|notices|quiet-store)'/)
})

test('em silêncio nenhum som sai, mas toda mensagem de som continua existindo no contrato', () => {
  reset()
  store.setQuietInputs({ call: true })
  for (const kind of ['done', 'attention', 'focus']) bridge.send({ type: 'sound', kind })
  assert.deepEqual(posted, [])
  store.setQuietInputs({ call: false })
  bridge.send({ type: 'sound', kind: 'attention' })
  assert.equal(posted.length, 1)
  reset()
})

// ---------- ligar e desligar: menu rápido, Avisos e busca ----------

test('menu rápido: item só ícone do silêncio, 1 clique liga 1 hora, de novo desliga', () => {
  const menu = read('../../src/components/quick-menu.tsx')
  assert.match(menu, /icon=\{BellOff\}/)
  assert.match(menu, /onSilence && <Item icon=\{BellOff\}[^\n]*iconOnly/)
  const card = read('../../src/components/quick-menu-card.tsx')
  assert.match(card, /if \(manual\) stopManual\(\)\s*else startManual\(QUIET_HOUR_MS \/ 60_000\)/)
  assert.equal(q.QUIET_HOUR_MS, 3_600_000)
})

test('Avisos: cabeçalho com "Silêncio 1 h" e, ligado, o prazo, "Até eu desligar" e "Desligar"; fonte claude e game com ícone e cor', () => {
  const view = read('../../src/components/notices-view.tsx')
  assert.match(view, /Silêncio 1 h/)
  assert.match(view, /Até eu desligar/)
  assert.match(view, /Desligar\n/)
  assert.match(view, /manualLine\(quiet\.until\)/)
  assert.match(view, /claude: Bot, game: Gamepad2/)
  assert.match(view, /claude: '#A78BFA', game: '#4ADE80'/)
  assert.match(view, /os avisos do próprio Windows continuam/i, 'o texto diz que o silêncio vale só para o notch')
  assert.match(read('../../src/lib/notices.ts'), /'reminder' \| 'claude' \| 'game'/)
  assert.match(read('../../src/components/panel-view.tsx'), /silent \? <BellOff size=\{14\.5\} \/> : <Bell size=\{14\.5\} \/>/)
})

test('busca: quiet.hour, quiet.hold e quiet.off (este só com o silêncio manual ligado)', () => {
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'x', caps: {} }
  const ctx = { caps, modules: {}, game: false, layout: 'notch', powerAvailable: false, muted: false }
  const ids = (text, c = ctx) => launcher.searchCommands(c, text).map((r) => r.id)
  assert.ok(ids('silêncio').includes('quiet.hour'))
  assert.ok(ids('silencio').includes('quiet.hold'))
  assert.ok(ids('calar').includes('quiet.hour'))
  assert.ok(!ids('').includes('quiet.off'), 'desligado: o comando de desligar não aparece')
  assert.ok(!ids('desligar o silencio').includes('quiet.off'))
  const on1 = { ...ctx, manualQuiet: true }
  assert.ok(ids('', on1).includes('quiet.off'))
  assert.ok(ids('desligar o silencio', on1).includes('quiet.off'))
  assert.equal(launcher.searchCommands(on1, 'silencio por').find((r) => r.id === 'quiet.hour')?.label, 'Silêncio por 1 hora')
  // sem o ">" o comando ainda é achado por uma palavra boa, e sem confundir com "Silenciar o som"
  assert.ok(launcher.suggestCommands(ctx, 'silêncio').some((r) => r.id === 'quiet.hour'))
  const hook = read('../../src/hooks/use-launcher-commands.ts')
  assert.match(hook, /case 'quiet\.hour':\s*return startManual\(QUIET_HOUR_MS \/ 60_000\)/)
  assert.match(hook, /case 'quiet\.hold':\s*return startManual\(null\)/)
  assert.match(hook, /case 'quiet\.off':\s*return stopManual\(\)/)
  assert.match(read('../../src/components/launcher-results.tsx'), /'quiet\.hour': BellOff/)
})

test('chip: só no silêncio manual e no Foco do Windows, ao lado do foco, na pílula e no dock', () => {
  const chip = read('../../src/components/silence-chip.tsx')
  assert.match(chip, /quiet\.reasons\.includes\('manual'\) \? 'manual' : quiet\.reasons\.includes\('windows'\) \? 'windows' : null/)
  assert.match(chip, /chipLabel\(until, now\.getTime\(\)\)/)
  assert.match(chip, /useClock\(\)/, 'relógio de minuto, sem animação')
  assert.match(chip, /<Remaining key=\{quiet\.until\} until=\{quiet\.until\} \/>/, 'o relógio nasce com o silêncio: um mais velho que o começo daria "61 min"')
  assert.doesNotMatch(chip, /animate|transition-\[|keyframes/)
  assert.match(read('../../src/components/closed-pill.tsx'), /<SilenceChip key="silence" onOpen=\{\(\) => onOpenPart\('notices'\)\} \/>/)
  const dock = read('../../src/components/dock-bar.tsx')
  assert.match(dock, /id === 'fps' && !noFixed && <SilenceChip onOpen=\{\(\) => onOpenPart\('notices'\)\} \/>/)
})
