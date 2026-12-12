// Celular › Atalhos: validação do editor (os mesmos casos do host, tools/testes/fixtures/atalhos-casos.json), normalização dos Ajustes,
// lista e andamento no celular, listas fechadas do espelho e igualdade das tabelas (TS, host e ponte)
// Rodar (em notch2/ui): node --test tools/testes/atalhos.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'

globalThis.window = globalThis.window ?? {}
const require = createRequire(import.meta.url)
const lib = await import('../../src/lib/shortcuts.ts')
const settingsLib = await import('../../src/lib/settings.ts')
const logic = await import('../../src/phone/shortcuts-logic.ts')
const control = await import('../../src/phone/control-logic.ts')
const remote = await import('../../src/lib/remote.ts')
const { ACTIONS } = require('../../../phone/actions.js')
const cases = JSON.parse(fs.readFileSync(new URL('./fixtures/atalhos-casos.json', import.meta.url), 'utf8'))
const hostText = fs.readFileSync(new URL('../../../host/shortcuts.ps1', import.meta.url), 'utf8')
const apiText = fs.readFileSync(new URL('../../../host/api.ps1', import.meta.url), 'utf8')

test('stepsProblem: todos os casos do host (mesmo arquivo do atalhos.test.ps1)', () => {
  assert.ok(cases.length >= 30)
  for (const c of cases) assert.equal(lib.stepsProblem(c.passos), c.problema, c.nome)
})

test('shortcutProblem: id, nome (1 a 24), ícone e passos', () => {
  const ok = { id: 'abcd1234', name: 'Modo trabalho', icon: 'briefcase', steps: [{ action: 'sound.volume', value: 30 }] }
  assert.equal(lib.shortcutProblem(ok), null)
  assert.equal(lib.shortcutProblem({ ...ok, id: 'ABCD1234' }), 'id')
  assert.equal(lib.shortcutProblem({ ...ok, id: 'abc' }), 'id')
  assert.equal(lib.shortcutProblem({ ...ok, name: '   ' }), 'nome')
  assert.equal(lib.shortcutProblem({ ...ok, name: 'x'.repeat(25) }), 'nome')
  assert.equal(lib.shortcutProblem({ ...ok, name: 'x'.repeat(24) }), null)
  assert.equal(lib.shortcutProblem({ ...ok, icon: 'skull' }), 'icone')
  assert.equal(lib.shortcutProblem({ ...ok, steps: [] }), 'vazio')
  assert.equal(lib.shortcutProblem({ ...ok, steps: 'x' }), 'vazio')
})

test('normalizeShortcuts: item inválido sai inteiro, id repetido sai, até 12, nome limpo', () => {
  const good = (id, name = 'x') => ({ id, name, icon: 'zap', steps: [{ action: 'media.next', value: null }] })
  assert.deepEqual(lib.normalizeShortcuts(null), [])
  assert.deepEqual(lib.normalizeShortcuts('x'), [])
  assert.deepEqual(lib.normalizeShortcuts([good('aaaaaaaa'), { id: 'x' }, null, good('aaaaaaaa', 'repetido'), { ...good('cccccccc'), steps: [{ action: 'media.next', value: 7 }] }, good('bbbbbbbb', ' Dois   nomes ')]), [good('aaaaaaaa'), good('bbbbbbbb', 'Dois nomes')])
  const twenty = Array.from({ length: 20 }, (_, i) => good(`aaaaaa${String(i).padStart(2, '0')}`))
  assert.equal(lib.normalizeShortcuts(twenty).length, 12)
})

test('normalizeSettings: shortcuts entra limpo e o padrão é lista vazia', () => {
  assert.deepEqual(settingsLib.normalizeSettings({}).shortcuts, [])
  assert.deepEqual(settingsLib.DEFAULT_SETTINGS.shortcuts, [])
  const s = settingsLib.normalizeSettings({ shortcuts: [{ id: 'abcd1234', name: 'A', icon: 'moon', steps: [{ action: 'wait', value: 2 }] }, { id: 'ruim' }] })
  assert.equal(s.shortcuts.length, 1)
  assert.equal(s.shortcuts[0].icon, 'moon')
})

