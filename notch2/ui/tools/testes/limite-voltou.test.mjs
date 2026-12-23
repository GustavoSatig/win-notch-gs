// "O limite do Claude voltou" (lib/limit-back.ts): horário de volta, passo do relógio e texto do aviso
// Rodar (em notch2/ui): node --test tools/testes/limite-voltou.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { limitUntil, stepLimitBack, parseUntilText, isModelLimit, loadPending, backCardVisible, BACK_DELAY_MS, BACK_FULL_WAIT_MS } = await import('../../src/lib/limit-back.ts')
const { alertTitle, LIMIT_BACK_TITLE } = await import('../../src/lib/usage.ts')
const { parseSessions, parseLimit } = await import('../../src/lib/claude.ts')

const MIN = 60_000
const H = 60 * MIN
const D = 24 * H
// Domingo, 20/12/2026, 12:00 (hora local)
const NOW = new Date(2026, 11, 20, 12, 0).getTime()
const at = (dia, h, m = 0) => new Date(2026, 11, dia, h, m).getTime()
const limit = (over = {}) => ({ since: NOW, until: undefined, untilText: '', detail: 'Você atingiu o limite', ...over })
const win = (id, percent, resetsAt) => ({ id, percent, resetsAt })

// ---------- limitUntil ----------

test('horário de hoje: vem do aviso (until)', () => {
  assert.equal(limitUntil(limit({ until: at(20, 17) }), [], NOW), at(20, 17))
})

test('horário de amanhã: o until já traz o dia', () => {
  assert.equal(limitUntil(limit({ until: at(21, 9) }), [], NOW), at(21, 9))
})

test('texto da semana "Mon 12:00am": a próxima segunda, à meia-noite', () => {
  // 20/12/2026 é domingo: segunda = dia 21, 00:00 (hoje 12:00, então amanhã à meia-noite)
  assert.equal(limitUntil(limit({ untilText: 'Mon 12:00am' }), [], NOW), at(21, 0))
  assert.equal(limitUntil(limit({ untilText: 'Thu 5pm' }), [], NOW), at(24, 17))
})

test('texto do mesmo dia da semana: se a hora já passou, vale a semana que vem', () => {
  assert.equal(parseUntilText('Sun 9am', NOW), at(27, 9))
  assert.equal(parseUntilText('Sun 5pm', NOW), at(20, 17))
})

test('texto com data: "Aug 8, 5pm" cai no ano que vem se já passou; sem hora não sabe', () => {
  assert.equal(parseUntilText('Dec 25, 5pm', NOW), at(25, 17))
  assert.equal(parseUntilText('Aug 8, 5pm', NOW), new Date(2027, 7, 8, 17).getTime())
  assert.equal(parseUntilText('Aug 8', NOW), null)
})

test('textos que não são horário: null', () => {
  for (const t of ['', '   ', 'limite', '17h', 'soon', 'Mon', 'Mon 99:00pm', '5']) assert.equal(parseUntilText(t, NOW), null, t)
})

test('sem horário nenhum: não avisa (null)', () => {
  assert.equal(limitUntil(limit(), [], NOW), null)
  assert.equal(limitUntil(limit(), [win('5h', 80, NOW + 2 * H)], NOW), null)
})

test('só pelo uso: janela em 99% ou mais dá a hora', () => {
  assert.equal(limitUntil(limit(), [win('5h', 99, NOW + 3 * H)], NOW), NOW + 3 * H)
  assert.equal(limitUntil(limit(), [win('5h', 100, NOW + 3 * H)], NOW), NOW + 3 * H)
})

test('duas janelas acabadas: vale a que volta mais tarde, mesmo com o horário do aviso', () => {
  assert.equal(limitUntil(limit(), [win('5h', 100, NOW + 3 * H), win('semana', 100, NOW + 2 * D)], NOW), NOW + 2 * D)
  assert.equal(limitUntil(limit({ until: NOW + 3 * H }), [win('5h', 100, NOW + 3 * H), win('semana', 100, NOW + 2 * D)], NOW), NOW + 2 * D)
  // janela que não acabou não conta; janela sem horário também não
  assert.equal(limitUntil(limit({ until: NOW + 3 * H }), [win('semana', 60, NOW + 2 * D), win('gasto', 100, null)], NOW), NOW + 3 * H)
})

