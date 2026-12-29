// Reabrir na última aba: a lembrança vale até 5 minutos, cada tela de leitura volta e o destino pedido sempre vence.
// Rodar (em notch2/ui): node --test tools/testes/last-pane.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { LAST_PANE_MS, paneToOpen, snapshotPane } = await import('../../src/lib/last-pane.ts')
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const NOW = 1_000_000_000_000
const NOTHING = { windows: false, notices: false, settings: false, calendar: false, agents: false, media: false, notes: false, tasks: false, tab: 'now', page: null }
const AGORA = { tab: 'now', sheet: null, page: null }
const last = (over = {}, at = NOW) => ({ tab: 'device', sheet: null, page: null, at, ...over })

test('o prazo é de 5 minutos', () => {
  assert.equal(LAST_PANE_MS, 5 * 60_000)
})

test('sem lembrança abre na Agora', () => {
  assert.deepEqual(paneToOpen(null, NOW), AGORA)
})

test('dentro do prazo volta a aba; passou do prazo abre na Agora', () => {
  assert.deepEqual(paneToOpen(last({ tab: 'queue' }), NOW), { tab: 'queue', sheet: null, page: null }, 'na hora')
  assert.deepEqual(paneToOpen(last({ tab: 'queue' }), NOW + 4 * 60_000 + 59_000).tab, 'queue', '4 min 59 s')
  assert.deepEqual(paneToOpen(last({ tab: 'queue' }), NOW + LAST_PANE_MS).tab, 'queue', '5 min exatos ainda vale')
  assert.deepEqual(paneToOpen(last({ tab: 'queue' }), NOW + LAST_PANE_MS + 1), AGORA, '5 min e 1 ms')
  assert.deepEqual(paneToOpen(last({ tab: 'queue', sheet: 'settings', page: 'keys' }), NOW + LAST_PANE_MS + 1), AGORA, 'vencida leva a tela junto')
})

test('relógio que andou para trás (lembrança do futuro) = vencida', () => {
  assert.deepEqual(paneToOpen(last({ tab: 'apps' }, NOW + 1), NOW), AGORA)
  assert.deepEqual(paneToOpen(last({ tab: 'apps' }, NOW + 3_600_000), NOW), AGORA)
})

test('cada tela de leitura volta; a página dos Ajustes só vem com os Ajustes', () => {
  for (const sheet of ['calendar', 'agents', 'media', 'notes', 'tasks']) assert.deepEqual(paneToOpen(last({ tab: 'now', sheet }), NOW + 1000), { tab: 'now', sheet, page: null }, sheet)
  assert.deepEqual(paneToOpen(last({ tab: 'chat', sheet: 'settings', page: 'keys' }), NOW + 1000), { tab: 'chat', sheet: 'settings', page: 'keys' })
  assert.deepEqual(paneToOpen(last({ sheet: 'media', page: 'keys' }), NOW + 1000).page, null, 'página perdida fora dos Ajustes')
})

test('snapshotPane: guarda a aba e as telas que voltam', () => {
  assert.deepEqual(snapshotPane({ ...NOTHING, tab: 'queue' }, NOW), { tab: 'queue', sheet: null, page: null, at: NOW })
  assert.deepEqual(snapshotPane({ ...NOTHING, settings: true, page: 'keys', tab: 'device' }, NOW), { tab: 'device', sheet: 'settings', page: 'keys', at: NOW })
  assert.equal(snapshotPane({ ...NOTHING, calendar: true }, NOW).sheet, 'calendar')
  assert.equal(snapshotPane({ ...NOTHING, agents: true }, NOW).sheet, 'agents')
  assert.equal(snapshotPane({ ...NOTHING, media: true }, NOW).sheet, 'media')
  assert.equal(snapshotPane({ ...NOTHING, notes: true }, NOW).sheet, 'notes')
  assert.equal(snapshotPane({ ...NOTHING, tasks: true }, NOW).sheet, 'tasks')
})