test('newShortcutId: 8 letras/números e nunca repete um existente', () => {
  const id = lib.newShortcutId([])
  assert.match(id, /^[a-z0-9]{8}$/)
  let n = 0
  const seq = () => (n++ < 8 ? 0 : 0.5) // as 8 primeiras letras saem "aaaaaaaa", as seguintes mudam
  const next = lib.newShortcutId(['aaaaaaaa'], seq)
  assert.notEqual(next, 'aaaaaaaa')
  assert.match(next, /^[a-z0-9]{8}$/)
})

test('textos do passo e confirmação (game.on e windows.lock)', () => {
  assert.equal(lib.stepText({ action: 'sound.volume', value: 30 }), 'Volume em 30%')
  assert.equal(lib.stepText({ action: 'wait', value: 3 }), 'Esperar 3 s')
  assert.equal(lib.stepText({ action: 'app.open', value: 'Algum!AppID' }, 'Teams'), 'Abrir Teams')
  assert.ok(!lib.stepText({ action: 'app.open', value: 'Algum!AppID' }).includes('AppID'), 'o AppID nunca aparece')
  assert.equal(lib.shortcutNeedsConfirm({ steps: [{ action: 'avell.turbo' }, { action: 'game.on' }] }), true)
  assert.equal(lib.shortcutNeedsConfirm({ steps: [{ action: 'windows.lock' }] }), true)
  assert.equal(lib.shortcutNeedsConfirm({ steps: [{ action: 'sound.volume' }] }), false)
  assert.deepEqual(Object.keys(lib.SHORTCUT_EMOJI).sort(), [...lib.SHORTCUT_ICONS].sort())
})

