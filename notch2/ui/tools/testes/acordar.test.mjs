// Acordar do sono do host (lib/wake.ts): o wake vira awake { id } no próximo quadro; o resto é ignorado. O ready avisa que a interface responde.
// Rodar (em notch2/ui): node --test tools/testes/acordar.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const { answerWake } = await import('../../src/lib/wake.ts')

test('wake: responde awake com o mesmo id, só no próximo quadro', () => {
  const sent = []
  const frames = []
  const handled = answerWake({ type: 'wake', id: 7 }, (m) => sent.push(m), (cb) => frames.push(cb))
  assert.equal(handled, true)
  assert.deepEqual(sent, [], 'ainda não desenhou nenhum quadro')
  assert.equal(frames.length, 1)
  frames[0]()
  assert.deepEqual(sent, [{ type: 'awake', id: 7 }])
})

test('cada wake novo gera a sua resposta, com o id dele', () => {
  const sent = []
  const run = (id) => answerWake({ type: 'wake', id }, (m) => sent.push(m), (cb) => cb())
  run(1)
  run(2)
  assert.deepEqual(sent, [{ type: 'awake', id: 1 }, { type: 'awake', id: 2 }])
})

test('outras mensagens do host e wake sem id válido são ignorados', () => {
  const sent = []
  let frames = 0
  const next = () => { frames++ }
  assert.equal(answerWake({ type: 'game', on: true }, (m) => sent.push(m), next), false)
  assert.equal(answerWake({ type: 'pointer', inside: false }, (m) => sent.push(m), next), false)
  assert.equal(answerWake({ type: 'wake' }, (m) => sent.push(m), next), false)
  assert.equal(answerWake({ type: 'wake', id: '3' }, (m) => sent.push(m), next), false)
  assert.equal(answerWake({ type: 'wake', id: NaN }, (m) => sent.push(m), next), false)
  assert.deepEqual(sent, [])
  assert.equal(frames, 0)
})

test('o ready do notch avisa wakeAck (sem isso o host não cobra a resposta) e o celular nunca manda awake', async () => {
  const click = fs.readFileSync(new URL('../../src/hooks/use-click-area.ts', import.meta.url), 'utf8')
  assert.match(click, /send\(\{ type: 'ready', wakeAck: true \}\)/)
  globalThis.window = globalThis.window ?? {}
  const remote = await import('../../src/lib/remote.ts')
  assert.equal(remote.RELAY_KIND.awake, 'drop')
  assert.equal(remote.MIRROR_KIND.wake, 'skip')
})

test('o hook do wake está montado no notch (e só nele)', () => {
  const notch = fs.readFileSync(new URL('../../src/components/notch.tsx', import.meta.url), 'utf8')
  assert.match(notch, /useWake\(\)/)
  const phone = fs.readFileSync(new URL('../../src/phone/notch-remote.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(phone, /useWake/)
})
