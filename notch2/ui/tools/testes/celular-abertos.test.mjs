// Celular › Fechar apps do PC (parte 3): tela "Abertos" do celular (lógica pura em src/phone/apps-logic.ts e o contrato da tela)
// Rodar (em notch2/ui): node --test tools/testes/celular-abertos.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const logic = await import('../../src/phone/apps-logic.ts')
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')

const id = (n) => n.toString(16).padStart(12, '0')
const raw = (n, over = {}) => ({ id: id(n), name: `App ${n}`, windows: 1, closing: false, canForce: false, where: 'window', processes: 1, ramMb: 100, state: null, closeOnly: false, ...over })
const item = (n, over = {}) => logic.parseRunning({ apps: [raw(n, over)] }).apps[0]

test('parseRunning: campos novos passam como vieram', () => {
  const data = logic.parseRunning({
    apps: [raw(1, { name: 'WhatsApp', windows: 0, where: 'tray', processes: 4, ramMb: 180, state: 'stillOpen', closing: true, canForce: true })],
    hidden: 7,
    problem: null,
  })
  assert.deepEqual(data.apps[0], { id: id(1), name: 'WhatsApp', windows: 0, closing: true, canForce: true, where: 'tray', processes: 4, ramMb: 180, state: 'stillOpen', closeOnly: false })
  assert.equal(data.hidden, 7)
  assert.equal(data.problem, null)
  for (const where of ['window', 'tray', 'background']) assert.equal(item(2, { where }).where, where)
  for (const state of ['closing', 'stillOpen', 'denied', 'reopened']) assert.equal(item(3, { state }).state, state)
})

test('parseRunning: valor fora da regra cai no padrão seguro e objeto nunca é desenhado', () => {
  // `{}` é o que o PowerShell 5.1 manda no lugar de nulo
  const a = item(1, { where: 'janela', state: 'estranho', processes: 0, ramMb: {}, windows: {}, closeOnly: 'sim', closing: 'x', canForce: 'x' })
  assert.deepEqual(a, { id: id(1), name: 'App 1', windows: 1, closing: false, canForce: false, where: 'background', processes: 1, ramMb: null, state: null, closeOnly: false })
  const b = item(2, { where: {}, state: {}, processes: 1000, ramMb: 1_000_000, windows: 1000 })
  assert.deepEqual([b.where, b.state, b.processes, b.ramMb, b.windows], ['background', null, 1, null, 1])
  const c = item(3, { name: 'x', ramMb: 1.5, processes: '4', windows: -1 })
  assert.deepEqual([c.ramMb, c.processes, c.windows], [null, 1, 1])
  for (const app of [a, b, c]) for (const v of Object.values(app)) assert.ok(v === null || typeof v !== 'object', 'só texto, número, booleano ou nulo')
  const d = logic.parseRunning({ apps: [], hidden: {}, problem: {} })
  assert.deepEqual([d.hidden, d.problem], [0, null])
  assert.equal(logic.parseRunning({ apps: [], hidden: -3 }).hidden, 0)
})

test('parseRunning: windows 0 vale; só fecha de vez quando está fechando, passou o tempo e o app não é só-fechar; limite de 80', () => {
  assert.equal(item(1, { windows: 0 }).windows, 0)
  assert.equal(item(2, { closing: true, canForce: true }).canForce, true)
  assert.equal(item(3, { closing: false, canForce: true }).canForce, false)
  assert.equal(item(4, { closing: true, canForce: true, closeOnly: true }).canForce, false)
  assert.equal(logic.RUNNING_PROBLEM_TEXT.jogo, 'Modo Jogo, jogo em tela cheia ou anti-cheat aberto: o notch não mexe em apps agora.')
  const many = logic.parseRunning({ apps: Array.from({ length: 120 }, (_, i) => raw(i)) })
  assert.equal(many.apps.length, 80)
  assert.equal(logic.parseRunning({ apps: [raw(1), raw(1), { ...raw(2), id: 'ZZ' }, { ...raw(3), name: '  ' }] }).apps.length, 1, 'repetido, id ruim e nome vazio saem')
})

