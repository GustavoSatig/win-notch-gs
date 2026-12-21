// Central › App de cada botão (CC2): regras puras de lib/button-apps.ts e invariantes dos componentes.
// Rodar (em notch2/ui): node --test tools/testes/central-botoes.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'

const b = await import('../../src/lib/button-apps.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const require = createRequire(import.meta.url)

const read = (rel) => fs.readFileSync(new URL(`../../src/${rel}`, import.meta.url), 'utf8')
const SHARE = { kind: 'app', id: '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\ShareX\\ShareX.exe', name: 'ShareX' }

test('normalizeButtonApps: lixo vira vazio', () => {
  for (const raw of [undefined, null, 1, 'x', [], { snip: 'x' }, { snip: null }, { snip: [] }]) assert.deepEqual(b.normalizeButtonApps(raw), {}, JSON.stringify(raw))
})

test('normalizeButtonApps: alvo fora da lista (lock, avell), kind estranho e id ou nome inválidos saem', () => {
  const n = b.normalizeButtonApps({
    snip: SHARE,
    lock: SHARE,
    avell: SHARE,
    taskmgr: { kind: 'exe', id: 'a', name: 'A' },
    settings: { kind: 'app', id: 'x\ny', name: 'X' },
  })
  assert.deepEqual(n, { snip: SHARE })
  assert.deepEqual(b.normalizeButtonApps({ snip: { ...SHARE, id: '' } }), {})
  assert.deepEqual(b.normalizeButtonApps({ snip: { ...SHARE, id: 'a'.repeat(301) } }), {})
  assert.deepEqual(b.normalizeButtonApps({ snip: { ...SHARE, name: '' } }), {})
  assert.deepEqual(b.normalizeButtonApps({ snip: { ...SHARE, name: 'a'.repeat(81) } }), {})
  assert.deepEqual(b.normalizeButtonApps({ snip: { ...SHARE, name: 'Sha\u0007re' } }), {})
  assert.deepEqual(b.normalizeButtonApps({ snip: { ...SHARE, id: 7 } }), {})
})

test('normalizeButtonApps: kind known (Linux) vale e o nome sai aparado', () => {
  const n = b.normalizeButtonApps({ snip: { kind: 'known', id: 'flameshot', name: '  Flameshot ' } })
  assert.deepEqual(n, { snip: { kind: 'known', id: 'flameshot', name: 'Flameshot' } })
})

test('setButtonApp: troca, tira e nunca mexe no mapa de antes', () => {
  const before = { taskmgr: SHARE }
  const next = b.setButtonApp(before, 'snip', SHARE)
  assert.deepEqual(next, { taskmgr: SHARE, snip: SHARE })
  assert.deepEqual(before, { taskmgr: SHARE })
  assert.deepEqual(b.setButtonApp(next, 'snip', null), { taskmgr: SHARE })
  assert.deepEqual(b.setButtonApp({}, 'snip', null), {})
})

test('buttonTitle: dica de sempre sem app; com app ganha "· nome"', () => {
  assert.equal(b.buttonTitle('snip', undefined), 'Captura de tela')
  assert.equal(b.buttonTitle('taskmgr', null), 'Gerenciador de Tarefas')
  assert.equal(b.buttonTitle('settings', undefined), 'Configurações')
  assert.equal(b.buttonTitle('snip', SHARE), 'Captura de tela · ShareX')
})

test('defaultAppName: Windows com o nome do app do sistema; Linux "Automático"', () => {
  assert.equal(b.defaultAppName('snip', 'windows'), 'Captura de Tela')
  assert.equal(b.defaultAppName('taskmgr', 'windows'), 'Gerenciador de Tarefas')
  assert.equal(b.defaultAppName('settings', 'windows'), 'Configurações')
  for (const t of b.BUTTON_TARGETS) assert.equal(b.defaultAppName(t, 'linux'), 'Automático (o 1º que existir)')
})

test('launchNotice: só para launchResult com falha de um dos 3 botões', () => {
  const base = { target: 'snip', ok: false, reason: 'missing', app: 'ShareX', fallback: true }
  assert.equal(b.launchNotice(base), 'ShareX não foi achado · abri o padrão')
  assert.equal(b.launchNotice({ ...base, reason: 'failed' }), 'ShareX não abriu · abri o padrão')
  assert.equal(b.launchNotice({ ...base, fallback: false }), 'ShareX não foi achado')
  assert.equal(b.launchNotice({ ...base, app: null }), 'O app escolhido não foi achado · abri o padrão')
  assert.equal(b.launchNotice({ ...base, ok: true }), null)
  assert.equal(b.launchNotice({ ...base, target: 'lock' }), null)
  assert.equal(b.launchNotice({}), null)
})

test('normalizeLaunchOptions: ausente vale {}; só alvo conhecido, id e nome limpos, sem repetido', () => {
  assert.deepEqual(b.normalizeLaunchOptions(undefined), {})
  assert.deepEqual(b.normalizeLaunchOptions([]), {})
  const n = b.normalizeLaunchOptions({
    snip: [{ id: 'flameshot', name: 'Flameshot' }, { id: 'flameshot', name: 'de novo' }, { id: 'a\nb', name: 'X' }, { id: 'ksnip' }, null],
    lock: [{ id: 'x', name: 'X' }],
    taskmgr: 'x',
  })
  assert.deepEqual(n, { snip: [{ id: 'flameshot', name: 'Flameshot' }] })
})

test('toButtonApp: nome grande é cortado em 80; id grande não vale', () => {
  assert.equal(b.toButtonApp('app', 'x', 'a'.repeat(120)).name.length, 80)
  assert.equal(b.toButtonApp('app', 'a'.repeat(301), 'X'), null)
  assert.equal(b.toButtonApp('known', 'flameshot', '  '), null)
})

test('configurações: sem a chave buttonApps vale {} e a normalização limpa o que veio', () => {
  assert.deepEqual(normalizeSettings({}).buttonApps, {})
  assert.deepEqual(DEFAULT_SETTINGS.buttonApps, {})
  assert.deepEqual(normalizeSettings({ buttonApps: { snip: SHARE, lock: SHARE } }).buttonApps, { snip: SHARE })
  assert.deepEqual(normalizeSettings({ buttonApps: 'lixo' }).buttonApps, {})
})

test('selo "app": só existe com onPickApp, e fora do celular', () => {
  const edit = read('components/control-edit.tsx')
  assert.match(edit, /onPickApp && !hidden/, 'o selo depende de onPickApp e do item à mostra')
  assert.match(edit, /data-edit-app=\{id\}/)
  assert.match(edit, /title="Escolher o app que abre"/)
  assert.match(edit, /event\.stopPropagation\(\)/, 'o selo não esconde nem arrasta o item')
  // EditSlot continua devolvendo o item puro fora da edição e no celular
  assert.match(edit, /if \(!props\.edit\.editing \|\| remote\) return <>\{props\.children\}<\/>/)
  const panel = read('components/device-panel.tsx')
  assert.match(panel, /const canPickApp = !remote && Boolean\(edit\.onButtonAppsChange\)/, 'no celular nunca escolhe')
  assert.match(panel, /onPickApp=\{canPickApp && isButtonTarget\(id\)/, 'só Config., Tarefas e Captura têm o selo')
  assert.match(panel, /if \(pickTarget && \(!edit\.editing \|\| remote\)\) setPickTarget\(null\)/, 'sair da edição fecha a folha')
})

test('folha: sem animação em loop, com Esc (PanelSheet) e campo de texto pelo useTypingField', () => {
  const sheet = read('components/button-app-sheet.tsx')
  assert.doesNotMatch(sheet, /animate-|infinite|animation/)
  assert.match(sheet, /<PanelSheet/)
  assert.match(sheet, /useTypingField\(onTyping\)/)
  assert.match(sheet, /watch\(true\)/)
  assert.match(sheet, /return \(\) => watch\(false\)/)
  assert.match(sheet, /Padrão do sistema \(/)
  assert.match(sheet, /Programas conhecidos/)
})

test('Esc: a tela interna cede ao Esc da folha aberta', () => {
  assert.match(read('hooks/use-esc-back.ts'), /querySelector\('\[data-panel-sheet\]'\)/)
})

test('painel: a dica da edição fala do selo e o "Padrão" do desenho não mexe em buttonApps', () => {
  assert.match(read('components/control-edit.tsx'), /▢ troca o app/)
  const view = read('components/panel-view.tsx')
  assert.match(view, /saveControl = \(next: ControlLayout\) => saveSettings\(\{ \.\.\.settings, control: compactLayout\(next\) \}\)/)
  assert.match(view, /buttonApps=\{settings\.buttonApps\}/)
  assert.match(view, /saveSettings\(\{ \.\.\.settings, buttonApps \}\)/)
})

test('o celular não recebe nem guarda buttonApps: fora do SETTINGS_KEEP da ponte', () => {
  const { SETTINGS_KEEP } = require('../../../phone/mirror.js')
  assert.ok(Array.isArray(SETTINGS_KEEP) || SETTINGS_KEEP instanceof Set, 'SETTINGS_KEEP existe')
  const keep = [...SETTINGS_KEEP]
  assert.ok(!keep.includes('buttonApps') && !keep.includes('botoes'))
  const remote = fs.readFileSync(new URL('../../../phone/mirror.js', import.meta.url), 'utf8')
  assert.doesNotMatch(remote, /buttonApps/)
})

test('mensagens novas: launchResult e launchOptions ficam no PC (skip) e no contrato', async () => {
  const remote = await import('../../src/lib/remote.ts')
  assert.equal(remote.MIRROR_KIND.launchResult, 'skip')
  assert.equal(remote.MIRROR_KIND.launchOptions, 'skip')
  const messages = read('contracts/messages.ts')
  assert.match(messages, /type: 'launchResult'; target: 'settings' \| 'taskmgr' \| 'snip'; ok: false; reason: 'missing' \| 'failed'; app: string \| null; fallback: boolean/)
  assert.match(messages, /type: 'launchOptions'; options:/)
})

test('botões: a dica vem de buttonTitle (as dicas de sempre ficam em lib/button-apps.ts)', () => {
  const panel = read('components/device-panel.tsx')
  for (const t of ['settings', 'taskmgr', 'snip']) assert.ok(panel.includes(`title={buttonTitle('${t}', buttonApps.${t})}`), t)
  assert.match(panel, /actions\.launch\('settings'\)/)
})
