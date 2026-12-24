// Ícones da bandeja do Windows à vista no dock (T7): as funções puras de lib/tray.ts (quais e quantos cabem) e o ajuste dock.tray
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { dockTrayFit, dockTrayItems, DOCK_TRAY_MAX, DOCK_TRAY_W } = await import('../../src/lib/tray.ts')
const { DOCK_SLOT_W, DOCK_MIN_SLOTS, dockMaxWidth } = await import('../../src/lib/dock.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { SETTINGS_INDEX } = await import('../../src/lib/settings-index.ts')

const item = (id, promoted, open = 'window') => ({ id, name: id, tooltip: null, icon: `app:tray:${id}:1`, open, hasWindow: open === 'window', promoted })

test('dockTrayItems: só os promovidos, na ordem da lista', () => {
  const list = [item('a', true), item('b', false), item('c', true), item('d', false), item('e', true)]
  assert.deepEqual(dockTrayItems(list, 6).map((i) => i.id), ['a', 'c', 'e'])
})

test('dockTrayItems: cena com 3 promovidos e 2 não: só os 3 aparecem', () => {
  const list = [item('a', true), item('x', false), item('b', true), item('y', false), item('c', true)]
  const shown = dockTrayItems(list, DOCK_TRAY_MAX)
  assert.equal(shown.length, 3)
  assert.ok(shown.every((i) => i.promoted))
})

test('dockTrayItems: no máximo 6, e no máximo o que cabe', () => {
  const list = Array.from({ length: 10 }, (_, i) => item(`p${i}`, true))
  assert.equal(dockTrayItems(list, 20).length, DOCK_TRAY_MAX, 'teto de 6')
  assert.equal(DOCK_TRAY_MAX, 6)
  assert.deepEqual(dockTrayItems(list, 2).map((i) => i.id), ['p0', 'p1'], 'só 2 cabem: os dois primeiros')
  assert.deepEqual(dockTrayItems(list, 0), [])
  assert.deepEqual(dockTrayItems(list, -3), [])
})

test('dockTrayItems: sem lista ainda, nenhum', () => {
  assert.deepEqual(dockTrayItems(null, 6), [])
  assert.deepEqual(dockTrayItems(undefined, 6), [])
  assert.deepEqual(dockTrayItems([], 6), [])
})

test('dockTrayFit: cabem até 6; o resto do dock e as 4 vagas mínimas de app têm prioridade', () => {
  // dock largo: tudo cabe
  assert.equal(dockTrayFit(800, 300, 10), 6)
  // sobra exatamente 2 ícones depois das 4 vagas mínimas
  const base = 800 - DOCK_MIN_SLOTS * DOCK_SLOT_W - 2 * DOCK_TRAY_W
  assert.equal(dockTrayFit(800, base, 10), 2)
  assert.equal(dockTrayFit(800, base + 1, 10), 1, 'um pixel a mais no resto tira o segundo ícone')
  // sem espaço: nenhum (o "^" continua, ele não entra na conta)
  assert.equal(dockTrayFit(800, 800 - DOCK_MIN_SLOTS * DOCK_SLOT_W, 10), 0)
  assert.equal(dockTrayFit(800, 900, 10), 0, 'resto maior que a largura: nunca negativo')
})

test('dockTrayFit: com poucos apps, só as vagas deles contam (não as 4 mínimas)', () => {
  const base = 500
  assert.equal(dockTrayFit(800, base, 1), Math.min(6, Math.floor((800 - base - DOCK_SLOT_W) / DOCK_TRAY_W)))
  assert.ok(dockTrayFit(800, base, 0) >= dockTrayFit(800, base, 4), 'sem apps sobra mais espaço')
})

test('dockTrayFit: na janela do tamanho G (782 úteis) o dock não passa da janela', () => {
  const max = dockMaxWidth(802)
  for (const base of [260, 340, 420, 500]) {
    for (const apps of [0, 2, 6, 12]) {
      const n = dockTrayFit(max, base, apps)
      assert.ok(n >= 0 && n <= DOCK_TRAY_MAX)
      // os ícones mais as vagas mínimas mais o resto nunca passam da largura útil (a não ser que o resto sozinho já passe)
      if (base + Math.min(apps, DOCK_MIN_SLOTS) * DOCK_SLOT_W <= max) assert.ok(base + Math.min(apps, DOCK_MIN_SLOTS) * DOCK_SLOT_W + n * DOCK_TRAY_W <= max, `base ${base}, apps ${apps}`)
    }
  }
})

test('dock.tray: padrão, config antiga, lixo e ida e volta', () => {
  assert.equal(typeof DEFAULT_SETTINGS.dock.tray, 'boolean')
  assert.equal(normalizeSettings({}).dock.tray, DEFAULT_SETTINGS.dock.tray)
  assert.equal(normalizeSettings({ dock: { openApps: false } }).dock.tray, DEFAULT_SETTINGS.dock.tray, 'config antiga, sem a chave')
  for (const junk of ['sim', 1, 0, null, [], {}]) {
    assert.equal(normalizeSettings({ dock: { tray: junk } }).dock.tray, DEFAULT_SETTINGS.dock.tray, JSON.stringify(junk))
  }
  assert.equal(normalizeSettings({ dock: { tray: false } }).dock.tray, false)
  assert.equal(normalizeSettings({ dock: { tray: true } }).dock.tray, true)
})

test('dock.tray: independe das outras chaves do dock', () => {
  const dock = normalizeSettings({ dock: { tray: false, thumbnails: false, openApps: false, edge: 'top' } }).dock
  assert.deepEqual([dock.tray, dock.thumbnails, dock.openApps, dock.edge, dock.status, dock.date], [false, false, false, 'top', true, true])
})

test('Ajustes: a opção "Ícones da bandeja" está no índice de busca, na tela O que aparece (cai em "Modo" se o dock não está na tela)', () => {
  const entry = SETTINGS_INDEX.find((e) => e.id === 'dock.tray')
  assert.ok(entry)
  assert.equal(entry.page, 'items')
  assert.equal(entry.fallback, 'items.profile')
  assert.match(entry.keywords, /bandeja/)
})