test('groupRunning: três seções na ordem do host', () => {
  const apps = logic.parseRunning({
    apps: [raw(1, { where: 'window', name: 'Calculadora' }), raw(2, { where: 'tray', name: 'Discord' }), raw(3, { where: 'background', name: 'Pesado' }), raw(4, { where: 'window', name: 'Notas' }), raw(5, { where: 'background', name: 'Leve' }), raw(6, { where: 'tray', name: 'WhatsApp' })],
  }).apps
  const g = logic.groupRunning(apps)
  assert.deepEqual(g.window.map((a) => a.name), ['Calculadora', 'Notas'])
  assert.deepEqual(g.tray.map((a) => a.name), ['Discord', 'WhatsApp'])
  assert.deepEqual(g.background.map((a) => a.name), ['Pesado', 'Leve'], 'a ordem de RAM do host fica como veio')
  assert.deepEqual(logic.groupRunning([]), { window: [], tray: [], background: [] })
})

test('filterRunning: busca sem acento nem maiúscula e mantém a ordem', () => {
  const apps = logic.parseRunning({ apps: [raw(1, { name: 'Configurações' }), raw(2, { name: 'WhatsApp' }), raw(3, { name: 'Painel de Configuração do Som' }), raw(4, { name: 'Steam' })] }).apps
  assert.deepEqual(logic.filterRunning(apps, '').map((a) => a.name), apps.map((a) => a.name))
  assert.deepEqual(logic.filterRunning(apps, 'configuracoes').map((a) => a.name), ['Configurações'])
  assert.deepEqual(logic.filterRunning(apps, 'CONFIGURA').map((a) => a.name), ['Configurações', 'Painel de Configuração do Som'])
  assert.deepEqual(logic.filterRunning(apps, 'whats').map((a) => a.name), ['WhatsApp'])
  assert.deepEqual(logic.filterRunning(apps, 'zzz'), [])
})

test('textos do cartão: janelas, bandeja, memória e cada estado do pedido', () => {
  assert.equal(logic.runningLine(item(1, { where: 'window', windows: 2, ramMb: 320 })), '2 janelas · 320 MB')
  assert.equal(logic.runningLine(item(2, { where: 'window', windows: 1, ramMb: null })), '1 janela')
  assert.equal(logic.runningLine(item(3, { where: 'tray', windows: 0, processes: 4, ramMb: 180 })), 'Na bandeja · 4 processos · 180 MB')
  assert.equal(logic.runningLine(item(4, { where: 'background', processes: 1, ramMb: 2048 })), '1 processo · 2,0 GB')
  assert.equal(logic.runningLine(item(5, { state: 'closing', closing: true })), 'Fechando… pode estar perguntando no PC')
  assert.equal(logic.runningLine(item(6, { state: 'stillOpen', closing: true, where: 'tray' })), 'Continua aberto (foi para a bandeja)')
  assert.equal(logic.runningLine(item(7, { state: 'stillOpen', closing: true, where: 'window' })), 'Continua aberto')
  assert.equal(logic.runningLine(item(8, { state: 'denied', closing: true })), 'Sem permissão: roda como administrador')
  assert.equal(logic.runningLine(item(9, { state: 'reopened', closing: true })), 'Abriu de novo sozinho')
  // host antigo: sem `state`, "fechando" vira "continua" quando o Forçar já vale
  assert.equal(logic.cardState(item(10, { closing: true, canForce: false })), 'closing')
  assert.equal(logic.cardState(item(11, { closing: true, canForce: true })), 'stillOpen')
  assert.equal(logic.cardState(item(12)), null)
  assert.equal(logic.runningCountText(1), '1 app aberto')
  assert.equal(logic.runningCountText(23), '23 apps abertos')
  assert.equal(logic.hiddenAppsText(5), '5 apps protegidos não aparecem (notch, Windows, terminais, editores, anti-cheat).')
  assert.equal(logic.hiddenAppsText(1), '1 app protegido não aparece (notch, Windows, terminais, editores, anti-cheat).')
})