test('snapshotPane: Avisos e visão de tarefas não voltam (fica a aba de baixo); tela por cima da aba de conteúdo não conta', () => {
  assert.deepEqual(snapshotPane({ ...NOTHING, notices: true, tab: 'work' }, NOW), { tab: 'work', sheet: null, page: null, at: NOW })
  assert.deepEqual(snapshotPane({ ...NOTHING, windows: true, tab: 'apps' }, NOW), { tab: 'apps', sheet: null, page: null, at: NOW })
  // Avisos por cima dos Ajustes: a tela da frente é a dos Avisos
  assert.equal(snapshotPane({ ...NOTHING, notices: true, settings: true, page: 'keys' }, NOW).sheet, null)
  // Agenda marcada com a aba Chat na frente: o que se vê é o Chat
  assert.deepEqual(snapshotPane({ ...NOTHING, calendar: true, tab: 'chat' }, NOW), { tab: 'chat', sheet: null, page: null, at: NOW })
})

test('ida e volta: o que fechou é o que abre', () => {
  const v = { ...NOTHING, settings: true, page: 'profiles', tab: 'apps' }
  assert.deepEqual(paneToOpen(snapshotPane(v, NOW), NOW + 60_000), { tab: 'apps', sheet: 'settings', page: 'profiles' })
})

// ---- o notch.tsx liga isso nos pontos certos (texto do arquivo) ----
const src = read('../../src/components/notch.tsx')
const body = (name) => {
  const start = src.indexOf(`const ${name} = useCallback(`)
  assert.ok(start >= 0, `${name} existe`)
  const end = src.indexOf('\n  )\n', start)
  const end2 = src.indexOf('\n  }, [', start)
  return src.slice(start, Math.min(...[end, end2].filter((n) => n > start)))
}

test('destino pedido continua em openPanel: openNow (Claude) e openPart (tecla Win, busca, chip, selo, atalho, prévia de ajustes)', () => {
  assert.match(body('openNow'), /setTab\('now'\)[\s\S]*openPanel\('notch'\)/)
  assert.match(body('openPart'), /openPanel\(at\)/)
  assert.doesNotMatch(body('openPart'), /openLast/)
  assert.doesNotMatch(body('openNow'), /openLast/)
})

test('sem destino pedido usa a lembrança (openLast): mouse na faixa, mouse ou clique no dock, aviso do dock e clique na faixa', () => {
  assert.match(src, /window\.setTimeout\(\(\) => openLast\(\), mode === 'hidden'/, 'mouse na faixa')
  assert.match(src, /openLast\(both \? 'dock' : 'notch'\)/, 'mouse e clique no dock ou no Neko')
  assert.match(src, /else openLast\(\)/, 'aviso do dock que não é "terminou"')
  assert.match(src, /!== 'click' \|\| !canOpenPanel[^\n]*\n\s*openLast\(\)/, 'clique na faixa')
  // os únicos openPanel que sobram são os três de destino pedido (definição, openNow e openPart) e openLast, que chama com o lado
  assert.equal([...src.matchAll(/\bopenPanel\(/g)].length, 3, 'openPanel( só em openNow, openPart e openLast')
})

test('a lembrança é gravada antes de zerar os estados: closePanel, closeSide e o menu rápido', () => {
  assert.match(body('closePanel'), /^[^\n]*\n\s*rememberPane\(\)\n\s*setOpen\(false\)/)
  assert.match(src, /if \(panelAtRef\.current === at\) \{\n\s*rememberPane\(\)\n\s*setOpen\(false\)/)
  assert.match(src, /if \(!both \|\| panelAt === at\) \{\n\s*rememberPane\(\)\n\s*setOpen\(false\)/)
  assert.equal([...src.matchAll(/rememberPane\(\)/g)].length, 3, 'só nesses três lugares')
  // fechar de novo com o painel já fechado não renova a hora
  assert.match(body('rememberPane'), /if \(!v\.open\) return/)
})

test('só na memória: nada em localStorage nem em mensagem ao host', () => {
  const lib = read('../../src/lib/last-pane.ts')
  assert.doesNotMatch(lib, /localStorage|sessionStorage|send\(/)
  assert.doesNotMatch(body('rememberPane') + body('openLast'), /localStorage|send\(/)
})
