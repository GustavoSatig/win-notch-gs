// Central › Aba Controle editável (CE1): regras puras de lib/control-layout.ts e invariantes dos componentes.
// Rodar (em notch2/ui): node --test tools/testes/controle-editavel.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const c = await import('../../src/lib/control-layout.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')

const read = (rel) => fs.readFileSync(new URL(`../../src/${rel}`, import.meta.url), 'utf8')
const L = (order = {}, hidden = [], sizes = {}) => ({ order, hidden, sizes })
const ALL_CONNECTIONS = ['airplane', 'hotspot', 'display', 'tailscale', 'vpn']

test('normalizeControlLayout: lixo vira o padrão', () => {
  for (const raw of [undefined, null, 1, 'x', [], {}, { order: 3, hidden: 'a' }, { order: [], hidden: {} }]) {
    assert.equal(c.normalizeControlLayout(raw), c.DEFAULT_CONTROL_LAYOUT)
  }
})

test('normalizeControlLayout: repetidos, não texto, desconhecidos e id de outro grupo saem', () => {
  const n = c.normalizeControlLayout({
    order: { connections: ['vpn', 'vpn', 7, 'nada', 'wifi', 'airplane'], windows: 'lock', inventado: ['lock'], stats: ['ram', 'cpu'] },
    hidden: ['snip', 'snip', null, 'zzz', 'display'],
  })
  assert.deepEqual(n.order, { connections: ['vpn', 'airplane'] }) // stats não reordena; grupo desconhecido e lista que não é lista saem
  assert.deepEqual(n.hidden, ['snip', 'display'])
})

test('mergeOrder: a ordem salva e os ids que faltam na posição padrão relativa', () => {
  assert.deepEqual(c.mergeOrder('connections', undefined), ALL_CONNECTIONS)
  assert.deepEqual(c.mergeOrder('connections', ['vpn', 'tailscale']), ['airplane', 'hotspot', 'display', 'vpn', 'tailscale'])
  // faltou o do meio: entra depois do vizinho de antes
  assert.deepEqual(c.mergeOrder('tiles', ['gameMode', 'wifi']), ['gameMode', 'wifi', 'bluetooth'])
  assert.deepEqual(c.mergeOrder('tiles', ['bluetooth']), ['wifi', 'bluetooth', 'gameMode'])
  assert.deepEqual(c.mergeOrder('tiles', ['gameMode']), ['wifi', 'bluetooth', 'gameMode'])
  // id de outro grupo e repetido são ignorados
  assert.deepEqual(c.mergeOrder('tiles', ['lock', 'wifi', 'wifi']), ['wifi', 'bluetooth', 'gameMode'])
})

test('arrangeGroup: escondido sai fora da edição e aparece com hidden nela; indisponível nunca', () => {
  const layout = L({}, ['hotspot', 'vpn'])
  const avail = ['airplane', 'hotspot', 'display', 'vpn']
  assert.deepEqual(c.arrangeGroup('connections', avail, layout, false).map((a) => a.id), ['airplane', 'display'])
  assert.deepEqual(c.arrangeGroup('connections', avail, layout, true), [
    { id: 'airplane', hidden: false },
    { id: 'hotspot', hidden: true },
    { id: 'display', hidden: false },
    { id: 'vpn', hidden: true },
  ])
  assert.ok(!c.arrangeGroup('connections', avail, layout, true).some((a) => a.id === 'tailscale'))
})

test('arrangeGroup: reorder false ignora a ordem; reorder true segue a salva', () => {
  assert.deepEqual(c.arrangeGroup('stats', ['cpu', 'ram', 'battery'], L({ stats: ['battery', 'cpu'] }), false).map((a) => a.id), ['cpu', 'ram', 'battery'])
  assert.deepEqual(c.arrangeGroup('windows', ['settings', 'lock', 'snip'], L({ windows: ['lock', 'settings'] }), false).map((a) => a.id), ['lock', 'settings', 'snip'])
})

test('toggleHidden: esconde e mostra; id desconhecido não muda nada', () => {
  const a = c.toggleHidden(c.DEFAULT_CONTROL_LAYOUT, 'wifi')
  assert.deepEqual(a.hidden, ['wifi'])
  assert.deepEqual(c.toggleHidden(a, 'wifi').hidden, [])
  assert.equal(c.toggleHidden(a, 'nada'), a)
})

