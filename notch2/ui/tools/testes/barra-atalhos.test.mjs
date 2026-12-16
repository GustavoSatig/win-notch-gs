// Botões e atalhos da barra (T2): passo do volume na roda do mouse, próximo layout do teclado, rótulo do indicador
// e a lista de TaskbarKey igual à que o host aceita ($TASKBAR_SHORTCUTS em host/taskbar.ps1).
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const { nextVolume, nextLayout, dockKeyboardLabel, dockStatusTitle, dockMaxWidth, dockSlots, DOCK_MAX_W, DOCK_SLOT_W, VOLUME_WHEEL_STEP, DRAG_FOCUS_MS } = await import('../../src/lib/dock.ts')
const { TASKBAR_KEYS } = await import('../../src/lib/taskbar.ts')

const hostFile = (name) => fs.readFileSync(fileURLToPath(new URL(`../../../host/${name}`, import.meta.url)), 'utf8')

test('nextVolume: roda para cima sobe 2, para baixo desce 2', () => {
  assert.equal(VOLUME_WHEEL_STEP, 2)
  assert.equal(nextVolume(40, -100), 42)
  assert.equal(nextVolume(40, 100), 38)
  assert.equal(nextVolume(40, -1), 42, 'o tamanho do giro não conta: um passo por evento')
})

test('nextVolume: fica entre 0 e 100 e deltaY 0 não muda', () => {
  assert.equal(nextVolume(99, -100), 100)
  assert.equal(nextVolume(100, -100), 100)
  assert.equal(nextVolume(1, 100), 0)
  assert.equal(nextVolume(0, 100), 0)
  assert.equal(nextVolume(40, 0), 40)
  assert.equal(nextVolume(40.4, -100), 42, 'volume quebrado vira inteiro')
})

const kb = (current) => ({
  current,
  layouts: [
    { id: '4160416', label: 'ABNT', name: 'Português (Brasil)' },
    { id: '4090409', label: 'US', name: 'Inglês (EUA)' },
    { id: '8160816', label: 'PT', name: 'Português (Portugal)' },
  ],
})

test('nextLayout: vai para o próximo da lista e volta ao primeiro depois do último', () => {
  assert.equal(nextLayout(kb('4160416')), '4090409')
  assert.equal(nextLayout(kb('4090409')), '8160816')
  assert.equal(nextLayout(kb('8160816')), '4160416')
})

test('nextLayout: layout atual desconhecido começa pelo primeiro; com menos de dois layouts não há o que trocar', () => {
  assert.equal(nextLayout(kb(null)), '4160416', 'sem atual: começa pelo primeiro da lista')
  assert.equal(nextLayout({ current: '4160416', layouts: [{ id: '4160416', label: 'ABNT', name: '' }] }), null)
  assert.equal(nextLayout({ current: null, layouts: [] }), null)
})

test('dockKeyboardLabel: rótulo do layout atual; "?" sem atual', () => {
  assert.equal(dockKeyboardLabel(kb('4090409')), 'US')
  assert.equal(dockKeyboardLabel(kb('4160416')), 'ABNT')
  assert.equal(dockKeyboardLabel(kb(null)), '?')
})

test('dica dos ícones de status: avisa da roda só com volume', () => {
  const base = { net: 'wifi', volume: 40, muted: false, battery: 80, charging: false }
  assert.match(dockStatusTitle(base), /roda do mouse: volume/)
  assert.doesNotMatch(dockStatusTitle({ ...base, volume: null }), /roda/)
})

test('dockMaxWidth: 800 na janela M (900), menos na janela G (782) para o dock não sair da tela', () => {
  assert.equal(dockMaxWidth(900), DOCK_MAX_W)
  assert.equal(dockMaxWidth(782), 762)
  assert.equal(dockMaxWidth(1200), DOCK_MAX_W, 'janela maior que a de hoje não passa dos 800')
})

test('dockSlots: com o resto do dock mais largo (indicador de teclado, ícones da bandeja) tira vagas de app, e na janela G tira mais; nunca menos de 4', () => {
  const chrome = 608 // dock largo: indicador de teclado, USB e ícones da bandeja promovidos
  assert.equal(dockSlots(10, chrome).shown, Math.floor((DOCK_MAX_W - chrome) / DOCK_SLOT_W))
  assert.equal(dockSlots(10, chrome, dockMaxWidth(782)).shown, 4)
  assert.equal(dockSlots(10, 700, dockMaxWidth(782)).shown, 4)
  assert.equal(dockSlots(2, chrome, dockMaxWidth(782)).shown, 2, 'poucos apps: mostra todos')
})

test('arrastar arquivo sobre o ícone traz a janela depois de 0,6 s', () => {
  assert.equal(DRAG_FOCUS_MS, 600)
})

test('TaskbarKey: a lista da interface é a mesma que o host aceita e o C# conhece', () => {
  const ps1 = hostFile('taskbar.ps1')
  const line = ps1.match(/\$TASKBAR_SHORTCUTS\s*=\s*([^\r\n]+)/)?.[1] ?? ''
  const hostList = [...line.matchAll(/'([^']+)'/g)].map((m) => m[1])
  assert.deepEqual([...TASKBAR_KEYS], hostList)
  const cs = hostFile('taskbar.cs')
  const body = cs.slice(cs.indexOf('ShortcutKeys(string which)'), cs.indexOf('TRAY_ENTER_DELAY_MS'))
  const csList = [...body.matchAll(/case "(\w+)": return new int\[\]/g)].map((m) => m[1])
  assert.deepEqual([...csList].sort(), [...hostList].sort(), 'ShortcutKeys (C#) tem as mesmas chaves')
})
