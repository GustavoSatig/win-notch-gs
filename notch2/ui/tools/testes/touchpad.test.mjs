// Celular › Touchpad e teclado: lógica pura da PWA (touchpad-logic.ts), aviso do notch (lib/screen-share.ts: modo "input"), mensagens do espelho e ajuste phone.touchpad
// Rodar (em notch2/ui): node --test tools/testes/touchpad.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const t = await import('../../src/phone/touchpad-logic.ts')
const share = await import('../../src/lib/screen-share.ts')
const remote = await import('../../src/lib/remote.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { SETTING_IDS } = await import('../../src/lib/settings-pages.ts')
const { searchSettings } = await import('../../src/lib/settings-index.ts')
const src = (p) => fs.readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8')

test('aceleração: devagar é fino, rápido chega a 4×, nunca passa disso', () => {
  assert.equal(t.gain(0), 1.1)
  assert.equal(t.gain(-3), 1.1)
  assert.equal(t.gain(Number.NaN), 1.1)
  assert.ok(t.gain(0.2) < t.gain(1))
  assert.equal(t.gain(50), 4)
  const slow = t.pointerDelta(3, 0, 16)
  const fast = t.pointerDelta(60, 0, 16)
  assert.ok(slow.x >= 3 && fast.x >= 60 * 2)
  assert.deepEqual(t.pointerDelta(0, 0, 16), { x: 0, y: 0 })
})

test('um dedo: toque curto parado clica; movimento move; passa do TAP_SLOP e não clica', () => {
  const g = t.newGesture()
  t.gestureDown(g, 1, 100, 100, 0)
  assert.deepEqual(t.gestureMove(g, 1, 102, 101, 10), [], 'tremida dentro do limite não move')
  assert.deepEqual(t.gestureUp(g, 1, 120), [{ k: 'c', b: 'l' }])
  // movendo
  t.gestureDown(g, 1, 100, 100, 1000)
  const out = [...t.gestureMove(g, 1, 130, 100, 1016), ...t.gestureMove(g, 1, 160, 100, 1032)]
  assert.ok(out.length >= 1 && out.every((e) => e.k === 'm' && e.x > 0))
  assert.deepEqual(t.gestureUp(g, 1, 1050), [], 'quem moveu não clica')
  // toque longo sem mexer e sem segurar o suficiente: não clica (passou do TAP_MS)
  t.gestureDown(g, 1, 0, 0, 2000)
  assert.deepEqual(t.gestureUp(g, 1, 2000 + t.TAP_MS + 50), [])
})

test('segurar: aperta o botão, o próximo movimento arrasta e soltar solta; cancelar também solta', () => {
  const g = t.newGesture()
  t.gestureDown(g, 1, 0, 0, 0)
  assert.deepEqual(t.gestureHold(g, t.HOLD_MS - 10), [])
  assert.deepEqual(t.gestureHold(g, t.HOLD_MS + 10), [{ k: 'd', b: 'l' }])
  assert.deepEqual(t.gestureHold(g, t.HOLD_MS + 50), [], 'só aperta uma vez')
  assert.ok(t.gestureMove(g, 1, 20, 0, t.HOLD_MS + 60).every((e) => e.k === 'm'))
  assert.deepEqual(t.gestureUp(g, 1, 900), [{ k: 'u', b: 'l' }])
  t.gestureDown(g, 1, 0, 0, 2000)
  t.gestureHold(g, 2000 + t.HOLD_MS + 5)
  assert.deepEqual(t.gestureCancel(g), [{ k: 'u', b: 'l' }], 'cancelar não deixa o botão preso')
  assert.equal(t.gestureCancel(g).length, 0)
  // dedo que se mexeu antes do tempo não vira arrasto
  t.gestureDown(g, 1, 0, 0, 5000)
  t.gestureMove(g, 1, 40, 0, 5100)
  assert.deepEqual(t.gestureHold(g, 5000 + t.HOLD_MS + 10), [])
})

test('dois dedos: toque = botão direito; descer rola (w), lado a lado rola na horizontal (h); três = meio', () => {
  const g = t.newGesture()
  t.gestureDown(g, 1, 100, 100, 0)
  t.gestureDown(g, 2, 160, 100, 5)
  assert.deepEqual(t.gestureUp(g, 1, 60), [])
  assert.deepEqual(t.gestureUp(g, 2, 70), [{ k: 'c', b: 'r' }])
  // rolagem
  t.gestureDown(g, 1, 100, 100, 1000)
  t.gestureDown(g, 2, 160, 100, 1005)
  const ev = []
  for (let i = 1; i <= 6; i++) {
    ev.push(...t.gestureMove(g, 1, 100, 100 + i * 12, 1010 + i * 16))
    ev.push(...t.gestureMove(g, 2, 160, 100 + i * 12, 1011 + i * 16))
  }
  assert.ok(ev.some((e) => e.k === 'w' && e.v > 0), 'dedos descendo = roda positiva')
  assert.ok(ev.every((e) => e.k !== 'm'), 'dois dedos nunca movem o ponteiro')
  assert.deepEqual(t.gestureUp(g, 1, 1200), [])
  assert.deepEqual(t.gestureUp(g, 2, 1210), [], 'quem rolou não clica')
  // horizontal: dedos indo para a direita = rolar para a esquerda (h negativo)
  t.gestureDown(g, 1, 100, 100, 3000)
  t.gestureDown(g, 2, 160, 100, 3005)
  const h = []
  for (let i = 1; i <= 6; i++) { h.push(...t.gestureMove(g, 1, 100 + i * 12, 100, 3010 + i * 16)); h.push(...t.gestureMove(g, 2, 160 + i * 12, 100, 3011 + i * 16)) }
  assert.ok(h.some((e) => e.k === 'h' && e.v < 0))
  t.gestureCancel(g)
  // três dedos
  t.gestureDown(g, 1, 0, 0, 5000); t.gestureDown(g, 2, 50, 0, 5001); t.gestureDown(g, 3, 100, 0, 5002)
  t.gestureUp(g, 1, 5040); t.gestureUp(g, 2, 5041)
  assert.deepEqual(t.gestureUp(g, 3, 5042), [{ k: 'c', b: 'm' }])
})

test('fila: movimentos e rodas seguidos se somam sem passar do limite; lote de no máximo 64', () => {
  let q = []
  for (let i = 0; i < 5; i++) q = t.pushEvent(q, { k: 'm', x: 100, y: -10 })
  assert.deepEqual(q, [{ k: 'm', x: 400, y: -40 }, { k: 'm', x: 100, y: -10 }])
  q = t.pushEvent(t.pushEvent([], { k: 'm', x: 5, y: 0 }), { k: 'c', b: 'l' })
  q = t.pushEvent(q, { k: 'm', x: 5, y: 0 })
  assert.equal(q.length, 3, 'o clique separa os movimentos (ordem preservada)')
  q = t.pushEvent(t.pushEvent([], { k: 'w', v: 700 }), { k: 'w', v: 700 })
  assert.equal(q.length, 2, 'roda passa de 1200 e fica em dois')
  q = t.pushEvent(t.pushEvent([], { k: 'w', v: 100 }), { k: 'h', v: 100 })
  assert.equal(q.length, 2, 'w e h não se misturam')
  const many = Array.from({ length: 150 }, () => ({ k: 'c', b: 'l' }))
  const { batch, rest } = t.takeBatch(many)
  assert.deepEqual([batch.length, rest.length], [64, 86])
})

test('texto: partido em pedaços de até 200 sem romper emoji; controle some, Enter e Tab ficam; apagar limita', () => {
  const evs = t.textEvents('a'.repeat(450))
  assert.deepEqual(evs.map((e) => e.s.length), [200, 200, 50])
  const emoji = t.textEvents('😀'.repeat(150))
  assert.ok(emoji.every((e) => e.s.length <= 200 && ![...e.s].some((ch) => ch.length === 1 && ch >= '\ud800' && ch <= '\udfff')))
  assert.equal(t.textEvents('a\u0007b\r\nc\td')[0].s, 'ab\nc\td')
  assert.deepEqual(t.textEvents('\u0007\u0001'), [])
  assert.deepEqual(t.textEvents('\ud800'), [])
  assert.equal(t.backspaceEvents(3).length, 3)
  assert.equal(t.backspaceEvents(500).length, 40)
  assert.deepEqual(t.backspaceEvents(-2), [])
})

test('teclas: a lista é a do injetor, tudo com rótulo; Win e Ctrl+Alt+Del não existem', () => {
  assert.equal(t.PAD_KEYS.length, 18)
  for (const k of t.PAD_KEYS) assert.ok(t.PAD_KEY_LABELS[k].label && t.PAD_KEY_LABELS[k].aria, k)
  assert.ok(!t.PAD_KEYS.includes('win') && !t.PAD_KEYS.some((k) => /del.*ctrl|ctrl/.test(k)))
  // a mesma lista da ponte (phone/input.js)
  const bridge = fs.readFileSync(new URL('../../../phone/input.js', import.meta.url), 'utf8')
  const list = bridge.match(/const KEYS = \[([^\]]*)\]/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1))
  assert.deepEqual([...t.PAD_KEYS].sort(), [...list].sort())
})

