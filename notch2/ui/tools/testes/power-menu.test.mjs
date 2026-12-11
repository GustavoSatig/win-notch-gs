// Menu do ⊞ (Energia › Menu do ⊞): itens por sistema, armar com 4 s, executar no segundo clique, cancelar, altura do cartão
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const pm = await import('../../src/lib/power-menu.ts')
const { POWER_ARM_MS, POWER_MENU_IDLE, powerItems, powerLabel, powerMenuHeight, pressPowerItem, armedId, cancelPower } = pm

const ids = (platform) => powerItems(platform).map((i) => i.id)

test('itens: energia e atalhos, na ordem; Gerenciador de Dispositivos só no Windows', () => {
  assert.deepEqual(ids('windows'), ['lock', 'sleep', 'restart', 'shutdown', 'signout', 'taskmgr', 'devmgmt', 'terminal', 'settings'])
  assert.deepEqual(ids('linux'), ['lock', 'sleep', 'restart', 'shutdown', 'signout', 'taskmgr', 'terminal', 'settings'])
})

test('confirmação: só Suspender, Reiniciar, Desligar e Sair; o resto roda no primeiro clique', () => {
  assert.deepEqual(powerItems('windows').filter((i) => i.confirm).map((i) => i.id), ['sleep', 'restart', 'shutdown', 'signout'])
  for (const id of ['lock', 'taskmgr', 'devmgmt', 'terminal', 'settings']) {
    const r = pressPowerItem(POWER_MENU_IDLE, id, 1000)
    assert.equal(r.run, id, id)
    assert.equal(r.state.armed, null)
  }
})

test('1º clique arma e não executa; 2º no mesmo item dentro de 4 s executa', () => {
  const a = pressPowerItem(POWER_MENU_IDLE, 'restart', 1000)
  assert.equal(a.run, undefined)
  assert.deepEqual(a.state.armed, { id: 'restart', at: 1000 })
  assert.equal(powerLabel(powerItems('windows').find((i) => i.id === 'restart'), true), 'Reiniciar? Clique de novo')
  const b = pressPowerItem(a.state, 'restart', 1000 + POWER_ARM_MS)
  assert.equal(b.run, 'restart')
  assert.equal(b.state.armed, null)
})

test('expirou (mais de 4 s): o clique arma de novo, não executa', () => {
  const a = pressPowerItem(POWER_MENU_IDLE, 'shutdown', 1000)
  assert.equal(armedId(a.state, 1000 + POWER_ARM_MS + 1), null)
  const b = pressPowerItem(a.state, 'shutdown', 1000 + POWER_ARM_MS + 1)
  assert.equal(b.run, undefined)
  assert.deepEqual(b.state.armed, { id: 'shutdown', at: 1000 + POWER_ARM_MS + 1 })
})

test('clicar noutro item arma o outro e desarma o primeiro; Esc/sair do item cancela', () => {
  const a = pressPowerItem(POWER_MENU_IDLE, 'restart', 1000)
  const b = pressPowerItem(a.state, 'shutdown', 1500)
  assert.equal(b.run, undefined)
  assert.equal(armedId(b.state, 1600), 'shutdown')
  assert.equal(pressPowerItem(b.state, 'restart', 1700).run, undefined)
  assert.deepEqual(cancelPower(), { armed: null })
  assert.equal(pressPowerItem(cancelPower(), 'shutdown', 1800).run, undefined)
})

test('item que não existe no sistema (devmgmt no Linux) e id desconhecido não executam', () => {
  assert.equal(pressPowerItem(POWER_MENU_IDLE, 'devmgmt', 1000, 'linux').run, undefined)
  assert.equal(pressPowerItem(POWER_MENU_IDLE, 'format', 1000).run, undefined)
})

test('altura do cartão: uma linha por item (Linux tem uma a menos)', () => {
  assert.equal(powerMenuHeight('windows') - powerMenuHeight('linux'), pm.POWER_ROW_H)
  assert.ok(powerMenuHeight('windows') < 365 - 50) // cabe na janela G com o dock
})
