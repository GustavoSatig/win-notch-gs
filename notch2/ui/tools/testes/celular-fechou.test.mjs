// Celular › Fechar apps do PC (parte 4): aviso no notch quando o celular fecha um app (mensagem phoneAppClose do host)
// Rodar (em notch2/ui): node --test tools/testes/celular-fechou.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

globalThis.window = globalThis.window ?? {}
const hook = await import('../../src/hooks/use-phone-app-close.ts')
const remote = await import('../../src/lib/remote.ts')
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')

test('parsePhoneAppClose: nome em texto e step close/kill passam', () => {
  assert.deepEqual(hook.parsePhoneAppClose({ type: 'phoneAppClose', name: 'WhatsApp', step: 'close' }), { name: 'WhatsApp', step: 'close' })
  assert.deepEqual(hook.parsePhoneAppClose({ type: 'phoneAppClose', name: 'Steam', step: 'kill' }), { name: 'Steam', step: 'kill' })
})

test('parsePhoneAppClose: nome que não é texto (PowerShell 5.1 manda {} no lugar de nulo) é ignorado', () => {
  for (const name of [{}, null, undefined, 12, ['x'], true]) assert.equal(hook.parsePhoneAppClose({ type: 'phoneAppClose', name, step: 'close' }), null, JSON.stringify(name))
  assert.equal(hook.parsePhoneAppClose({ type: 'phoneAppClose', name: '   ', step: 'close' }), null)
  assert.equal(hook.parsePhoneAppClose({ type: 'phoneAppClose', name: '', step: 'kill' }), null)
})

test('parsePhoneAppClose: nome cortado em 40 caracteres', () => {
  assert.equal(hook.APP_CLOSE_NAME_MAX, 40)
  const got = hook.parsePhoneAppClose({ type: 'phoneAppClose', name: 'x'.repeat(80), step: 'close' })
  assert.equal(got.name.length, 40)
  assert.equal(hook.parsePhoneAppClose({ type: 'phoneAppClose', name: 'y'.repeat(40), step: 'kill' }).name.length, 40)
})

test('parsePhoneAppClose: step inválido e tipo errado são ignorados', () => {
  for (const step of ['force', 'CLOSE', '', null, undefined, 1, {}]) assert.equal(hook.parsePhoneAppClose({ type: 'phoneAppClose', name: 'WhatsApp', step }), null, JSON.stringify(step))
  assert.equal(hook.parsePhoneAppClose({ type: 'shortcutRun', name: 'WhatsApp', step: 'close' }), null)
  assert.equal(hook.parsePhoneAppClose(null), null)
  assert.equal(hook.parsePhoneAppClose('x'), null)
})

test('cartão de 3 s: o aviso expira sozinho e o nome fica só em memória', () => {
  assert.equal(hook.APP_CLOSE_CARD_MS, 3000)
  const src = read('../../src/hooks/use-phone-app-close.ts')
  assert.match(src, /setTimeout\(\(\) => setItem\(null\), APP_CLOSE_CARD_MS\)/)
  assert.match(src, /clearTimeout\(timer\.current\)/)
  // o nome nunca vai a log, localStorage ou disco
  assert.doesNotMatch(src, /console\.|localStorage|sessionStorage|sendToHost|postMessage/)
})

test('texto do cartão e o mesmo lugar do cartão de atalho', () => {
  const card = read('../../src/components/shortcut-card.tsx')
  assert.ok(card.includes('Celular pediu para fechar ${appClose.name}'))
  assert.ok(card.includes('Celular fechou ${appClose.name} de vez'))
  const notch = read('../../src/components/notch.tsx')
  assert.ok(notch.includes('shortcutCard: Boolean(shortcutRun || appClose)'))
  assert.ok(notch.includes("card === 'shortcut' && (appClose || shortcutRun)"))
})

test('espelho: phoneAppClose fica no PC (skip) e o contrato tem a mensagem', () => {
  assert.equal(remote.MIRROR_KIND.phoneAppClose, 'skip')
  assert.ok(read('../../src/contracts/messages.ts').includes("{ type: 'phoneAppClose'; name: string; step: 'close' | 'kill' }"))
  assert.match(read('../../../CONTRATOS.md'), /\| `phoneAppClose` \| H->U \|/)
})
