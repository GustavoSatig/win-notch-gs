// Conexões › Tailscale pelo notch: leitura da mensagem do host, textos e o que apertar a chave faz, e as amarras entre as peças
// (capacidade, mensagens, tela do celular, ponte). Rodar (em notch2/ui): node --test tools/testes/tailscale.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const t = await import('../../src/lib/tailscale.ts')
const caps = await import('../../src/lib/capabilities.ts')
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const read = (p) => readFileSync(here(p), 'utf8')

test('parseTailscaleMessage: estados e motivos do contrato; o resto vira "sem Tailscale" ou erro', () => {
  assert.deepEqual(t.parseTailscaleMessage({ available: true, state: 'running', reason: null }), { available: true, state: 'running', reason: null })
  assert.deepEqual(t.parseTailscaleMessage({ available: true, state: 'stopped', reason: 'otherUser' }), { available: true, state: 'stopped', reason: 'otherUser' })
  assert.deepEqual(t.parseTailscaleMessage({ available: true, state: 'error', reason: 'timeout' }), { available: true, state: 'error', reason: 'timeout' })
  // motivo só vale em parado/erro
  assert.equal(t.parseTailscaleMessage({ available: true, state: 'running', reason: 'failed' }).reason, null)
  // fora do contrato
  assert.deepEqual(t.parseTailscaleMessage({ available: false, state: 'running' }), t.EMPTY_TAILSCALE)
  assert.deepEqual(t.parseTailscaleMessage({}), t.EMPTY_TAILSCALE)
  assert.equal(t.parseTailscaleMessage({ available: true, state: 'qualquer' }).state, 'error')
  assert.equal(t.parseTailscaleMessage({ available: true, state: 'stopped', reason: 'x' }).reason, null)
  // campos a mais (IP, e-mail) nunca passam para o estado
  const dirty = t.parseTailscaleMessage({ available: true, state: 'running', reason: null, ip: '100.1.2.3', email: 'a@b.c', host: 'PC' })
  assert.deepEqual(Object.keys(dirty).sort(), ['available', 'reason', 'state'])
})

test('describeTailscale: texto, aceso, trabalhando e o que o clique faz em cada estado', () => {
  const view = (state, reason = null) => t.describeTailscale({ available: true, state, reason })
  const row = (v) => [v.label, v.on, v.busy, v.next]
  assert.deepEqual(row(view('running')), ['Conectado', true, false, 'off'])
  assert.deepEqual(row(view('stopped')), ['Desconectado', false, false, 'on'])
  assert.deepEqual(row(view('needsLogin')), ['Entrar pelo app', false, false, null])
  assert.deepEqual(row(view('starting')), ['Conectando…', true, true, null])
  assert.deepEqual(row(view('busy')), ['Aguarde…', false, true, null])
  assert.deepEqual(row(view('error')), ['Sem resposta', false, false, 'on'])
  assert.deepEqual(row(view('stopped', 'otherUser')), ['Outro usuário', false, false, null])
  assert.deepEqual(row(view('error', 'otherUser')), ['Outro usuário', false, false, null])
  assert.match(view('needsLogin').hint, /abra o app do Tailscale/)
  assert.match(view('stopped', 'otherUser').hint, /Outro usuário do Windows controla o Tailscale/)
  assert.match(view('error', 'timeout').hint, /demorou demais/)
  assert.match(view('stopped', 'failed').hint, /Não deu certo/)
})

test('pressTailscale: liga direto; desliga direto ou pede confirmação com o celular ligado; travado não faz nada', () => {
  const view = (state, reason = null) => t.describeTailscale({ available: true, state, reason })
  assert.equal(t.pressTailscale(view('stopped'), false), 'on')
  assert.equal(t.pressTailscale(view('stopped'), true), 'on')
  assert.equal(t.pressTailscale(view('error'), false), 'on')
  assert.equal(t.pressTailscale(view('running'), false), 'off')
  assert.equal(t.pressTailscale(view('running'), true), 'confirm')
  for (const state of ['needsLogin', 'starting', 'busy']) assert.equal(t.pressTailscale(view(state), false), null, state)
  assert.equal(t.pressTailscale(view('stopped', 'otherUser'), false), null)
  assert.match(t.TAILSCALE_PHONE_WARNING, /O celular deixa de alcançar este PC até você ligar de novo aqui/)
})