test('erros: cada resposta da ponte vira um motivo com texto; os que acabam a sessão estão na lista', () => {
  const cases = [
    [0, null, 'network'], [401, null, 'revoked'], [403, null, 'owner'], [409, 'fechado', 'closed'], [409, 'desligada', 'apioff'], [409, 'jogo', 'game'],
    [409, 'toque-desligado', 'off'], [409, 'ocupada', 'busy'], [409, 'parada', 'stopped'], [409, 'fisico', 'physical'], [409, 'bloqueada', 'locked'], [409, 'falhou', 'failed'],
    [409, 'qualquer', 'failed'], [429, 'ritmo', 'rate'], [429, 'limite', 'limit'], [502, 'captura', 'capture'], [502, 'host', 'server'], [504, 'velho', 'timeout'], [400, 'valor', 'invalid'], [413, null, 'invalid'], [500, null, 'server'],
  ]
  for (const [status, error, kind] of cases) assert.equal(t.touchErrorKind(status, error), kind, `${status} ${error}`)
  for (const kind of new Set(cases.map((c) => c[2]))) assert.ok(t.TOUCH_ERROR_TEXT[kind].length > 5, kind)
  for (const k of ['physical', 'stopped', 'game', 'off', 'busy']) assert.ok(t.ENDING_TOUCH_ERRORS.includes(k), k)
  for (const k of ['rate', 'locked', 'capture', 'invalid']) assert.ok(!t.ENDING_TOUCH_ERRORS.includes(k), k)
  assert.equal(t.IDLE_END_MS, 60000)
})

