// Reordenar os fixados do dock arrastando (T4): as funções puras de lib/dock.ts e o ajuste dock.openFirst ("Abertos primeiro")
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { reorderPinned, dragTarget, dragShift, pinMoveFor, applyPinOrder, dockOrder, DOCK_SLOT_W } = await import('../../src/lib/dock.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { searchSettings, SETTINGS_INDEX } = await import('../../src/lib/settings-index.ts')

const app = (key, pinned, windows = 0) => ({ key, name: key, icon: null, pinned, pinId: pinned ? key : null, launchable: true, windows: Array.from({ length: windows }, (_, i) => ({ id: `${key}${i}`, title: '', minimized: false, flashing: false })) })

test('reorderPinned: meio, pontas, fim', () => {
  const keys = ['a', 'b', 'c', 'd']
  assert.deepEqual(reorderPinned(keys, 'a', 'c'), ['b', 'a', 'c', 'd'])
  assert.deepEqual(reorderPinned(keys, 'd', 'b'), ['a', 'd', 'b', 'c'])
  assert.deepEqual(reorderPinned(keys, 'c', 'a'), ['c', 'a', 'b', 'd'], 'para o começo')
  assert.deepEqual(reorderPinned(keys, 'a', null), ['b', 'c', 'd', 'a'], 'para o fim')
  assert.deepEqual(reorderPinned(keys, 'b', null), ['a', 'c', 'd', 'b'])
})

test('reorderPinned: o que não muda nada devolve a mesma lista', () => {
  const keys = ['a', 'b', 'c', 'd']
  assert.equal(reorderPinned(keys, 'd', null), keys, 'já no fim')
  assert.equal(reorderPinned(keys, 'b', 'c'), keys, 'já antes do destino')
  assert.equal(reorderPinned(keys, 'b', 'b'), keys, 'antes de si mesmo')
  assert.equal(reorderPinned(keys, 'zzz', 'a'), keys, 'chave desconhecida')
  assert.equal(reorderPinned(keys, 'a', 'zzz'), keys, 'destino desconhecido')
  assert.deepEqual(reorderPinned([], 'a', null), [])
  assert.deepEqual(reorderPinned(['a'], 'a', null), ['a'])
  assert.deepEqual(keys, ['a', 'b', 'c', 'd'], 'a lista original fica como estava')
})

test('dragTarget: anda de vaga em vaga e fica dentro da lista', () => {
  assert.equal(dragTarget(2, 0, 6), 2)
  assert.equal(dragTarget(2, DOCK_SLOT_W * 0.4, 6), 2, 'menos de meia vaga: fica')
  assert.equal(dragTarget(2, DOCK_SLOT_W * 0.6, 6), 3)
  assert.equal(dragTarget(2, -DOCK_SLOT_W * 1.6, 6), 0)
  assert.equal(dragTarget(2, DOCK_SLOT_W * 99, 6), 5)
  assert.equal(dragTarget(2, -DOCK_SLOT_W * 99, 6), 0)
  assert.equal(dragTarget(0, 0, 1), 0)
})

test('dragShift: as vagas entre a origem e o destino abrem espaço', () => {
  const shifts = (from, to, n = 6) => Array.from({ length: n }, (_, i) => dragShift(i, from, to) / DOCK_SLOT_W)
  assert.deepEqual(shifts(1, 3), [0, 0, -1, -1, 0, 0], 'para a direita: as do meio vão para a esquerda')
  assert.deepEqual(shifts(4, 2), [0, 0, 1, 1, 0, 0], 'para a esquerda: as do meio vão para a direita')
  assert.deepEqual(shifts(2, 2), [0, 0, 0, 0, 0, 0])
  assert.equal(dragShift(1, 1, 3), 0, 'a vaga arrastada não anda por aqui')
})

test('pinMoveFor: antes de qual fixado o ícone foi solto (abertos não fixados não contam)', () => {
  // lista na tela: A B (fixados) X (aberto não fixado) C D (fixados)
  const list = [app('A', true), app('B', true), app('X', false, 1), app('C', true), app('D', true)]
  assert.deepEqual(pinMoveFor(list, 0, 1), { key: 'A', before: 'C' }, 'A passa por B e X: vai para antes de C')
  assert.equal(pinMoveFor(list, 0, 0), null, 'soltou no lugar')
  assert.deepEqual(pinMoveFor(list, 4, 0), { key: 'D', before: 'A' }, 'D para o começo')
  assert.deepEqual(pinMoveFor(list, 0, 4), { key: 'A', before: null }, 'A para o fim')
  assert.deepEqual(pinMoveFor(list, 3, 2), null, 'C passou só por X (não fixado): a ordem dos fixados não muda')
  assert.deepEqual(pinMoveFor(list, 3, 4), { key: 'C', before: null }, 'C passou para depois de D: C e D trocam')
})

test('pinMoveFor: trocar dois fixados vizinhos e o fim da lista', () => {
  const list = [app('A', true), app('B', true), app('C', true)]
  assert.deepEqual(pinMoveFor(list, 1, 2), { key: 'B', before: null })
  assert.deepEqual(pinMoveFor(list, 1, 0), { key: 'B', before: 'A' })
  assert.equal(pinMoveFor(list, 2, 2), null)
  assert.equal(pinMoveFor(list, 1, 5), null, 'destino fora da lista')
  assert.equal(pinMoveFor(list, 1, -1), null)
  assert.equal(pinMoveFor(list, 7, 0), null, 'origem fora da lista')
})

test('pinMoveFor: app aberto não fixado não arrasta', () => {
  const list = [app('A', true), app('X', false, 2), app('B', true)]
  assert.equal(pinMoveFor(list, 1, 0), null)
  assert.equal(pinMoveFor(list, 1, 2), null)
})

test('applyPinOrder: a ordem nova dos fixados vale na tela, os não fixados ficam no fim', () => {
  const apps = [app('A', true), app('B', true), app('C', true), app('X', false, 1)]
  assert.deepEqual(applyPinOrder(apps, ['C', 'A', 'B']).map((a) => a.key), ['C', 'A', 'B', 'X'])
  assert.deepEqual(applyPinOrder(apps, ['A', 'B', 'C']).map((a) => a.key), ['A', 'B', 'C', 'X'])
  assert.equal(applyPinOrder(apps, ['C', 'A']), apps, 'ordem de outra lista (faltou fixado): ignora')
  assert.equal(applyPinOrder(apps, ['C', 'A', 'B', 'Z'])?.length, 4, 'chave que não existe é descartada')
  assert.deepEqual(applyPinOrder(apps, ['C', 'A', 'B', 'Z']).map((a) => a.key), ['C', 'A', 'B', 'X'])
})

test('dockOrder: "abertos primeiro" põe os com janela antes dos fechados; desligado, a ordem do host', () => {
  const apps = [app('A', true), app('B', true, 1), app('C', true), app('X', false, 1)]
  assert.deepEqual(dockOrder(apps, true).map((a) => a.key), ['B', 'X', 'A', 'C'])
  assert.equal(dockOrder(apps, false), apps)
  assert.deepEqual(dockOrder(apps, false).map((a) => a.key), ['A', 'B', 'C', 'X'])
})

test('ajuste dock.openFirst: ligado por padrão; só booleano vale; não mexe nas outras chaves', () => {
  assert.equal(DEFAULT_SETTINGS.dock.openFirst, true)
  assert.equal(normalizeSettings({}).dock.openFirst, true)
  assert.equal(normalizeSettings({ dock: { openApps: false } }).dock.openFirst, true, 'config antiga, sem a chave')
  assert.equal(normalizeSettings({ dock: { openFirst: false } }).dock.openFirst, false)
  assert.equal(normalizeSettings({ dock: { openFirst: true } }).dock.openFirst, true)
  for (const junk of ['nao', 'false', 0, 1, null, {}, []]) assert.equal(normalizeSettings({ dock: { openFirst: junk } }).dock.openFirst, true, JSON.stringify(junk))
  const dock = normalizeSettings({ dock: { openFirst: false, openApps: false, thumbnails: false, edge: 'top' } }).dock
  assert.deepEqual([dock.openFirst, dock.openApps, dock.thumbnails, dock.edge, dock.status], [false, false, false, 'top', true])
})

test('Ajustes: a linha "Abertos primeiro" está no índice de busca (página Modo) e a busca acha', () => {
  const entry = SETTINGS_INDEX.find((e) => e.id === 'mode.openFirst')
  assert.equal(entry?.page, 'mode')
  assert.equal(entry?.label, 'Abertos primeiro')
  assert.equal(searchSettings('abertos primeiro').entries[0]?.id, 'mode.openFirst')
  assert.ok(searchSettings('reordenar fixados').entries.some((e) => e.id === 'mode.openFirst'))
})