test('limite de um modelo só (Opus): reconhecido pelo texto', () => {
  assert.equal(isModelLimit({ detail: 'You hit your Opus limit · resets Mon 12:00am', untilText: '' }), true)
  assert.equal(isModelLimit({ detail: 'Você atingiu o limite', untilText: '17h' }), false)
})

// ---------- stepLimitBack ----------

const seen = (p, over = {}) => stepLimitBack(p, { limit: limit({ until: NOW + 2 * H }), until: NOW + 2 * H, workedAt: null, stillFull: false, now: NOW + 1 * MIN, ...over })
const BACK = NOW + 2 * H

test('ao ver o limite guarda a volta e não avisa ainda', () => {
  const r = seen(null)
  assert.deepEqual(r.pending, { since: NOW, until: BACK })
  assert.equal(r.fire, false)
})

test('sem horário conhecido: nada guardado, nada de aviso', () => {
  const r = stepLimitBack(null, { limit: limit(), until: null, workedAt: null, stillFull: false, now: NOW + 10 * H })
  assert.deepEqual(r, { pending: null, fire: false })
})

test('avisa 60 s depois da volta, não antes', () => {
  const p = { since: NOW, until: BACK }
  const step = (now, over = {}) => stepLimitBack(p, { limit: null, until: null, workedAt: null, stillFull: false, now, ...over })
  assert.equal(step(BACK - 1).fire, false)
  assert.equal(step(BACK).fire, false)
  assert.equal(step(BACK + BACK_DELAY_MS - 1).fire, false)
  assert.equal(step(BACK + BACK_DELAY_MS).fire, true)
})

test('arquivo do limite apagado antes da hora: avisa do mesmo jeito', () => {
  // o hook apaga o claude-limite.json num PostToolUse; o aviso vem do que ficou guardado
  const r = stepLimitBack({ since: NOW, until: BACK }, { limit: null, until: null, workedAt: null, stillFull: false, now: BACK + 2 * MIN })
  assert.equal(r.fire, true)
})

test('um disparo só: depois de avisar fica "done" e não avisa de novo, nem com o mesmo limite à vista', () => {
  const first = stepLimitBack({ since: NOW, until: BACK }, { limit: null, until: null, workedAt: null, stillFull: false, now: BACK + 2 * MIN })
  assert.equal(first.fire, true)
  assert.equal(first.pending.done, true)
  const again = stepLimitBack(first.pending, { limit: null, until: null, workedAt: null, stillFull: false, now: BACK + 3 * MIN })
  assert.equal(again.fire, false)
  // o mesmo limite ainda aparecendo (aviso só com texto): não registra de novo
  const same = stepLimitBack(first.pending, { limit: limit({ until: BACK }), until: BACK, workedAt: null, stillFull: false, now: BACK + 3 * MIN })
  assert.equal(same.fire, false)
  assert.equal(same.pending.done, true)
})

test('limite novo depois de avisado registra de novo', () => {
  const done = { since: NOW, until: BACK, done: true }
  const r = stepLimitBack(done, { limit: limit({ since: BACK + 3 * H, until: BACK + 8 * H }), until: BACK + 8 * H, workedAt: null, stillFull: false, now: BACK + 3 * H })
  assert.deepEqual(r.pending, { since: BACK + 3 * H, until: BACK + 8 * H })
})

test('o uso lido depois da volta ainda marca cheio: espera até 10 min', () => {
  const p = { since: NOW, until: BACK }
  const step = (now) => stepLimitBack(p, { limit: null, until: null, workedAt: null, stillFull: true, now })
  assert.equal(step(BACK + 2 * MIN).fire, false)
  assert.equal(step(BACK + BACK_FULL_WAIT_MS - 1).fire, false)
  assert.equal(step(BACK + BACK_FULL_WAIT_MS).fire, true)
})

test('sessão terminou sem erro mais de 2 min depois do limite: cancela calado', () => {
  const p = { since: NOW, until: BACK }
  const r = stepLimitBack(p, { limit: null, until: null, workedAt: NOW + 30 * MIN, stillFull: false, now: BACK + 2 * MIN })
  assert.equal(r.fire, false)
  assert.equal(r.pending.done, true)
})

