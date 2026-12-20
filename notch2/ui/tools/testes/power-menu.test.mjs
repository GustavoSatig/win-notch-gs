// Menu "Desligar e mais" (Energia › Desligar pelo notch, parte 2): itens por sistema e capacidade, o que cada item faz, armar com 4 s, altura do cartão
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const pm = await import('../../src/lib/power-menu.ts')
const { powerItems, powerMenuHeight, powerItemAction, powerItemMessage, powerOptions } = pm
const { CONFIRM_MS, MENU_HEADER_H, MENU_ROW_H, armedAt, confirmLabel, pressConfirm } = await import('../../src/lib/menu-confirm.ts')
const { DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

const ids = (platform, opts) => powerItems(platform, opts).map((i) => i.id)
const item = (platform, id, opts) => powerItems(platform, opts).find((i) => i.id === id)
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

test('itens: energia, atalhos e notch, na ordem; Hibernar só com a capacidade; Gerenciador de Dispositivos só no Windows', () => {
  assert.deepEqual(ids('windows'), ['lock', 'sleep', 'restart', 'shutdown', 'signout', 'taskmgr', 'devmgmt', 'terminal', 'settings', 'notchRestart', 'notchQuit'])
  assert.deepEqual(ids('windows', { hibernate: true }), ['lock', 'sleep', 'hibernate', 'restart', 'shutdown', 'signout', 'taskmgr', 'devmgmt', 'terminal', 'settings', 'notchRestart', 'notchQuit'])
  assert.deepEqual(ids('linux', { hibernate: true }), ['lock', 'sleep', 'hibernate', 'restart', 'shutdown', 'signout', 'taskmgr', 'terminal', 'settings', 'notchRestart', 'notchQuit'])
  assert.ok(!ids('linux').includes('hibernate'))
})

test('seções: o menu do cabeçalho só tem Energia; "Notch" é a última', () => {
  assert.deepEqual(ids('windows', { sections: ['power'], hibernate: true }), ['lock', 'sleep', 'hibernate', 'restart', 'shutdown', 'signout'])
  assert.deepEqual(ids('windows', { sections: ['notch'] }), ['notchRestart', 'notchQuit'])
  const order = powerItems('windows').map((i) => i.section)
  assert.deepEqual([...new Set(order)], ['power', 'tools', 'notch'])
})

test('como cada item roda: Bloquear, Suspender e Hibernar na hora; Reiniciar, Desligar e Sair em contagem; Fechar o notch em dois cliques', () => {
  const run = (id) => item('windows', id, { hibernate: true }).run
  for (const id of ['lock', 'sleep', 'hibernate', 'taskmgr', 'devmgmt', 'terminal', 'settings', 'notchRestart']) assert.equal(run(id), 'now', id)
  for (const id of ['restart', 'shutdown', 'signout']) assert.equal(run(id), 'countdown', id)
  assert.equal(run('notchQuit'), 'twice')
})

test('rótulos: reticências nos itens de contagem; Linux diz "Sair da sessão"', () => {
  const labels = (platform, opts) => Object.fromEntries(powerItems(platform, opts).map((i) => [i.id, i.label]))
  assert.equal(labels('windows').restart, 'Reiniciar…')
  assert.equal(labels('windows').shutdown, 'Desligar…')
  assert.equal(labels('windows').signout, 'Sair da conta…')
  assert.equal(labels('linux').signout, 'Sair da sessão…')
  assert.equal(labels('windows').sleep, 'Suspender')
  assert.equal(labels('windows').notchQuit, 'Fechar o notch')
})

test('sem a contagem do host (powerCountdown), Reiniciar, Desligar e Sair voltam aos dois cliques, sem reticências', () => {
  for (const id of ['restart', 'shutdown', 'signout']) {
    const i = item('windows', id, { countdown: false })
    assert.equal(i.run, 'twice', id)
    assert.ok(!i.label.includes('…'), id)
    assert.deepEqual(powerItemAction(i), { launch: id }, id)
  }
  // o resto não muda
  assert.equal(item('windows', 'sleep', { countdown: false }).run, 'now')
  assert.equal(item('windows', 'notchQuit', { countdown: false }).run, 'twice')
})

test('o que o item faz: contagem pede ao host, o resto vira launch, e os dois do notch fecham ou reabrem', () => {
  const act = (id, opts) => powerItemAction(item('windows', id, { hibernate: true, ...opts }))
  assert.deepEqual(act('restart'), { ask: 'restart' })
  assert.deepEqual(act('shutdown'), { ask: 'shutdown' })
  assert.deepEqual(act('signout'), { ask: 'signout' })
  for (const id of ['lock', 'sleep', 'hibernate', 'taskmgr', 'devmgmt', 'terminal', 'settings']) assert.deepEqual(act(id), { launch: id }, id)
  assert.deepEqual(act('notchQuit'), { quit: true })
  assert.deepEqual(act('notchRestart'), { reopen: true })
})

test('mensagem ao host: powerAsk, launch (inclui hibernate), quit e maintenance restart', () => {
  const msg = (id, opts) => powerItemMessage(item('windows', id, { hibernate: true, ...opts }))
  assert.deepEqual(msg('shutdown'), { type: 'powerAsk', action: 'shutdown' })
  assert.deepEqual(msg('restart'), { type: 'powerAsk', action: 'restart' })
  assert.deepEqual(msg('signout'), { type: 'powerAsk', action: 'signout' })
  assert.deepEqual(msg('shutdown', { countdown: false }), { type: 'launch', target: 'shutdown' })
  assert.deepEqual(msg('hibernate'), { type: 'launch', target: 'hibernate' })
  assert.deepEqual(msg('sleep'), { type: 'launch', target: 'sleep' })
  assert.deepEqual(msg('notchQuit'), { type: 'quit' })
  assert.deepEqual(msg('notchRestart'), { type: 'maintenance', action: 'restart' })
})

test('capacidades: Hibernar precisa da chave `hibernate` verdadeira (ausente = não); a contagem vale quando `powerCountdown` não é falsa', () => {
  const caps = (map) => ({ ...DEFAULT_CAPABILITIES, caps: map })
  assert.deepEqual(powerOptions(caps({})), { hibernate: false, countdown: true, sections: undefined })
  assert.equal(powerOptions(caps({ hibernate: true })).hibernate, true)
  assert.equal(powerOptions(caps({ hibernate: false })).hibernate, false)
  assert.equal(powerOptions(caps({ powerCountdown: false })).countdown, false)
  assert.deepEqual(powerOptions(caps({}), ['power']).sections, ['power'])
})

test('confirmação em dois cliques (4 s) só nos itens `twice`; o resto roda no primeiro clique', () => {
  for (const i of powerItems('windows', { hibernate: true })) {
    const press = pressConfirm(null, i.id, 1000, i.run === 'twice')
    assert.equal(press.run, i.run !== 'twice', i.id)
  }
  const a = pressConfirm(null, 'notchQuit', 1000, true)
  assert.equal(a.run, false)
  assert.deepEqual(a.armed, { id: 'notchQuit', at: 1000 })
  assert.equal(confirmLabel('Fechar o notch'), 'Fechar o notch? Clique de novo')
  assert.equal(pressConfirm(a.armed, 'notchQuit', 1000 + CONFIRM_MS, true).run, true)
  // expirou: arma de novo
  assert.equal(armedAt(a.armed, 1000 + CONFIRM_MS + 1), null)
  assert.equal(pressConfirm(a.armed, 'notchQuit', 1000 + CONFIRM_MS + 1, true).run, false)
  // clicar noutro item arma o outro
  const b = pressConfirm(a.armed, 'shutdown', 1500, true)
  assert.equal(b.run, false)
  assert.equal(armedAt(b.armed, 1600), 'shutdown')
})

test('o menu usa as medidas únicas dos menus (cabeçalho 30, linha 28) e a confirmação de 4 s', () => {
  assert.equal(MENU_HEADER_H, 30)
  assert.equal(MENU_ROW_H, 28)
  assert.equal(CONFIRM_MS, 4000)
  assert.equal(pm.POWER_HEADER_H, MENU_HEADER_H)
  assert.equal(pm.POWER_ROW_H, MENU_ROW_H)
})

test('altura: título, uma linha por item e um separador entre as seções; sem título e só Energia no menu do cabeçalho', () => {
  const h = (p, o) => powerMenuHeight(p, o)
  // Energia em uma coluna (5 itens, 6 com Hibernar); atalhos e notch (6 itens no Windows, 5 no Linux) numa grade de 2 colunas
  assert.equal(pm.POWER_GRID_COLS, 2)
  assert.equal(h('windows'), pm.POWER_PAD * 2 + pm.POWER_HEADER_H + 5 * pm.POWER_ROW_H + pm.POWER_SEPARATOR_H + 3 * pm.POWER_ROW_H)
  assert.equal(h('windows', { hibernate: true }) - h('windows'), pm.POWER_ROW_H)
  assert.equal(h('linux'), h('windows'), '5 itens na grade também ocupam 3 linhas')
  assert.equal(h('windows', { sections: ['notch'] }), pm.POWER_PAD * 2 + pm.POWER_HEADER_H + pm.POWER_ROW_H, 'só Notch: uma linha da grade, sem separador')
  assert.equal(h('windows', { sections: ['power'], header: false }), pm.POWER_PAD * 2 + 5 * pm.POWER_ROW_H, 'uma seção só: sem separador')
  assert.equal(h('windows', { sections: ['power'], header: false, hibernate: true }), pm.POWER_PAD * 2 + 6 * pm.POWER_ROW_H)
  assert.ok(h('windows', { hibernate: true }) <= 307, 'cabe na janela G com o dock (o cartão de antes tinha 307)')
})

test('o componente e o menu suspenso do cabeçalho: título "Desligar e mais", seção Energia, escondido no celular, fecha ao clicar fora', () => {
  const menu = read('../../src/components/power-menu.tsx')
  assert.match(menu, /title="Desligar e mais"/)
  assert.match(menu, /item\.run === 'twice'/)
  const panel = read('../../src/components/panel-power.tsx')
  assert.match(panel, /useRemote\(\)/)
  assert.match(panel, /if \(remote\) return null/)
  assert.match(panel, /powerOptions\(capabilities, \['power'\]\)/)
  assert.match(panel, /PANEL_POWER_W = 232/)
  assert.match(panel, /pointerdown/)
  const view = read('../../src/components/panel-view.tsx')
  assert.match(view, /<PanelPower capabilities=\{capabilities\} onPicked=\{closePanel\} \/>/)
  assert.ok(view.indexOf('<Settings size={15} />') < view.indexOf('<PanelPower'), 'depois da engrenagem')
})