test('botão do cartão: Fechar, esperar, Fechar de vez; só-fechar nunca ganha o de vez', () => {
  assert.equal(logic.cardAction(item(1)), 'close')
  assert.equal(logic.cardAction(item(2, { state: 'closing', closing: true })), 'wait')
  assert.equal(logic.cardAction(item(3, { state: 'stillOpen', closing: true, canForce: true })), 'kill')
  assert.equal(logic.cardAction(item(4, { state: 'denied', closing: true, canForce: true })), 'kill')
  assert.equal(logic.cardAction(item(5, { state: 'reopened', closing: true })), 'close', 'abriu de novo: dá para pedir de novo')
  assert.equal(logic.cardAction(item(6, { state: 'stillOpen', closing: true, canForce: true, closeOnly: true })), 'close')
  assert.equal(logic.CLOSE_ONLY_TEXT, 'Este app só fecha pelo menu dele (Sair).')
})

test('as duas confirmações: textos exatos e o nome do app', () => {
  assert.equal(logic.closeConfirmTitle('WhatsApp'), 'Fechar WhatsApp?')
  assert.equal(logic.CLOSE_CONFIRM_TEXT, 'Pede para o app fechar, como o X da janela. Se tiver algo sem salvar, o app pergunta no PC.')
  assert.equal(logic.killConfirmTitle('WhatsApp'), 'Fechar WhatsApp de vez?')
  assert.equal(logic.killConfirmText(4), 'Encerra todos os processos do app (4), inclusive o da bandeja. O que não foi salvo se perde.')
})

test('closeOutcome: sumiu = fechou, reopened avisa, lista com problema espera e passa de 2 min esquece', () => {
  const at = 1_000_000
  const req = { id: id(1), name: 'WhatsApp', step: 'close', at }
  const there = logic.parseRunning({ apps: [raw(1, { name: 'WhatsApp' }), raw(2)] })
  const gone = logic.parseRunning({ apps: [raw(2)] })
  assert.deepEqual(logic.closeOutcome(req, there, at + 3000), { kind: 'pending' })
  assert.deepEqual(logic.closeOutcome(req, gone, at + 3000), { kind: 'closed', text: 'WhatsApp fechou.' })
  assert.deepEqual(logic.closeOutcome({ ...req, step: 'kill' }, gone, at + 3000), { kind: 'closed', text: 'WhatsApp fechado de vez.' })
  const reopened = logic.parseRunning({ apps: [raw(1, { name: 'WhatsApp', state: 'reopened', closing: true })] })
  assert.deepEqual(logic.closeOutcome({ ...req, step: 'kill' }, reopened, at + 9000), { kind: 'reopened', text: 'WhatsApp abriu de novo sozinho.' })
  const problem = { apps: [], hidden: 0, problem: 'sem-resposta' }
  assert.deepEqual(logic.closeOutcome(req, problem, at + 3000), { kind: 'pending' }, 'lista vazia por falha não prova que fechou')
  assert.equal(logic.CLOSE_FORGET_MS, 120_000)
  assert.deepEqual(logic.closeOutcome(req, there, at + 120_000), { kind: 'pending' })
  assert.deepEqual(logic.closeOutcome(req, there, at + 120_001), { kind: 'expired' })
  assert.deepEqual(logic.closeOutcome(req, gone, at + 130_000), { kind: 'expired' }, 'depois de 2 min nem diz mais "fechou"')
})

test('a tela: Fechar com 350 ms, Fechar de vez com ARM_MS e confirm só na 2ª confirmação; nada de console.log nem armazenamento', () => {
  const list = read('../../src/phone/running-list.tsx')
  assert.match(list, /const CLOSE_ARM_MS = 350/)
  assert.match(list, /armMs=\{kind === 'close' \? CLOSE_ARM_MS : ARM_MS\}/)
  // o `confirm: true` só existe no caminho do kill, que só roda no onOk da 2ª confirmação
  assert.equal((list.match(/confirm: true/g) ?? []).length, 1)
  assert.match(list, /kind === 'close' \? \(\{ action: 'running\.close', value: app\.id \}/)
  assert.match(list, /\{ action: 'running\.kill', value: app\.id, confirm: true \}/)
  assert.equal(/console\.|localStorage|sessionStorage/.test(list), false)
  // tocar no cartão não faz nada: nenhum onClick no <li> nem no texto
  assert.equal(/<li[^>]*onClick/.test(list), false)
  assert.match(list, /Mostrar/)
  assert.match(list, /Segundo plano \(/)
  const apps = read('../../src/phone/apps.tsx')
  assert.match(apps, /<RunningList /)
  assert.equal(/function RunningTab/.test(apps), false)
})
