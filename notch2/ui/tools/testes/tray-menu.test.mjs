// Menu e "Fechar" da bandeja (Bandeja › Menu e fechar app): o minimenu do ícone (trayMenuRows), a altura do menu do "^" sem o rodapé, o ajuste dock.trayMenu e a capacidade
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const tray = await import('../../src/lib/tray.ts')
const { trayMenuRows, trayMenuHeight, trayMiniMenuHeight, TRAY_MENU_MAX_H, TRAY_CELL_H, TRAY_GAP, TRAY_MINIMENU_MAX_ROWS, TRAY_CLOSE_HINT } = tray
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { SETTINGS_INDEX, searchSettings } = await import('../../src/lib/settings-index.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

const item = (over = {}) => ({ id: 'a', name: 'App', tooltip: null, icon: null, open: 'window', hasWindow: true, promoted: false, menu: false, close: true, ...over })
const kinds = (rows) => rows.map((r) => r.kind)
const labels = (rows) => rows.map((r) => r.label)

test('minimenu: com dados ao vivo: Menu do app, Abrir e Fechar (sem Menu do Windows)', () => {
  const rows = trayMenuRows(item({ menu: true, open: 'click' }))
  assert.deepEqual(kinds(rows), ['menu', 'open', 'close'])
  assert.deepEqual(labels(rows), ['Menu do app', 'Abrir', 'Fechar'])
})

test('minimenu: sem dados ao vivo: Abrir, Fechar e, no lugar do Menu do app, o Menu do Windows', () => {
  assert.deepEqual(kinds(trayMenuRows(item())), ['open', 'close', 'windows'])
  assert.deepEqual(labels(trayMenuRows(item())), ['Abrir', 'Fechar', 'Menu do Windows'])
})

test('minimenu: item protegido (close falso) nunca tem Fechar', () => {
  assert.deepEqual(kinds(trayMenuRows(item({ menu: true, close: false, open: 'click' }))), ['menu', 'open'])
  assert.deepEqual(kinds(trayMenuRows(item({ close: false }))), ['open', 'windows'])
})

test('minimenu: item que não abre (open none) não tem Abrir', () => {
  assert.deepEqual(kinds(trayMenuRows(item({ open: 'none' }))), ['close', 'windows'])
  assert.deepEqual(kinds(trayMenuRows(item({ open: 'none', close: false }))), ['windows'])
  assert.deepEqual(kinds(trayMenuRows(item({ open: 'none', menu: true }))), ['menu', 'close'])
})

test('minimenu: Fechar traz a dica (Docker e VPN: prefira Sair no menu do app); o Menu do Windows explica o que abre', () => {
  const rows = trayMenuRows(item())
  assert.equal(rows.find((r) => r.kind === 'close').title, TRAY_CLOSE_HINT)
  assert.match(TRAY_CLOSE_HINT, /Docker e VPN/)
  assert.match(TRAY_CLOSE_HINT, /Sair no menu do app/)
  assert.match(rows.find((r) => r.kind === 'windows').title, /Win\+B/)
})

test('minimenu: estados do Fechar', () => {
  assert.deepEqual(labels(trayMenuRows(item({ menu: true }), 'closing')), ['Fechando…'])
  assert.deepEqual(kinds(trayMenuRows(item(), 'closing')), ['info'])
  assert.deepEqual(labels(trayMenuRows(item(), 'stuck')), ['Não fechou. Forçar?', 'Forçar', 'Cancelar'])
  assert.deepEqual(kinds(trayMenuRows(item(), 'stuck')), ['info', 'kill', 'cancel'])
  assert.deepEqual(labels(trayMenuRows(item(), 'denied')), ['Precisa de admin', 'Voltar'])
  assert.deepEqual(kinds(trayMenuRows(item(), 'refused')), ['info', 'cancel'])
})

test('minimenu: closed e estado ausente valem o normal (o item ainda está na lista)', () => {
  assert.deepEqual(trayMenuRows(item(), 'closed'), trayMenuRows(item()))
  assert.deepEqual(trayMenuRows(item(), undefined), trayMenuRows(item()))
})

test('minimenu: nunca passa de 3 linhas, e o texto de "informação" é só a primeira', () => {
  for (const state of [undefined, 'closing', 'closed', 'stuck', 'denied', 'refused']) {
    for (const menu of [true, false]) for (const close of [true, false]) for (const open of ['window', 'click', 'none', 'note']) {
      const rows = trayMenuRows(item({ menu, close, open }), state)
      assert.ok(rows.length >= 1 && rows.length <= TRAY_MINIMENU_MAX_ROWS, JSON.stringify({ state, menu, close, open, n: rows.length }))
      assert.ok(rows.every((r, i) => r.kind !== 'info' || i === 0), 'info só na frente')
      assert.equal(new Set(kinds(rows)).size, rows.length, 'sem linha repetida')
    }
  }
})

test('item vindo de host antigo (sem menu nem close): o minimenu é o de antes + nada novo', () => {
  const old = { id: 'o', name: 'Old', tooltip: null, icon: null, open: 'window', hasWindow: true, promoted: false }
  assert.deepEqual(kinds(trayMenuRows(old)), ['open', 'windows'])
})

test('altura do minimenu: linhas de 28 px mais 8 de respiro', () => {
  assert.equal(trayMiniMenuHeight(1), 36)
  assert.equal(trayMiniMenuHeight(3), 92)
})

test('altura do menu do "^": sem o rodapé; com ícones nunca menor que o minimenu de 3 linhas; teto de 240', () => {
  const body = (rows) => rows * TRAY_CELL_H + (rows - 1) * TRAY_GAP
  const FIXED = 16 + 30 + 4
  assert.equal(trayMenuHeight(null), FIXED + 44, 'lendo')
  assert.equal(trayMenuHeight(0), FIXED + 44, 'vazia')
  assert.equal(trayMenuHeight(1), FIXED + trayMiniMenuHeight(3), 'uma linha de ícones: o corpo cresce até o minimenu caber')
  assert.equal(trayMenuHeight(5), FIXED + trayMiniMenuHeight(3))
  assert.equal(trayMenuHeight(6), FIXED + body(2), 'duas linhas de ícones já passam do minimenu')
  assert.equal(trayMenuHeight(11), FIXED + body(3))
  assert.equal(trayMenuHeight(40), TRAY_MENU_MAX_H, 'muitos: o teto, a grade rola')
  for (let n = 1; n <= 40; n++) {
    const h = trayMenuHeight(n)
    assert.ok(h >= FIXED + trayMiniMenuHeight(3) && h <= TRAY_MENU_MAX_H, `n=${n} h=${h}`)
  }
})

test('dock.trayMenu: padrão ligado, config antiga, lixo e ida e volta', () => {
  assert.equal(DEFAULT_SETTINGS.dock.trayMenu, true)
  assert.equal(normalizeSettings({}).dock.trayMenu, true)
  assert.equal(normalizeSettings({ dock: { openApps: false } }).dock.trayMenu, true, 'config antiga, sem a chave')
  for (const junk of ['sim', 1, 0, null, [], {}]) assert.equal(normalizeSettings({ dock: { trayMenu: junk } }).dock.trayMenu, true, JSON.stringify(junk))
  assert.equal(normalizeSettings({ dock: { trayMenu: false } }).dock.trayMenu, false)
  assert.equal(normalizeSettings({ dock: { trayMenu: true } }).dock.trayMenu, true)
  // ligar o menu não mexe no ajuste dos ícones à vista no dock
  assert.equal(normalizeSettings({ dock: { trayMenu: false } }).dock.tray, DEFAULT_SETTINGS.dock.tray)
})

test('dock.trayMenu: a linha existe em Ajustes › Dock, some sem a capacidade tray e se acha pela busca', () => {
  const entry = SETTINGS_INDEX.find((e) => e.id === 'dock.trayMenu')
  assert.equal(entry.page, 'dock')
  assert.deepEqual(entry.caps, ['dock', 'tray'])
  assert.ok(searchSettings('fechar app bandeja').entries.some((e) => e.id === 'dock.trayMenu'))
  assert.ok(searchSettings('menu do app').entries.some((e) => e.id === 'dock.trayMenu'))
})

test('capacidade trayMenu: ausente vale sim (host antigo), falsa vale não', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'trayMenu'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { trayMenu: false } }, 'trayMenu'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { trayMenu: true } }, 'trayMenu'), true)
})