test('aviso do notch no modo "input": só on=true liga, textos próprios e a fonte da tela vale quando as duas estão ligadas', () => {
  const on = share.parseInputShare({ on: true, until: 1789000000000 })
  assert.deepEqual(on, { on: true, until: 1789000000000, screen: 0, control: true, mode: 'input' })
  for (const off of [{}, { on: false }, { on: 'true' }, { on: 1 }, { on: null }]) assert.deepEqual(share.parseInputShare(off), share.NO_SCREEN_SHARE, JSON.stringify(off))
  assert.equal(share.parseInputShare({ on: true, until: -4 }).until, 0)
  assert.equal(share.screenShareChipLabel(on), 'Controle pelo celular')
  assert.equal(share.screenShareHeadline(on), 'O celular está controlando o PC')
  assert.equal(share.screenShareWhich(on), 'Touchpad e teclado')
  assert.match(share.screenShareTitle(on), /touchpad e teclado/)
  assert.equal(share.screenShareStopLabel(on), 'Parar: o celular está controlando o PC')
  // o aviso da tela continua igual (sem `mode`)
  assert.equal(share.parseScreenShare({ on: true, control: true }).mode, undefined)
  assert.equal(share.screenShareChipLabel(share.parseScreenShare({ on: true, control: true })), 'Tela controlada')
  const hook = src('hooks/use-screen-share.ts')
  assert.ok(hook.includes("message.type === 'inputShare'") && hook.includes("send({ type: 'inputShareStop' })") && hook.includes('screenPart.on ? screenPart : inputPart'))
})

test('mensagens novas entram nas listas do espelho: inputShare só no PC (skip), inputShareStop só do PC (drop)', () => {
  const text = src('lib/remote.ts')
  assert.match(text, /\binputShare: 'skip'/)
  assert.match(text, /\binputShareStop: 'drop'/)
  const contract = src('contracts/messages.ts')
  assert.ok(contract.includes("{ type: 'inputShare'; on: boolean; until?: number }"))
  assert.ok(contract.includes("{ type: 'inputShareStop' }"))
})

test('ajuste phone.touchpad: desligado por padrão, só booleano true liga, independe dos outros, entra na busca', () => {
  assert.equal(DEFAULT_SETTINGS.phone.touchpad, false)
  assert.equal(normalizeSettings({}).phone.touchpad, false)
  for (const bad of ['sim', 1, null, 'true']) assert.equal(normalizeSettings({ phone: { touchpad: bad } }).phone.touchpad, false, JSON.stringify(bad))
  assert.deepEqual(normalizeSettings({ phone: { enabled: true, touchpad: true } }).phone, { enabled: true, screen: false, mirror: false, control: false, touchpad: true, screenMinutes: 5 })
  assert.ok(SETTING_IDS.includes('phone.touchpad'))
  assert.ok(searchSettings('touchpad', [], () => true).entries.some((e) => e.id === 'phone.touchpad'))
  assert.equal(searchSettings('touchpad', [], (c) => c !== 'phone').entries.some((e) => e.id === 'phone.touchpad'), false)
  const page = src('components/settings-phone-touchpad.tsx')
  assert.ok(page.includes('phone: { ...settings.phone, touchpad: !on }') && page.includes('disabled={!bridge}'))
})