test('moveItem: move antes de outro, para o fim, e o mesmo lugar devolve o mesmo objeto', () => {
  const base = c.DEFAULT_CONTROL_LAYOUT
  assert.deepEqual(c.moveItem(base, 'connections', 'tailscale', 'airplane').order.connections, ['tailscale', 'airplane', 'hotspot', 'display', 'vpn'])
  assert.deepEqual(c.moveItem(base, 'windows', 'settings', null).order.windows, ['taskmgr', 'snip', 'lock', 'avell', 'settings'])
  assert.equal(c.moveItem(base, 'connections', 'airplane', 'airplane'), base)
  assert.equal(c.moveItem(base, 'connections', 'airplane', 'hotspot'), base) // já está antes dele
  assert.equal(c.moveItem(base, 'stats', 'ram', 'cpu'), base) // grupo que não reordena
  assert.equal(c.moveItem(base, 'connections', 'lock', 'airplane'), base) // id de outro grupo
})

test('moveItem: grava a ordem inteira, inclusive o que a máquina não tem', () => {
  const m = c.moveItem(L({}, ['snip']), 'windows', 'lock', 'settings')
  assert.deepEqual(m.order.windows, ['lock', 'settings', 'taskmgr', 'snip', 'avell'])
  assert.deepEqual(m.hidden, ['snip'])
})

test('moveByStep: anda uma casa entre os disponíveis; na borda devolve o mesmo objeto', () => {
  const avail = ['airplane', 'hotspot', 'vpn'] // sem Projetar nem Tailscale
  const base = c.DEFAULT_CONTROL_LAYOUT
  assert.equal(c.moveByStep(base, 'connections', 'airplane', -1, avail), base)
  assert.equal(c.moveByStep(base, 'connections', 'vpn', 1, avail), base)
  const right = c.moveByStep(base, 'connections', 'airplane', 1, avail)
  assert.deepEqual(c.arrangeGroup('connections', avail, right, false).map((a) => a.id), ['hotspot', 'airplane', 'vpn'])
  const left = c.moveByStep(base, 'connections', 'vpn', -1, avail)
  assert.deepEqual(c.arrangeGroup('connections', avail, left, false).map((a) => a.id), ['airplane', 'vpn', 'hotspot'])
  assert.equal(c.moveByStep(base, 'connections', 'tailscale', 1, avail), base) // indisponível
})

const grid = (cols, count, w = 100, h = 40, gap = 8) =>
  Array.from({ length: count }, (_, i) => ({ left: (i % cols) * (w + gap), top: Math.floor(i / cols) * (h + gap), width: w, height: h }))

test('dropSlot: grade de 3 colunas (a vaga de centro mais perto) e fora do grupo = -1', () => {
  const r = grid(3, 5)
  assert.equal(c.dropSlot(r, 50, 20), 0)
  assert.equal(c.dropSlot(r, 330, 20), 2)
  assert.equal(c.dropSlot(r, 120, 70), 4) // 2ª fileira, 2ª coluna... centro de 4 é (162, 68)
  assert.equal(c.dropSlot(r, 40, 70), 3)
  assert.equal(c.dropSlot(r, 700, 20), -1)
  assert.equal(c.dropSlot(r, 50, 400), -1)
  assert.equal(c.dropSlot([], 1, 1), -1)
})

test('dropSlot: grade de 5 colunas e 1 coluna', () => {
  const r = grid(5, 5, 50, 32, 4)
  assert.equal(c.dropSlot(r, 5, 10), 0)
  assert.equal(c.dropSlot(r, 5 + 4 * 54, 10), 4)
  assert.equal(c.dropSlot(r, 2 * 54 + 20, 16), 2)
  const col = grid(1, 3)
  assert.equal(c.dropSlot(col, 50, 100), 2)
})

