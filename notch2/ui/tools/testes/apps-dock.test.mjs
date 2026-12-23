// Aba Apps no Modo Dock: só a busca e a Bandeja (o dock já tem fixados e janelas abertas); o Modo Notch não muda.
// Rodar (em notch2/ui): node --test tools/testes/apps-dock.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { appsBody } = await import('../../src/lib/apps.ts')
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')

test('appsBody: busca com texto sempre mostra os resultados', () => {
  for (const docked of [false, true]) for (const canTray of [false, true]) assert.equal(appsBody({ docked, searching: true, canTray }), 'results')
})

test('appsBody: Modo Notch sem busca fica como era (fixados e janelas | Bandeja)', () => {
  assert.equal(appsBody({ docked: false, searching: false, canTray: true }), 'notch')
  assert.equal(appsBody({ docked: false, searching: false, canTray: false }), 'notch')
})

test('appsBody: Modo Dock sem busca mostra a Bandeja, ou a dica sem a capacidade', () => {
  assert.equal(appsBody({ docked: true, searching: false, canTray: true }), 'dockTray')
  assert.equal(appsBody({ docked: true, searching: false, canTray: false }), 'dockHint')
})

test('aba Apps: no Dock o host não lê as janelas e o alfinete fala do dock', () => {
  const tab = read('../../src/components/apps-tab.tsx')
  assert.match(tab, /if \(docked\) return\s+actions\.watch\(true\)/)
  assert.match(tab, /\[actions, docked\]/)
  assert.ok(tab.includes('Fixar no dock') && tab.includes('Tirar do dock'))
  assert.ok(tab.includes('Busque um app acima. Os fixados e as janelas abertas ficam no dock.'))
})

test('o painel passa docked para a aba Apps e o notch passa docked para o painel', () => {
  assert.match(read('../../src/components/panel-view.tsx'), /<AppsTab [^>]*docked=\{p\.docked\}/)
  assert.match(read('../../src/components/notch.tsx'), /keyOsd=\{keyOsd\}\s+docked=\{docked \|\| both\}/)
})

test('menu Windows: não tem mais "Bandeja do Windows" (Win+B e a Bandeja da aba Apps continuam)', () => {
  assert.ok(!read('../../src/components/windows-menu.tsx').includes('Bandeja do Windows'))
})
