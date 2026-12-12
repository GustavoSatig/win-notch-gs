// Visão de tarefas do notch (JV1, Win+Tab): filtro sem acento, páginas, seleção com as setas, fechar a última da página, ajuste e destino do shellOpen
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { foldText, filterWindows, pageCount, pageOf, pageItems, moveSelection, selectionAfterClose, clampSelection, unavailableText, WINDOWS_PAGE, WINDOWS_COLS } = await import('../../src/lib/windows-view.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { panelView } = await import('../../src/lib/shell.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

const win = (id, title, app = 'App') => ({ id: String(id), title, app, icon: null, minimized: false, screen: null })
const many = (n) => Array.from({ length: n }, (_, i) => win(i + 1, `Janela ${i + 1}`))

test('grade: 4 colunas × 2 linhas = 8 por página', () => {
  assert.equal(WINDOWS_COLS, 4)
  assert.equal(WINDOWS_PAGE, 8)
})

test('filtro: sem acento, sem maiúsculas, título ou app, todas as palavras', () => {
  assert.equal(foldText('Câmera Ção'), 'camera cao')
  const items = [win(1, 'Relatório de vendas - Excel', 'Microsoft Excel'), win(2, 'LOG.md - note-setup', 'Visual Studio Code'), win(3, 'Câmera', 'Câmera')]
  assert.deepEqual(filterWindows(items, 'relatorio').map((i) => i.id), ['1'])
  assert.deepEqual(filterWindows(items, 'code').map((i) => i.id), ['2'])
  assert.deepEqual(filterWindows(items, 'CAMERA').map((i) => i.id), ['3'])
  assert.deepEqual(filterWindows(items, 'note log').map((i) => i.id), ['2'], 'palavras em qualquer ordem')
  assert.deepEqual(filterWindows(items, 'excel vscode').map((i) => i.id), [], 'uma palavra sem casar tira a janela')
})

test('filtro: busca vazia ou só espaços devolve tudo, na ordem; a lista original não muda', () => {
  const items = many(3)
  assert.deepEqual(filterWindows(items, '').map((i) => i.id), ['1', '2', '3'])
  assert.deepEqual(filterWindows(items, '   ').map((i) => i.id), ['1', '2', '3'])
  assert.notEqual(filterWindows(items, ''), items)
})

test('páginas: 12 janelas = 2 páginas (8 + 4); lista vazia = 1 página', () => {
  assert.equal(pageCount(0), 1)
  assert.equal(pageCount(8), 1)
  assert.equal(pageCount(9), 2)
  assert.equal(pageCount(12), 2)
  assert.equal(pageCount(17), 3)
  assert.equal(pageOf(0), 0)
  assert.equal(pageOf(7), 0)
  assert.equal(pageOf(8), 1)
  const items = many(12)
  assert.equal(pageItems(items, 0).length, 8)
  assert.deepEqual(pageItems(items, 1).map((i) => i.id), ['9', '10', '11', '12'])
  assert.deepEqual(pageItems(items, 2), [])
})

test('seleção: esquerda e direita andam de um e param nas pontas', () => {
  assert.equal(moveSelection(3, 12, 'ArrowRight'), 4)
  assert.equal(moveSelection(11, 12, 'ArrowRight'), 11)
  assert.equal(moveSelection(0, 12, 'ArrowLeft'), 0)
  assert.equal(moveSelection(8, 12, 'ArrowLeft'), 7, 'a seleção atravessa para a página anterior')
})

test('seleção: cima e baixo andam uma linha (4) e ficam parados onde não há linha', () => {
  assert.equal(moveSelection(1, 12, 'ArrowDown'), 5)
  assert.equal(moveSelection(5, 12, 'ArrowDown'), 9, 'passa para a página seguinte')
  assert.equal(moveSelection(9, 12, 'ArrowDown'), 9, 'sem janela embaixo, fica')
  assert.equal(moveSelection(5, 12, 'ArrowUp'), 1)
  assert.equal(moveSelection(2, 12, 'ArrowUp'), 2, 'primeira linha: fica')
})

test('seleção: PageUp e PageDown trocam de página mantendo a posição', () => {
  assert.equal(moveSelection(1, 12, 'PageDown'), 9)
  assert.equal(moveSelection(7, 12, 'PageDown'), 11, 'a página nova é mais curta: vai para a última')
  assert.equal(moveSelection(9, 12, 'PageDown'), 9, 'já na última página')
  assert.equal(moveSelection(9, 12, 'PageUp'), 1)
  assert.equal(moveSelection(3, 12, 'PageUp'), 3, 'já na primeira página')
  assert.equal(moveSelection(2, 5, 'PageDown'), 2, 'uma página só')
})

test('seleção: Home e End; lista vazia fica em 0', () => {
  assert.equal(moveSelection(5, 12, 'Home'), 0)
  assert.equal(moveSelection(5, 12, 'End'), 11)
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']) assert.equal(moveSelection(0, 0, key), 0, key)
})

test('fechar: a seleção fica no mesmo lugar; fechando a última (da página ou da lista) vai para a anterior', () => {
  assert.equal(selectionAfterClose(3, 11), 3, 'no meio: a próxima janela ocupa o lugar')
  assert.equal(selectionAfterClose(11, 11), 10, 'a última da lista: vai para a anterior')
  assert.equal(selectionAfterClose(8, 8), 7, 'a única da segunda página: volta para a primeira página')
  assert.equal(pageOf(selectionAfterClose(8, 8)), 0)
  assert.equal(selectionAfterClose(0, 0), 0, 'era a última janela')
})

test('seleção: clampSelection mantém dentro da lista quando ela encolhe', () => {
  assert.equal(clampSelection(9, 4), 3)
  assert.equal(clampSelection(2, 4), 2)
  assert.equal(clampSelection(5, 0), 0)
  assert.equal(clampSelection(-1, 4), 0)
})

test('texto de visão indisponível: um por motivo', () => {
  const texts = new Set(['anticheat', 'game', 'fullscreen', undefined].map(unavailableText))
  assert.equal(texts.size, 4)
})

test('ajuste: Win+Tab ligado por padrão; lixo vira o padrão; false desliga sem mexer nas outras chaves', () => {
  assert.equal(DEFAULT_SETTINGS.winKey.tasks, true)
  assert.equal(normalizeSettings({}).winKey.tasks, true, 'config antiga, sem a chave')
  assert.equal(normalizeSettings({ winKey: { tasks: false } }).winKey.tasks, false)
  for (const junk of ['sim', 'false', 0, 1, null, {}, []]) assert.equal(normalizeSettings({ winKey: { tasks: junk } }).winKey.tasks, true, JSON.stringify(junk))
  const wk = normalizeSettings({ winKey: { tasks: false, digits: false, enabled: true } }).winKey
  assert.deepEqual([wk.tasks, wk.digits, wk.enabled, wk.search], [false, false, true, true])
})

test('shellOpen windows: abre só a visão de tarefas, sem tocar nas abas', () => {
  const view = panelView('windows', true)
  assert.equal(view.windows, true)
  assert.equal(view.tab, null)
  assert.equal(view.notices, false)
  assert.equal(panelView('apps', true).windows, false)
  assert.equal(panelView('notices', true).windows, false)
})

test('capacidade windowsView: chave ausente vale sim; false esconde', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'windowsView'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { windowsView: false } }, 'windowsView'), false)
})
