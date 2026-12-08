// Leitor do stream-json do chat (lib/chat-stream.ts) com a amostra do claude -p (fixtures/chat-stream.jsonl, ids e textos trocados)
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const { applyStreamLine, replayTurn, emptyTurn, resultErrorKind } = await import('../../src/lib/chat-stream.ts')
const { contextPayload } = await import('../../src/lib/chat.ts')

const LINES = fs.readFileSync(new URL('./fixtures/chat-stream.jsonl', import.meta.url), 'utf8').split('\n').filter(Boolean)
const RESULT = JSON.parse(LINES.find((l) => l.includes('"type":"result"')))

test('o texto montado é igual ao result.result', () => {
  const turn = replayTurn(LINES)
  assert.equal(turn.done, true)
  assert.equal(turn.error, null)
  assert.equal(turn.text, RESULT.result)
  assert.ok(turn.text.includes('ação') && turn.text.includes('😀'))
})

test('init traz modelo, apiKeySource e sessão; result traz tokens e duração', () => {
  const turn = replayTurn(LINES)
  assert.equal(turn.model, 'claude-haiku-5-5')
  assert.equal(turn.apiKeySource, 'none')
  assert.equal(turn.sessionId, '00000000-0000-4000-8000-000000000001')
  assert.deepEqual(turn.tokens, { input: 2, output: 14, cacheRead: 0, cacheWrite: 852 })
  assert.equal(turn.durationMs, RESULT.duration_ms)
})

test('ao vivo: os pedaços somam antes do assistant e do result', () => {
  const deltas = LINES.filter((l) => l.includes('text_delta'))
  const partial = replayTurn(LINES.slice(0, LINES.indexOf(deltas[1]) + 1))
  assert.equal(partial.done, false)
  assert.equal(partial.text, 'Bom dia! Sua agenda de hoje ')
})

test('linha quebrada, não JSON ou de tipo desconhecido é ignorada', () => {
  const base = replayTurn(LINES.slice(0, 5))
  for (const bad of ['{"type":"stream_event","event":', 'texto solto', '', '{"type":"novidade","x":1}', '[1,2]', 'null', '{"type":"system","subtype":"status"}']) {
    assert.deepEqual(applyStreamLine(base, bad), base, bad)
  }
})

test('replay em lotes dá o mesmo estado que de uma vez', () => {
  let turn = emptyTurn()
  for (let i = 0; i < LINES.length; i += 3) turn = replayTurn(LINES.slice(i, i + 3), turn)
  assert.deepEqual(turn, replayTurn(LINES))
})

test('depois do result nada muda', () => {
  const done = replayTurn(LINES)
  assert.deepEqual(applyStreamLine(done, LINES[4]), done)
})

test('is_error com limite → limit; com login → login; outro → failed', () => {
  const err = (o) => replayTurn([JSON.stringify({ type: 'result', subtype: 'success', is_error: true, session_id: 'x', usage: {}, ...o })])
  assert.equal(err({ result: "Claude AI usage limit reached|1797109200" }).error, 'limit')
  assert.equal(err({ result: "You've hit your limit · resets 5pm" }).error, 'limit')
  assert.equal(err({ result: 'Erro qualquer', api_error_status: 429 }).error, 'limit')
  assert.equal(err({ result: 'Invalid API key · Please run /login' }).error, 'login')
  assert.equal(err({ result: 'Not logged in', api_error_status: null }).error, 'login')
  assert.equal(err({ result: 'x', api_error_status: 401 }).error, 'login')
  assert.equal(err({ result: 'Overloaded' }).error, 'failed')
  assert.equal(err({ result: 'x', is_error: false, subtype: 'error_max_turns' }).error, 'failed')
  assert.equal(resultErrorKind('qualquer coisa'), 'failed')
})

test('result com erro mantém o texto parcial', () => {
  const partial = replayTurn(LINES.slice(0, 6))
  const ended = applyStreamLine(partial, JSON.stringify({ type: 'result', is_error: true, result: 'Overloaded', usage: null }))
  assert.equal(ended.text, partial.text)
  assert.equal(ended.tokens, null)
})

test('contextPayload: tira a linha "Hoje:" e o hash só muda com o dia', () => {
  const a = contextPayload('Hoje: ter 08/12/2026, 14:05\nAgenda de hoje:\nNada na agenda hoje')
  const b = contextPayload('Hoje: ter 08/12/2026, 14:06\nAgenda de hoje:\nNada na agenda hoje')
  assert.equal(a.context, 'Agenda de hoje:\nNada na agenda hoje')
  assert.equal(a.hash, b.hash)
  assert.match(a.hash, /^[0-9a-f]{8}$/)
  assert.deepEqual(contextPayload('Hoje: ter 08/12/2026, 14:05'), { context: '', hash: null })
})