test('compactLayout e isDefaultLayout: o que não muda nada sai', () => {
  assert.equal(c.compactLayout(L({ connections: ALL_CONNECTIONS }, [])), c.DEFAULT_CONTROL_LAYOUT)
  assert.ok(c.isDefaultLayout(L({ connections: ALL_CONNECTIONS }, [])))
  assert.ok(c.isDefaultLayout(c.DEFAULT_CONTROL_LAYOUT))
  const kept = c.compactLayout(L({ connections: ['vpn', 'airplane'], windows: ['settings', 'taskmgr', 'snip', 'lock', 'avell'] }, ['snip', 'snip']))
  assert.deepEqual(kept.order, { connections: ['vpn', 'airplane', 'hotspot', 'display', 'tailscale'] })
  assert.deepEqual(kept.hidden, ['snip'])
  assert.ok(!c.isDefaultLayout(kept))
  assert.ok(!c.isDefaultLayout(L({}, ['wifi'])))
})

test('desfazer o esconder e a ordem leva ao padrão (o Padrão apaga a chave)', () => {
  let l = c.toggleHidden(c.DEFAULT_CONTROL_LAYOUT, 'snip')
  l = c.moveItem(l, 'windows', 'lock', 'settings')
  assert.ok(!c.isDefaultLayout(l))
  l = c.toggleHidden(l, 'snip')
  l = c.moveItem(l, 'windows', 'lock', 'avell')
  assert.ok(c.isDefaultLayout(l))
})

test('normalizeSettings: sem control é o padrão; com control respeita o válido e ignora o lixo', () => {
  assert.equal(normalizeSettings({}).control, c.DEFAULT_CONTROL_LAYOUT)
  assert.equal(DEFAULT_SETTINGS.control, c.DEFAULT_CONTROL_LAYOUT)
  const s = normalizeSettings({ control: { order: { windows: ['lock', 'x'] }, hidden: ['docker', 'x'] } })
  assert.deepEqual(s.control, { order: { windows: ['lock'] }, hidden: ['docker'], sizes: {} })
})

test('powerKind: Avell, energia do Windows ou nada; sem a 1ª leitura decide pela capacidade', () => {
  assert.equal(c.powerKind(null, false, 'windows'), 'windows') // ThinkPad antes do 1º controls: nunca "Modo Avell"
  assert.equal(c.powerKind(null, true, 'windows'), 'avell')
  assert.equal(c.powerKind(null, false, 'linux'), null)
  assert.equal(c.powerKind({ avell: { mode: 'Office', busy: false }, powerMode: 'balanced' }, true, 'windows'), 'avell')
  assert.equal(c.powerKind({ avell: null, powerMode: 'balanced' }, true, 'windows'), 'windows')
  assert.equal(c.powerKind({ avell: { mode: null, busy: false }, powerMode: 'balanced' }, false, 'windows'), 'windows') // app da Avell sem a capacidade
  assert.equal(c.powerKind({ avell: null, powerMode: null }, false, 'linux'), null)
  assert.equal(c.powerKind({ avell: null, powerMode: 'balanced' }, false, 'linux'), 'windows')
})

test('invariantes: o ids dos grupos batem com o que o host aceita (regex) e o plano', () => {
  for (const [g, spec] of Object.entries(c.CONTROL_GROUPS)) {
    assert.match(g, /^[a-z]{1,16}$/)
    assert.ok(spec.items.length <= 12)
    for (const id of spec.items) assert.match(id, /^[A-Za-z]{1,24}$/)
  }
  assert.ok(Object.keys(c.CONTROL_GROUPS).length <= 8)
  assert.deepEqual(Object.keys(c.CONTROL_GROUPS), ['sliders', 'tiles', 'connections', 'power', 'stats', 'screens', 'windows'])
  assert.equal(new Set(Object.values(c.CONTROL_GROUPS).flatMap((g) => g.items)).size, 25)
})

// ---------- invariantes dos componentes (trocam os testes por regex antigos) ----------
test('control-edit.tsx: nada de animação em loop', () => {
  const src = read('components/control-edit.tsx')
  assert.ok(!/animate-/.test(src))
  assert.ok(!/infinite/i.test(src))
})

test('o lápis só existe no PC e só na aba Controle; a camada de edição nunca monta no celular', () => {
  const view = read('components/panel-view.tsx')
  assert.match(view, /useRemote\(\)/)
  assert.match(view, /data-part="control-edit"/)
  assert.match(view, /activeTab === 'device'/)
  const edit = read('components/control-edit.tsx')
  assert.match(edit, /useRemote\(\)/)
})

