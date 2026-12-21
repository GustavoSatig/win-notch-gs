// Central › Aba Controle editável (CE1): regras puras de lib/control-layout.ts e invariantes dos componentes.
// Rodar (em notch2/ui): node --test tools/testes/controle-editavel.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const c = await import('../../src/lib/control-layout.ts')
const { normalizeSettings, DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')

const read = (rel) => fs.readFileSync(new URL(`../../src/${rel}`, import.meta.url), 'utf8')
const L = (order = {}, hidden = []) => ({ order, hidden })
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
  assert.deepEqual(s.control, { order: { windows: ['lock'] }, hidden: ['docker'] })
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
  assert.match(quick, /arrangeGroup\('connections'/)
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
