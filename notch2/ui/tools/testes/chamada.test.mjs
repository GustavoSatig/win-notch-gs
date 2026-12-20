// Em chamada (lib/in-call.ts): quando vale e o que o aviso discreto pode mostrar
// Rodar (em notch2/ui): node --test tools/testes/chamada.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { callActive, discreetLabel } = await import('../../src/lib/in-call.ts')

const use = (name) => ({ name, icon: null })

test('em chamada = câmera em uso, ou microfone em uso por outro app', () => {
  assert.equal(callActive({ mic: [], cam: [] }, false), false)
  assert.equal(callActive({ mic: [use('Discord')], cam: [] }, false), true)
  assert.equal(callActive({ mic: [], cam: [use('Teams')] }, false), true)
  assert.equal(callActive({ mic: [use('Discord')], cam: [use('Discord')] }, false), true)
})

test('o teste de microfone do próprio notch não conta, mas a câmera conta sempre', () => {
  assert.equal(callActive({ mic: [use('Windows PowerShell')], cam: [] }, true), false)
  assert.equal(callActive({ mic: [use('Windows PowerShell')], cam: [use('Teams')] }, true), true)
  assert.equal(callActive({ mic: [], cam: [] }, true), false)
})

test('aviso discreto: só projeto e ferramenta, nunca o texto do pedido', () => {
  const request = { project: 'note-setup', tool: 'Bash', title: 'Rodando comando: rm segredo.txt', target: 'rm segredo.txt', questions: [{ text: 'Qual senha?' }] }
  const label = discreetLabel(request)
  assert.deepEqual(label, { project: 'note-setup', tool: 'Bash' })
  assert.doesNotMatch(JSON.stringify(label), /segredo|senha|Rodando/)
  assert.equal(discreetLabel({ project: 'x', tool: '' }).tool, 'Ferramenta')
})