test('device-panel e quick-toggles marcam os itens editáveis com data-edit-item e usam arrangeGroup', () => {
  const panel = read('components/device-panel.tsx')
  const quick = read('components/quick-toggles.tsx')
  assert.match(read('components/control-edit.tsx'), /data-edit-item/)
  assert.match(panel, /arrangeGroup\(/)
  assert.match(read('hooks/use-connection-pills.ts'), /arrangeGroup\('connections'/)
  assert.match(panel, /EditSlot/)
  assert.match(quick, /EditSlot/)
  for (const g of ['sliders', 'tiles', 'power', 'stats', 'screens', 'windows']) assert.ok(panel.includes(`'${g}'`), g)
})

test('o celular segue o PC: o NoteTab recebe o layout do espelho', () => {
  assert.match(read('phone/notch-remote.tsx'), /layout=\{settings\.control\}/)
})

test('a ponte do celular deixa o layout passar no espelho do notchConfig (e só ele, limpo)', async () => {
  const { createRequire } = await import('node:module')
  const { sanitize, SETTINGS_KEEP } = createRequire(import.meta.url)('../../../phone/mirror.js')
  assert.ok(SETTINGS_KEEP.includes('control'))
  const out = sanitize({ type: 'notchConfig', control: L({ tiles: ['wifi', 'gameMode'] }, ['docker']), phone: { enabled: true } })
  assert.deepEqual(out.control, L({ tiles: ['wifi', 'gameMode'] }, ['docker']))
  assert.equal('phone' in out, false)
})

// ---------- Central › Blocos largos (CC3): tamanho dos itens de Blocos e Conexões ----------
const TILES = ['wifi', 'bluetooth', 'gameMode']
const W = (...ids) => Object.fromEntries(ids.map((id) => [id, 2]))

test('packRows: em ordem, sem reordenar; o que não cabe vai para a próxima fileira', () => {
  assert.deepEqual(c.packRows([1, 1, 1], 3), [[0, 1, 2]])
  assert.deepEqual(c.packRows([2, 1, 1], 3), [[0, 1], [2]])
  assert.deepEqual(c.packRows([2, 2, 1, 1], 3), [[0], [1, 2], [3]]) // 3 fileiras
  assert.deepEqual(c.packRows([1, 2, 1], 3), [[0, 1], [2]]) // o largo não cabe na sobra de 2? cabe (1 + 2 = 3)
  assert.deepEqual(c.packRows([1, 1, 2], 3), [[0, 1], [2]]) // 1 + 1 + 2 > 3: o largo vai para a próxima
  assert.deepEqual(c.packRows([], 3), [])
  assert.deepEqual(c.packRows([2], 3), [[0]])
  assert.deepEqual(c.packRows([5, 1], 3), [[0], [1]]) // span maior que a fileira é cortado em cols
})

test('SIZE_GROUPS: só Blocos (1 fileira) e Conexões (2 fileiras), 3 colunas, e cada grupo tem no máximo as fileiras de hoje', () => {
  assert.deepEqual(Object.keys(c.SIZE_GROUPS), ['tiles', 'connections'])
  assert.deepEqual([c.SIZE_GROUPS.tiles.cols, c.SIZE_GROUPS.tiles.rows, c.SIZE_GROUPS.tiles.fill], [3, 1, 'stretch'])
  assert.deepEqual([c.SIZE_GROUPS.connections.cols, c.SIZE_GROUPS.connections.rows, c.SIZE_GROUPS.connections.fill], [3, 2, 'align'])
  for (const g of ['tiles', 'connections']) assert.ok(c.SIZE_GROUPS[g].cols * c.SIZE_GROUPS[g].rows >= c.CONTROL_GROUPS[g].items.length)
  assert.ok(c.isSizeGroup('tiles') && !c.isSizeGroup('windows') && !c.isSizeGroup('sliders'))
})

test('fitSizes: sem largos tudo é 1; o que cabe fica; o que estoura volta a normal começando pelo ÚLTIMO largo', () => {
  assert.deepEqual([...c.fitSizes('tiles', TILES, L())], [['wifi', 1], ['bluetooth', 1], ['gameMode', 1]])
  assert.deepEqual([...c.fitSizes('tiles', ['wifi', 'bluetooth'], L({}, [], W('wifi')))], [['wifi', 2], ['bluetooth', 1]])
  // 3 blocos com Wi-Fi largo: 2 + 1 + 1 = 4 colunas em 1 fileira de 3 -> o Wi-Fi volta a normal
  assert.deepEqual([...c.fitSizes('tiles', TILES, L({}, [], W('wifi')))], [['wifi', 1], ['bluetooth', 1], ['gameMode', 1]])
  // dois largos entre 3 blocos: o último volta primeiro e, se ainda não cabe, o outro
  assert.deepEqual([...c.fitSizes('tiles', TILES, L({}, [], W('wifi', 'bluetooth')))].map(([, n]) => n), [1, 1, 1])
  // [2,2,1,1] em 3 colunas x 2 fileiras só cabe com um largo
  const four = ['airplane', 'hotspot', 'display', 'tailscale']
  assert.deepEqual([...c.fitSizes('connections', four, L({}, [], W('airplane', 'hotspot')))].map(([, n]) => n), [2, 1, 1, 1])
  // 5 pílulas (a máquina cheia), um largo: 2+1 / 1+1+1 = 2 fileiras
  assert.deepEqual([...c.fitSizes('connections', ALL_CONNECTIONS, L({}, [], W('hotspot')))].map(([, n]) => n), [1, 2, 1, 1, 1])
  // dois largos nas 5: 7 colunas em 6 vagas -> o último volta
  assert.deepEqual([...c.fitSizes('connections', ALL_CONNECTIONS, L({}, [], W('airplane', 'vpn')))].map(([, n]) => n), [2, 1, 1, 1, 1])
  // grupo sem tamanho: sempre 1
  assert.deepEqual([...c.fitSizes('windows', ['settings', 'lock'], L({}, [], W('settings')))].map(([, n]) => n), [1, 1])
  // `sizes` ausente (desenho de versão antiga) não quebra
  assert.deepEqual([...c.fitSizes('tiles', TILES, { order: {}, hidden: [] })].map(([, n]) => n), [1, 1, 1])
})

test('fitSizes: o escondido não ocupa coluna, então mostrar de volta pode derrubar o largo', () => {
  const layout = L({}, ['gameMode'], W('wifi'))
  const visible = c.arrangeGroup('tiles', TILES, layout, false).map((a) => a.id)
  assert.deepEqual(visible, ['wifi', 'bluetooth'])
  assert.equal(c.fitSizes('tiles', visible, layout).get('wifi'), 2) // 2 + 1 = 3: cabe
  const shown = c.toggleHidden(layout, 'gameMode')
  assert.equal(c.fitSizes('tiles', TILES, shown).get('wifi'), 1) // 2 + 1 + 1 = 4: não cabe mais
})

test('canWiden: só com espaço na fileira e dentro das fileiras do grupo', () => {
  assert.ok(c.canWiden('tiles', ['wifi', 'bluetooth'], L(), 'wifi'))
  assert.ok(!c.canWiden('tiles', TILES, L(), 'wifi')) // 3 blocos em 3 colunas e 1 fileira
  assert.ok(!c.canWiden('tiles', ['wifi', 'bluetooth'], L({}, [], W('wifi')), 'wifi')) // já está largo
  assert.ok(!c.canWiden('tiles', ['wifi', 'bluetooth'], L({}, [], W('wifi')), 'bluetooth')) // 2 + 2 > 3
  assert.ok(c.canWiden('connections', ALL_CONNECTIONS, L(), 'hotspot'))
  assert.ok(!c.canWiden('connections', ALL_CONNECTIONS, L({}, [], W('hotspot')), 'vpn')) // 7 colunas em 6 vagas
  assert.ok(!c.canWiden('connections', ALL_CONNECTIONS, L(), 'nada'))
  assert.ok(!c.canWiden('windows', ['settings'], L(), 'settings'))
})

test('toggleSize: liga e desliga; sem espaço devolve o mesmo objeto; item escondido ou de outro grupo também', () => {
  const two = ['wifi', 'bluetooth']
  const wide = c.toggleSize(L(), 'tiles', two, 'wifi')
  assert.deepEqual(wide.sizes, { wifi: 2 })
  assert.deepEqual(c.toggleSize(wide, 'tiles', two, 'wifi').sizes, {})
  assert.equal(c.toggleSize(wide, 'tiles', two, 'bluetooth'), wide) // sem espaço
  const base = L()
  assert.equal(c.toggleSize(base, 'tiles', TILES, 'wifi'), base)
  assert.equal(c.toggleSize(base, 'windows', ['settings', 'lock'], 'settings'), base) // grupo sem tamanho
  assert.equal(c.toggleSize(base, 'tiles', two, 'vpn'), base) // id de outro grupo
  const hiddenOne = L({}, ['wifi'])
  assert.equal(c.toggleSize(hiddenOne, 'tiles', two, 'wifi'), hiddenOne) // escondido não aumenta
})

test('setSize: grava junto os tamanhos como estão na tela (o que não coube já voltou a normal)', () => {
  // Wi-Fi guardado como largo mas na tela com 3 blocos já está normal; aumentar o Bluetooth não pode "ressuscitar" o Wi-Fi
  const stale = L({}, ['gameMode'], W('wifi'))
  const hidden3 = c.toggleHidden(stale, 'wifi') // esconde também o Wi-Fi: sobra o Bluetooth
  const now = c.setSize(hidden3, 'tiles', TILES, 'bluetooth', true)
  assert.deepEqual(now.sizes, { wifi: 2, bluetooth: 2 }) // o Wi-Fi escondido guarda o que tinha
  const shownAll = c.fitLayout(c.toggleHidden(c.toggleHidden(now, 'wifi'), 'gameMode'), 'tiles', TILES)
  assert.deepEqual(shownAll.sizes, {}) // os 3 blocos à mostra: nenhum largo cabe e isso foi gravado
  assert.equal(c.fitSizes('tiles', TILES, shownAll).get('bluetooth'), 1)
  assert.equal(c.fitSizes('tiles', TILES, shownAll).get('wifi'), 1)
})

test('fitLayout: mostrar um item que estoura grava os tamanhos já encaixados; sem estouro devolve o mesmo objeto', () => {
  const one = L({}, ['gameMode'], W('wifi'))
  assert.equal(c.fitLayout(one, 'tiles', TILES), one) // 2 + 1 = 3 cabe
  const shown = c.fitLayout(c.toggleHidden(one, 'gameMode'), 'tiles', TILES)
  assert.deepEqual(shown.sizes, {}) // o Wi-Fi voltou a normal e isso foi gravado
  const base = L()
  assert.equal(c.fitLayout(base, 'windows', ['settings']), base)
  // mudar de lugar também pode estourar: [wifi:2, bt:1] -> o 3º bloco aparece em outra posição
  const moved = c.fitLayout(c.moveItem(L({}, [], W('airplane', 'vpn')), 'connections', 'airplane', 'tailscale'), 'connections', ALL_CONNECTIONS)
  const widths = [...c.fitSizes('connections', c.arrangeGroup('connections', ALL_CONNECTIONS, moved, false).map((a) => a.id), moved)].reduce((n, [, s]) => n + s, 0)
  assert.ok(widths <= 6)
})

test('layoutRows: sem largos e sem escondidos é a fileira de sempre (Blocos 1 fileira; Conexões 3 + 2)', () => {
  const rows = (group, ids, layout = L(), editing = false) => c.layoutRows(group, c.arrangeGroup(group, ids, layout, editing), layout).map((r) => r.map((x) => (x.hidden ? `(${x.id})` : x.span === 2 ? `${x.id}*` : x.id)))
  assert.deepEqual(rows('tiles', TILES), [['wifi', 'bluetooth', 'gameMode']])
  assert.deepEqual(rows('tiles', ['wifi']), [['wifi']])
  assert.deepEqual(rows('connections', ALL_CONNECTIONS), [['airplane', 'hotspot', 'display'], ['tailscale', 'vpn']])
  assert.deepEqual(rows('connections', ['airplane']), [['airplane']])
  assert.deepEqual(rows('tiles', []), [])
  // largo
  assert.deepEqual(rows('tiles', ['wifi', 'bluetooth'], L({}, [], W('wifi'))), [['wifi*', 'bluetooth']])
  assert.deepEqual(rows('connections', ALL_CONNECTIONS, L({}, [], W('hotspot'))), [['airplane', 'hotspot*'], ['display', 'tailscale', 'vpn']])
  assert.deepEqual(rows('connections', ALL_CONNECTIONS, L({}, [], W('vpn'))), [['airplane', 'hotspot', 'display'], ['tailscale', 'vpn*']])
  // um largo que empurraria para uma 3ª fileira volta a normal
  assert.deepEqual(rows('connections', ALL_CONNECTIONS, L({}, [], W('display'))), [['airplane', 'hotspot', 'display'], ['tailscale', 'vpn']])
})

test('layoutRows na edição: o escondido vira quadradinho (0 colunas) na fileira do item de antes, sem criar fileira além das do grupo', () => {
  const rows = (group, ids, layout) => c.layoutRows(group, c.arrangeGroup(group, ids, layout, true), layout).map((r) => r.map((x) => (x.hidden ? `(${x.id})` : x.span === 2 ? `${x.id}*` : x.id)))
  // Blocos: 1 fileira só
  assert.deepEqual(rows('tiles', TILES, L({}, ['wifi'])), [['(wifi)', 'bluetooth', 'gameMode']])
  assert.deepEqual(rows('tiles', TILES, L({}, ['bluetooth'], W('wifi'))), [['wifi*', '(bluetooth)', 'gameMode']])
  assert.deepEqual(rows('tiles', TILES, L({}, TILES)), [['(wifi)', '(bluetooth)', '(gameMode)']])
  // Conexões: a fileira de cima está cheia, o quadradinho vai para a de baixo
  assert.deepEqual(rows('connections', ALL_CONNECTIONS, L({}, ['hotspot'])), [['airplane', 'display', 'tailscale'], ['(hotspot)', 'vpn']])
  assert.deepEqual(rows('connections', ALL_CONNECTIONS, L({}, ['vpn'])), [['airplane', 'hotspot', 'display'], ['tailscale', '(vpn)']])
  // tudo escondido
  assert.deepEqual(rows('connections', ALL_CONNECTIONS, L({}, ALL_CONNECTIONS)), [ALL_CONNECTIONS.map((id) => `(${id})`)])
  // item escondido não conta coluna: com o Modo Jogo escondido o Wi-Fi largo cabe
  const layout = L({}, ['gameMode'], W('wifi'))
  assert.deepEqual(rows('tiles', TILES, layout), [['wifi*', 'bluetooth', '(gameMode)']])
})

test('cellStyle: Blocos esticam pela quantidade de colunas; Conexões mantêm a largura de coluna; escondido é um quadrado fixo', () => {
  const cell = (id, span, hidden = false) => ({ id, hidden, span })
  assert.deepEqual(c.cellStyle('tiles', cell('wifi', 1)), { flex: '1 1 0%', minWidth: 'calc((100% - 16px) / 3)' })
  assert.deepEqual(c.cellStyle('tiles', cell('wifi', 2)), { flex: '2 1 0%' })
  assert.deepEqual(c.cellStyle('tiles', cell('wifi', 1, true)), { flex: 'none', width: 44, height: 44 })
  assert.deepEqual(c.cellStyle('connections', cell('vpn', 1, true)), { flex: 'none', width: 30, height: 30 })
  assert.equal(c.cellStyle('connections', cell('vpn', 1)).flex, '0 1 calc((100% - 16px) / 3 * 1 + 0px)')
  assert.equal(c.cellStyle('connections', cell('vpn', 2)).flex, '0 1 calc((100% - 16px) / 3 * 2 + 8px)')
  assert.equal(c.cellStyle('windows', cell('lock', 1)), undefined)
})

test('normalizeControlLayout com sizes: só Blocos e Conexões, só o valor 2, id conhecido', () => {
  const n = c.normalizeControlLayout({ sizes: { wifi: 2, bluetooth: 1, gameMode: '2', hotspot: true, vpn: 2, lock: 2, settings: 2, nada: 2, display: null } })
  assert.deepEqual(n.sizes, { wifi: 2, vpn: 2 })
  for (const raw of [{ sizes: 3 }, { sizes: [] }, { sizes: 'wifi' }, { sizes: {} }, { sizes: { wifi: 1 } }, { sizes: { lock: 2 } }]) assert.equal(c.normalizeControlLayout(raw), c.DEFAULT_CONTROL_LAYOUT)
  assert.deepEqual(c.normalizeControlLayout({ hidden: ['snip'] }).sizes, {}) // sempre existe
  assert.deepEqual(c.DEFAULT_CONTROL_LAYOUT, { order: {}, hidden: [], sizes: {} })
})

test('compactLayout e isDefaultLayout contam sizes; tamanho inválido some e o padrão volta quando o último largo sai', () => {
  assert.ok(!c.isDefaultLayout(L({}, [], W('wifi'))))
  assert.ok(c.isDefaultLayout(L({}, [], { wifi: 1 }))) // 1 não é gravado
  assert.ok(c.isDefaultLayout(L({}, [], W('lock')))) // grupo que não tem tamanho
  const kept = c.compactLayout(L({}, ['snip'], { wifi: 2, lock: 2, nada: 2 }))
  assert.deepEqual(kept.sizes, { wifi: 2 })
  let l = c.toggleSize(c.DEFAULT_CONTROL_LAYOUT, 'tiles', ['wifi', 'bluetooth'], 'wifi')
  assert.ok(!c.isDefaultLayout(l))
  l = c.toggleSize(l, 'tiles', ['wifi', 'bluetooth'], 'wifi')
  assert.ok(c.isDefaultLayout(l)) // o Padrão apaga a chave
})

test('normalizeSettings: control com sizes passa limpo', () => {
  const s = normalizeSettings({ control: { sizes: { wifi: 2, lock: 2 } } })
  assert.deepEqual(s.control, { order: {}, hidden: [], sizes: { wifi: 2 } })
})

test('a ponte do celular deixa o sizes passar junto com o control', async () => {
  const { createRequire } = await import('node:module')
  const { sanitize } = createRequire(import.meta.url)('../../../phone/mirror.js')
  const out = sanitize({ type: 'notchConfig', control: L({}, [], W('wifi')) })
  assert.deepEqual(out.control, L({}, [], W('wifi')))
})

// ---------- invariantes dos componentes (CC3) ----------
test('control-edit: alça de tamanho (data-edit-size), quadradinho do escondido e Shift + setas; os blocos e as conexões usam SizedGroup', () => {
  const edit = read('components/control-edit.tsx')
  assert.match(edit, /data-edit-size=\{id\}/)
  assert.match(edit, /MoveHorizontal/)
  assert.match(edit, /shiftKey/)
  assert.match(edit, /Sem espaço nesta fileira: esconda um item para aumentar/)
  assert.match(edit, /data-edit-square/)
  assert.match(edit, /export function SizedGroup/)
  assert.match(edit, /fitLayout\(/) // mostrar e mudar de lugar já gravam os tamanhos encaixados
  // o selo "app" (parte 2) continua no canto de baixo à esquerda; a alça fica no de baixo à direita
  assert.match(edit, /data-edit-app=\{id\}/)
  assert.match(edit, /-bottom-\[3px\] -left-\[3px\]/)
  assert.match(edit, /-right-\[3px\] -bottom-\[3px\]/)
  assert.ok(!/animate-/.test(edit) && !/infinite/i.test(edit))
  assert.match(read('components/device-panel.tsx'), /<SizedGroup\s+group="tiles"/)
  assert.match(read('components/quick-toggles.tsx'), /<SizedGroup\s+group="connections"/)
})

test('a alça de tamanho só existe em grupo com tamanho e não no celular (EditSlot devolve o filho puro no celular)', () => {
  const edit = read('components/control-edit.tsx')
  assert.match(edit, /const sizable = isSizeGroup\(group\)/)
  assert.match(edit, /if \(!props\.edit\.editing \|\| remote\) return <>\{props\.children\}<\/>/)
})

test('no host: o `controle` do config guarda os tamanhos em `tamanhos` e o contrato fala de sizes', () => {
  const host = fs.readFileSync(new URL('../../../host/settings-extra.ps1', import.meta.url), 'utf8')
  assert.match(host, /tamanhos = \(Get-ExtraProp \$ui 'sizes'\)/)
  assert.match(host, /sizes = \$sizes/)
})