test('capacidade tailscale: chave ausente vale "sim" (host antigo); false esconde', () => {
  const base = { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: {} }
  assert.equal(caps.can(base, 'tailscale'), true)
  assert.equal(caps.can({ ...base, caps: { tailscale: false } }, 'tailscale'), false)
  // o Linux declara false (a chave é do Windows)
  assert.match(read('../../../linux/capabilities.js'), /tailscale: false/)
})

test('o host e a interface falam as mesmas mensagens', () => {
  const messages = read('../../src/contracts/messages.ts')
  for (const m of ["type: 'tailscale'", "type: 'tailscaleWatch'", "type: 'tailscaleSet'"]) assert.ok(messages.includes(m), m)
  const hostMain = read('../../../host/notch2.ps1')
  assert.match(hostMain, /'tailscaleWatch', 'tailscaleSet'/)
  assert.match(hostMain, /tailscale\.ps1/)
  assert.match(hostMain, /Stop-Tailscale/)
  const hostCaps = read('../../../host/capabilities.ps1')
  assert.match(hostCaps, /tailscale\s+=\s+\{/)
  // a interface só manda estas duas mensagens, e só um booleano
  const hook = read('../../src/hooks/use-tailscale.ts')
  assert.equal((hook.match(/type: 'tailscaleSet'/g) ?? []).length, 3)
  assert.ok(!/delayMs|origin/.test(hook), 'espera e origem são só do pedido do celular (API)')
})

test('as telas: a chave só entra com a capacidade, a linha dos Ajustes sobrevive sem a ponte', () => {
  const quick = read('../../src/components/quick-toggles.tsx')
  const pillsHook = read('../../src/hooks/use-connection-pills.ts')
  assert.match(pillsHook, /useCan\('tailscale'\)/)
  // a pílula só entra com a capacidade (quickPillIds, central.test.mjs); sozinha ou com a VPN ela ocupa 1 das 3 colunas
  assert.match(pillsHook, /quickPillIds\(\{ quick, tailscale: canTailscale, vpn: showVpn \}\)/)
  assert.match(quick, /<TailscalePill editing=\{edit\.editing\}/) // a pílula mora numa vaga editável (EditSlot com key)
  // a confirmação é uma folha na coluna da direita (PanelSheet), com o papel de alertdialog no conteúdo
  assert.match(quick, /<PanelSheet title="Desligar o Tailscale"/)
  assert.match(read('../../src/components/quick-sheets.tsx'), /role="alertdialog"/)
  const settings = read('../../src/components/settings-phone.tsx')
  assert.match(settings, /useCan\('tailscale'\)/)
  assert.match(settings, /!canPhone/)
  const view = read('../../src/components/settings-view.tsx')
  assert.match(view, /useCan\('phone'\) \|\| canTailscale/)
  const index = read('../../src/lib/settings-index.ts')
  assert.match(index, /'phone\.tailscale':[^\n]*caps: \['tailscale'\]/)
})

test('celular: "Desconectar este note" só com confirmação, e a ponte e o host têm a ação', () => {
  const screen = read('../../src/phone/control.tsx')
  assert.match(screen, /tailscale\.down', confirm: true/)
  assert.match(screen, /Desconectar este note/)
  const logic = read('../../src/phone/control-logic.ts')
  assert.match(logic, /\| 'tailscale\.down'/)
  assert.match(logic, /ligar de novo, use o notch no PC \(Ajustes › Celular ou a fileira da aba Controle\)/)
  assert.ok(!/tailscale\.up/.test(screen + logic), 'o celular nunca liga: com o PC fora da tailnet nenhum pedido chega')
  assert.match(read('../../../phone/actions.js'), /\['tailscale\.down', \{ game: false, confirm: true \}\]/)
  assert.match(read('../../../host/api.ps1'), /'tailscale\.down'\s+= @\{ values = \$null; game = \$false \}/)
})