test('sessão que terminou logo depois do limite (2 min ou menos) não cancela', () => {
  const p = { since: NOW, until: BACK }
  assert.equal(stepLimitBack(p, { limit: null, until: null, workedAt: NOW + 2 * MIN, stillFull: false, now: BACK + 2 * MIN }).fire, true)
  assert.equal(stepLimitBack(p, { limit: null, until: null, workedAt: NOW - 5 * MIN, stillFull: false, now: BACK + 2 * MIN }).fire, true)
})

test('limite só do Opus: sessão que terminou bem (outro modelo) não cancela', () => {
  const opus = limit({ until: BACK, detail: 'You hit your Opus limit' })
  const first = stepLimitBack(null, { limit: opus, until: BACK, workedAt: null, stillFull: false, now: NOW })
  assert.equal(first.pending.modelOnly, true)
  const r = stepLimitBack(first.pending, { limit: null, until: null, workedAt: NOW + 30 * MIN, stillFull: false, now: BACK + 2 * MIN })
  assert.equal(r.fire, true)
})

test('reinício do notch no meio: o que ficou guardado continua valendo', () => {
  const saved = loadPending(JSON.stringify({ since: NOW, until: BACK }))
  assert.deepEqual(saved, { since: NOW, until: BACK })
  assert.equal(stepLimitBack(saved, { limit: null, until: null, workedAt: null, stillFull: false, now: BACK + 2 * MIN }).fire, true)
})

test('guardado com lixo vira null', () => {
  for (const raw of [null, '', 'x', '{}', '[]', '{"since":"a","until":1}', '{"since":1}']) assert.equal(loadPending(raw), null, String(raw))
})

test('mais de 12 h depois da volta: descarta sem avisar', () => {
  const r = stepLimitBack({ since: NOW, until: BACK }, { limit: null, until: null, workedAt: null, stillFull: false, now: BACK + 12 * H + MIN })
  assert.deepEqual(r, { pending: null, fire: false })
  // dentro das 12 h ainda avisa
  assert.equal(stepLimitBack({ since: NOW, until: BACK }, { limit: null, until: null, workedAt: null, stillFull: false, now: BACK + 11 * H }).fire, true)
})

test('o horário se atualiza com o mesmo limite à vista (janela de uso nova)', () => {
  const r = stepLimitBack({ since: NOW, until: BACK }, { limit: limit({ until: BACK }), until: BACK + 3 * H, workedAt: null, stillFull: false, now: NOW + 5 * MIN })
  assert.equal(r.pending.until, BACK + 3 * H)
})

test('o cartão dura 60 s pelo relógio lento', () => {
  assert.equal(backCardVisible(NOW, NOW), true)
  assert.equal(backCardVisible(NOW, NOW + 59_999), true)
  assert.equal(backCardVisible(NOW, NOW + 60_000), false)
  assert.equal(backCardVisible(NOW, NOW - 5000), true) // tick atrasado em relação ao aviso
})

// ---------- texto, sessão e limite ----------

test('texto do aviso: voltou; o aviso de nível segue como era', () => {
  assert.equal(alertTitle({ sourceName: 'Claude', windowLabel: '', percent: 0, back: true }), LIMIT_BACK_TITLE)
  assert.equal(LIMIT_BACK_TITLE, 'O limite do Claude voltou')
  assert.equal(alertTitle({ sourceName: 'Claude', windowLabel: '5 h', percent: 76 }), 'Claude · 5 h em 76%')
})

test('ClaudeSession.failed vem do erro do StopFailure', () => {
  const raw = (id, erro) => ({ id, estado: 'pronto', projeto: 'p', atualizado: new Date(NOW).toISOString(), fim: new Date(NOW).toISOString(), erro })
  const [a, b] = parseSessions([raw('a', 'rate_limit'), raw('b', null)], NOW + MIN)
  const byId = Object.fromEntries([a, b].map((s) => [s.id, s]))
  assert.equal(byId.a.failed, true)
  assert.equal(byId.b.failed, false)
})

test('parseLimit alimenta o limitUntil (horário já convertido pelo hook)', () => {
  const l = parseLimit({ desde: new Date(NOW).toISOString(), volta: new Date(BACK).toISOString(), voltaTexto: '', detalhe: 'x' }, NOW + MIN)
  assert.equal(limitUntil(l, [], NOW + MIN), BACK)
})