test('tabelas iguais: passos e ícones do TS = shortcuts.ps1; ações do host existem na lista do api.ps1 e na ponte', () => {
  const block = hostText.slice(hostText.indexOf('$SHORTCUT_STEPS = [ordered]@{'), hostText.indexOf('$script:SHORTCUT_CLOCK'))
  const host = new Map([...block.matchAll(/'([\w.]+)'\s*=\s*@\{ game = \$(true|false); afterGame = \$(true|false)/g)].map((m) => [m[1], { game: m[2] === 'true', afterGame: m[3] === 'true' }]))
  assert.deepEqual([...host.keys()].sort(), [...lib.SHORTCUT_ACTIONS].sort())
  for (const [id, spec] of host) {
    assert.equal(lib.SHORTCUT_STEPS[id].game, spec.game, `${id}: game`)
    assert.equal(lib.SHORTCUT_STEPS[id].afterGame, spec.afterGame, `${id}: afterGame`)
  }
  const icons = /\$SHORTCUT_ICONS\s*=\s*([^\n]+)/.exec(hostText)[1].match(/'(\w+)'/g).map((s) => s.slice(1, -1))
  assert.deepEqual(icons, [...lib.SHORTCUT_ICONS])
  // cada passo de ação (menos app.open e wait, que são do próprio atalho) existe no $API_ACTIONS e no Modo Jogo do host
  const apiBlock = apiText.slice(apiText.indexOf('$API_ACTIONS = [ordered]@{'), apiText.indexOf('$API_MEDIA_ACTION'))
  for (const [id, spec] of host) {
    if (id === 'app.open' || id === 'wait') continue
    const m = new RegExp(`'${id.replace('.', '\\.')}'\\s*=\\s*@\\{[^}]*?game = \\$(true|false)`).exec(apiBlock)
    assert.ok(m, `${id} não está no api.ps1`)
    assert.equal(m[1] === 'true', spec.game, `${id}: o Modo Jogo diz outra coisa no api.ps1`)
  }
  assert.ok(ACTIONS.has('shortcut.run'))
  assert.match(apiBlock, /'shortcuts\.list'\s*=\s*@\{[^}]*quiet = \$true/)
  assert.match(apiBlock, /'shortcut\.run'\s*=\s*@\{[^}]*pattern = '\^\[a-z0-9\]\{8\}\\z'/)
})

test('parseShortcuts: ícone fora, id ruim, sem nome e repetido saem; problema conhecido', () => {
  const raw = { items: [{ id: 'abcd1234', name: ' Modo  trabalho ', icon: 'briefcase', confirm: false }, { id: 'abcd1234', name: 'r', icon: 'zap' }, { id: 'x', name: 'y', icon: 'zap' }, { id: 'efgh5678', name: 'z', icon: 'skull' }, { id: 'ijkl9012', name: '', icon: 'zap' }, { id: 'mnop3456', name: 'Jogo', icon: 'gamepad', confirm: true }], problem: 'bobagem' }
  assert.deepEqual(logic.parseShortcuts(raw), { items: [{ id: 'abcd1234', name: 'Modo trabalho', icon: 'briefcase', confirm: false }, { id: 'mnop3456', name: 'Jogo', icon: 'gamepad', confirm: true }], problem: null })
  assert.equal(logic.parseShortcuts({ items: [], problem: 'fechado' }).problem, 'fechado')
  assert.equal(logic.parseShortcuts(null), null)
  assert.equal(logic.parseShortcuts({ items: 'x' }), null)
})

test('andamento do atalho no celular: passo, erro, pronto; um por vez', () => {
  const run = { id: 'abcd1234', step: 2, total: 4, error: null, done: false }
  assert.equal(logic.progressText('Modo trabalho', run), 'Modo trabalho · passo 2 de 4')
  assert.equal(logic.progressText('Modo trabalho', { ...run, step: 4, done: true }), 'Modo trabalho: pronto')
  assert.match(logic.progressText('Modo trabalho', { ...run, error: 'falhou' }), /parou.*passo 2 de 4/)
  assert.match(logic.progressText('Jogo', { ...run, error: 'jogo' }), /Modo Jogo/)
  assert.equal(logic.isRunning(run, 'abcd1234'), true)
  assert.equal(logic.isRunning(run, 'outro999'), false)
  assert.equal(logic.isRunning({ ...run, done: true }, 'abcd1234'), false)
  assert.equal(logic.anyRunning(run), true)
  assert.equal(logic.anyRunning({ ...run, error: 'falhou' }), false)
  assert.equal(logic.anyRunning(null), false)
})

test('parsePc: shortcut conferido (id de 8, passo dentro do total) e o resto vira null', () => {
  const pc = (shortcut) => control.parsePc({ pc: { cpu: 1, shortcut }, problem: null, claude: { accounts: [] } }).pc.shortcut
  assert.deepEqual(pc({ id: 'abcd1234', step: 2, total: 4, error: null, done: false }), { id: 'abcd1234', step: 2, total: 4, error: null, done: false })
  assert.equal(pc({ id: 'abcd1234', step: 2, total: 4, error: 'texto livre', done: 1 }).error, null)
  for (const bad of [null, 'x', { id: 'ruim', step: 1, total: 1 }, { id: 'abcd1234', step: 5, total: 4 }, { id: 'abcd1234', step: 1, total: 9 }]) assert.equal(pc(bad), null, JSON.stringify(bad))
})

test('espelho: shortcutRun fica no PC (skip) e o contrato tem a mensagem', () => {
  assert.equal(remote.MIRROR_KIND.shortcutRun, 'skip')
  assert.equal(remote.REMOTE_CAPS.shortcuts, 'off')
  const contract = fs.readFileSync(new URL('../../src/contracts/messages.ts', import.meta.url), 'utf8')
  assert.ok(contract.includes("{ type: 'shortcutRun'; name: string; total: number }"))
})

test('cartão no notch: 3 s, só nome e quantidade de passos', () => {
  const hook = fs.readFileSync(new URL('../../src/hooks/use-shortcut-run.ts', import.meta.url), 'utf8')
  assert.match(hook, /SHORTCUT_CARD_MS = 3000/)
  const card = fs.readFileSync(new URL('../../src/components/shortcut-card.tsx', import.meta.url), 'utf8')
  assert.ok(card.includes('Atalho do celular: {run.name}'))
})
