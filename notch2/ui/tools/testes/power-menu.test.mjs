// Menu do ⊞ (Energia › Menu do ⊞): itens por sistema, armar com 4 s, executar no segundo clique, cancelar, altura do cartão
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const pm = await import('../../src/lib/power-menu.ts')
const { powerItems, powerMenuHeight } = pm
const { CONFIRM_MS, MENU_HEADER_H, MENU_ROW_H, armedAt, confirmLabel, pressConfirm } = await import('../../src/lib/menu-confirm.ts')

const ids = (platform) => powerItems(platform).map((i) => i.id)

test('itens: energia e atalhos, na ordem; Gerenciador de Dispositivos só no Windows', () => {
  assert.deepEqual(ids('windows'), ['lock', 'sleep', 'restart', 'shutdown', 'signout', 'taskmgr', 'devmgmt', 'terminal', 'settings'])
  assert.deepEqual(ids('linux'), ['lock', 'sleep', 'restart', 'shutdown', 'signout', 'taskmgr', 'terminal', 'settings'])
})

test('confirmação: só Suspender, Reiniciar, Desligar e Sair; o resto roda no primeiro clique', () => {
  assert.deepEqual(powerItems('windows').filter((i) => i.confirm).map((i) => i.id), ['sleep', 'restart', 'shutdown', 'signout'])
  for (const id of ['lock', 'taskmgr', 'devmgmt', 'terminal', 'settings']) {
    const item = powerItems('windows').find((i) => i.id === id)
    assert.deepEqual(pressConfirm(null, id, 1000, item.confirm), { armed: null, run: true }, id)
  }
})

test('1º clique arma e não executa; 2º no mesmo item dentro de 4 s executa', () => {
  const a = pressConfirm(null, 'restart', 1000, true)
  assert.equal(a.run, false)
  assert.deepEqual(a.armed, { id: 'restart', at: 1000 })
  assert.equal(confirmLabel('Reiniciar'), 'Reiniciar? Clique de novo')
  const b = pressConfirm(a.armed, 'restart', 1000 + CONFIRM_MS, true)
  assert.equal(b.run, true)
  assert.equal(b.armed, null)
})

test('expirou (mais de 4 s): o clique arma de novo, não executa', () => {
  const a = pressConfirm(null, 'shutdown', 1000, true)
  assert.equal(armedAt(a.armed, 1000 + CONFIRM_MS + 1), null)
  const b = pressConfirm(a.armed, 'shutdown', 1000 + CONFIRM_MS + 1, true)
  assert.equal(b.run, false)
  assert.deepEqual(b.armed, { id: 'shutdown', at: 1000 + CONFIRM_MS + 1 })
})

test('clicar noutro item arma o outro e desarma o primeiro; sem confirmação executa já', () => {
  const a = pressConfirm(null, 'restart', 1000, true)
  const b = pressConfirm(a.armed, 'shutdown', 1500, true)
  assert.equal(b.run, false)
  assert.equal(armedAt(b.armed, 1600), 'shutdown')
  assert.equal(pressConfirm(b.armed, 'restart', 1700, true).run, false)
  assert.deepEqual(pressConfirm(b.armed, 'lock', 1700, false), { armed: null, run: true })
})

test('o menu usa as medidas únicas dos menus (cabeçalho 30, linha 28) e a confirmação de 4 s', () => {
  assert.equal(MENU_HEADER_H, 30)
  assert.equal(MENU_ROW_H, 28)
  assert.equal(CONFIRM_MS, 4000)
  assert.equal(pm.POWER_HEADER_H, MENU_HEADER_H)
  assert.equal(pm.POWER_ROW_H, MENU_ROW_H)
})

test('altura do cartão: uma linha por item (Linux tem uma a menos)', () => {
  assert.equal(powerMenuHeight('windows') - powerMenuHeight('linux'), pm.POWER_ROW_H)
  assert.ok(powerMenuHeight('windows') < 365 - 50) // cabe na janela G com o dock
})
