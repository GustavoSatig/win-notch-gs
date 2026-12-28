// A tela "O que aparece" (Ajustes › Aparência, parte 4 de 6 de Notch e Dock): linhas e fichas (lib/item-edit.ts), arrasto (lib/item-drag.ts), perfis com desfazer (lib/profiles.ts),
// índice da busca e a prévia sem mensagens. A conta de quem aparece em cada superfície é de lib/surface-items.ts (itens-superficie.test.mjs)
// Rodar (em notch2/ui): node --test tools/testes/itens-tela.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const E = await import('../../src/lib/item-edit.ts')
const D = await import('../../src/lib/item-drag.ts')
const P = await import('../../src/lib/profiles.ts')
const S = await import('../../src/lib/surface-items.ts')
const { DEFAULT_SETTINGS } = await import('../../src/lib/settings.ts')
const { SETTING_IDS } = await import('../../src/lib/settings-pages.ts')
const { SETTINGS_INDEX, searchSettings } = await import('../../src/lib/settings-index.ts')

const src = (rel) => readFileSync(fileURLToPath(new URL(`../../src/${rel}`, import.meta.url)), 'utf8')
const settings = (layout, over = {}) => ({ ...DEFAULT_SETTINGS, layout, closed: { ...DEFAULT_SETTINGS.closed, system: false, ...over.closed }, dock: { ...DEFAULT_SETTINGS.dock, tray: true, ...over.dock }, ...over, ...(over.closed ? { closed: { ...DEFAULT_SETTINGS.closed, ...over.closed } } : null) })
const ALL = { hidden: () => false, lock: () => null }
const rows = (s, avail = ALL) => E.rowItems(E.sourceOf(s), avail)
const on = (s, surface) => S.itemsFor(E.sourceOf(s), surface).join(' ')

test('linhas: cada modo mostra as suas (Só notch: Notch e Fora; Só dock: Dock e Fora; Os dois: as três)', () => {
  assert.deepEqual(E.rowsOfMode('notch'), ['notch', 'out'])
  assert.deepEqual(E.rowsOfMode('dock'), ['dock', 'out'])
  assert.deepEqual(E.rowsOfMode('both'), ['notch', 'dock', 'out'])
})

test('linhas: o que está ligado vai para a linha da superfície, o resto para "Fora", e os que só existem no dock não aparecem no Só notch', () => {
  const r = rows(settings('notch'))
  assert.deepEqual(r.dock, [])
  assert.ok(r.notch.includes('neko') && r.notch.includes('time'))
  assert.ok(r.out.includes('system') && r.out.includes('bell') && r.out.includes('date') && r.out.includes('status'))
  for (const dockOnly of ['windows', 'apps', 'trayIcons', 'tray', 'desktop']) assert.ok(![...r.notch, ...r.out].includes(dockOnly), `${dockOnly} não existe no notch`)
  const both = rows(settings('both'))
  assert.ok(both.dock.includes('neko') && both.dock.includes('windows') && both.dock.includes('apps'))
  assert.ok(!both.notch.includes('neko'), 'o Neko mora no dock em "Os dois"')
  assert.ok(both.notch.includes('time') && both.notch.includes('bell') && both.notch.includes('status'))
  // cada item aparece em "Fora" só quando não está ligado em nenhuma linha do modo
  for (const id of both.out) assert.ok(!both.notch.includes(id) && !both.dock.includes(id), id)
})

test('linhas: ficha travada (módulo desligado, capacidade que falta) fica em "Fora"; sem a bandeja os itens dela nem aparecem', () => {
  const active = { claude: true, media: false, usage: true, agents: true, queue: true }
  const avail = E.availability((cap) => cap !== 'fps' && cap !== 'tray', active)
  const r = rows(settings('dock'), avail)
  assert.ok(r.out.includes('media') && r.out.includes('fps'), 'locked: em Fora')
  assert.ok(!r.dock.includes('media') && !r.dock.includes('fps'))
  assert.deepEqual(avail.lock('media'), { kind: 'module', module: 'media' })
  assert.deepEqual(avail.lock('fps'), { kind: 'cap', cap: 'fps' })
  assert.equal(avail.lock('time'), null)
  for (const id of ['trayIcons', 'tray']) assert.ok(![...r.dock, ...r.out].includes(id), `${id} sem bandeja`)
})

test('clicar na ficha: item com chave própria escreve nela; item solto vai para surfaceItems; "Fora" liga na casa do item', () => {
  // Só notch: closed.*
  const notch = settings('notch')
  assert.equal(E.toggleChip(notch, 'time', 'notch').closed.time, false)
  assert.equal(E.toggleChip(notch, 'system', 'out').closed.system, true)
  // data, status e sino do Só notch são soltos (desligados de fábrica, `on` guardado liga)
  const withDate = E.toggleChip(notch, 'date', 'out')
  assert.equal(withDate.surfaceItems.notch.on.date, true)
  assert.equal(on(withDate, 'notch').includes('date'), true)
  assert.ok(S.isDefaultItems(E.toggleChip(withDate, 'date', 'notch').surfaceItems), 'desligar de volta apaga o `on` (só o que foge do padrão fica)')
  // Só dock: closed.* e dock.tray/status/date
  const dock = settings('dock')
  assert.equal(E.toggleChip(dock, 'trayIcons', 'dock').dock.tray, false)
  assert.equal(E.toggleChip(dock, 'status', 'dock').dock.status, false)
  assert.equal(E.toggleChip(dock, 'date', 'dock').dock.date, false)
  assert.equal(E.toggleChip(dock, 'media', 'dock').closed.media, false)
  assert.equal(E.toggleChip(dock, 'windows', 'out').surfaceItems.dock.on.windows, true, 'o ⊞ do Só dock é solto')
  // Os dois: tudo em surfaceItems.both; nenhuma chave de closed/dock muda
  const both = settings('both')
  const off = E.toggleChip(both, 'time', 'notch')
  assert.equal(off.closed, both.closed)
  assert.equal(off.dock, both.dock)
  assert.equal(off.surfaceItems.both.notch.on.time, false)
  assert.equal(on(off, 'notch').includes('time'), false)
  // casa do item: o Neko e o que é do dock ligam embaixo; o resto, em cima
  assert.equal(E.homeSurface('both', 'neko'), 'dock')
  assert.equal(E.homeSurface('both', 'windows'), 'dock')
  assert.equal(E.homeSurface('both', 'time'), 'notch')
  assert.equal(E.homeSurface('dock', 'time'), 'dock')
  assert.equal(E.homeSurface('notch', 'time'), 'notch')
  assert.equal(E.toggleChip(both, 'neko', 'out').surfaceItems.both.dock.on.neko, undefined, 'já ligado no dock: mesmo objeto de antes')
})

test('soltar a ficha: na mesma linha muda a ordem; em outra linha muda de lugar; em "Fora" desliga; onde o item não existe não faz nada', () => {
  const both = settings('both')
  // ordem no notch: a hora antes de tudo
  const first = rows(both).notch[0]
  const moved = E.applyDrop(both, { id: 'time', from: 'notch', to: 'notch', before: first })
  assert.equal(rows(moved).notch[0], 'time')
  // mesma posição: nada muda
  assert.equal(E.applyDrop(both, { id: first, from: 'notch', to: 'notch', before: rows(both).notch[1] }), both)
  // para o fim da linha
  const last = E.applyDrop(both, { id: 'time', from: 'notch', to: 'notch', before: null })
  assert.equal(rows(last).notch.at(-1), 'time')
  // da linha do notch para a do dock: sai de um e entra no outro
  const across = E.applyDrop(both, { id: 'media', from: 'notch', to: 'dock', before: 'apps' })
  assert.ok(!rows(across).notch.includes('media') && rows(across).dock.includes('media'))
  assert.ok(rows(across).dock.indexOf('media') < rows(across).dock.indexOf('apps'))
  // de "Fora" para uma linha liga ali
  const fromOut = E.applyDrop(both, { id: 'system', from: 'out', to: 'dock', before: null })
  assert.ok(rows(fromOut).dock.includes('system') && !rows(fromOut).out.includes('system'))
  // para "Fora": desliga só naquela linha
  const toOut = E.applyDrop(both, { id: 'bell', from: 'notch', to: 'out', before: null })
  assert.ok(rows(toOut).out.includes('bell'))
  // o ⊞ só existe no dock: soltar no notch não faz nada
  assert.equal(E.applyDrop(both, { id: 'windows', from: 'dock', to: 'notch', before: null }), both)
  // Só notch não tem a linha do dock
  assert.equal(E.applyDrop(settings('notch'), { id: 'time', from: 'notch', to: 'dock', before: null }).layout, 'notch')
  assert.deepEqual(rows(E.applyDrop(settings('notch'), { id: 'time', from: 'notch', to: 'dock', before: null })).dock, [])
  // a ordem vale em Só dock também (e guarda só o que foge do padrão)
  const dock = E.applyDrop(settings('dock'), { id: 'time', from: 'dock', to: 'dock', before: 'neko' })
  assert.deepEqual(rows(dock).dock.slice(0, 2), ['neko', 'time'])
})

test('ordem guardada por modo: Só notch, Só dock e Os dois não se misturam', () => {
  const a = E.applyDrop(settings('both'), { id: 'time', from: 'notch', to: 'notch', before: null })
  assert.deepEqual(a.surfaceItems.notch, S.EMPTY_LIST)
  assert.deepEqual(a.surfaceItems.dock, S.EMPTY_LIST)
  assert.ok(a.surfaceItems.both.notch.order.length > 0)
  const b = E.applyDrop(settings('notch'), { id: 'time', from: 'notch', to: 'notch', before: 'neko' })
  assert.deepEqual(b.surfaceItems.both.notch, S.EMPTY_LIST)
})

test('menu da ficha: Notch, Dock, Nos dois, Nenhum só com o que o modo e o item permitem', () => {
  assert.deepEqual(E.placesFor('both', 'time'), ['notch', 'dock', 'both', 'none'])
  assert.deepEqual(E.placesFor('both', 'windows'), ['dock', 'none'])
  assert.deepEqual(E.placesFor('notch', 'time'), ['notch', 'none'])
  assert.deepEqual(E.placesFor('dock', 'time'), ['dock', 'none'])
  const both = settings('both')
  assert.equal(E.placeOf(both, 'time'), 'notch')
  assert.equal(E.placeOf(both, 'neko'), 'dock')
  assert.equal(E.placeOf(both, 'system'), 'none')
  const twice = E.applyPlace(both, 'time', 'both')
  assert.equal(E.placeOf(twice, 'time'), 'both')
  assert.ok(rows(twice).notch.includes('time') && rows(twice).dock.includes('time'), 'um item pode ficar nos dois, se ele ligar')
  assert.equal(E.placeOf(E.applyPlace(twice, 'time', 'dock'), 'time'), 'dock')
  assert.equal(E.placeOf(E.applyPlace(twice, 'time', 'none'), 'time'), 'none')
  // Só notch: "Nenhum" desliga em closed
  assert.equal(E.applyPlace(settings('notch'), 'time', 'none').closed.time, false)
  // item que só existe no dock: "Notch" não existe no menu e, se vier, não liga
  assert.equal(E.applyPlace(both, 'windows', 'notch').surfaceItems.both.notch.on.windows, undefined)
})

test('teclado: Alt + ← → andam uma posição na linha e Alt + ↑ ↓ trocam de linha', () => {
  const both = settings('both')
  const list = rows(both).notch
  const right = E.shiftWithin(both, 'notch', list[0], 1, list)
  assert.equal(rows(right).notch[1], list[0])
  const left = E.shiftWithin(both, 'notch', list[2], -1, list)
  assert.equal(rows(left).notch[1], list[2])
  assert.equal(E.shiftWithin(both, 'notch', list[0], -1, list), both, 'no começo: nada')
  assert.equal(E.shiftWithin(both, 'notch', list.at(-1), 1, list), both, 'no fim: nada')
  const down = E.shiftRow(both, 'media', 'notch', 1)
  assert.ok(rows(down).dock.includes('media') && !rows(down).notch.includes('media'))
  const out = E.shiftRow(both, 'media', 'dock', 1)
  assert.equal(out, both, 'media não está no dock: nada')
  assert.ok(rows(E.shiftRow(both, 'time', 'notch', 1)).dock.includes('time'))
  assert.equal(E.shiftRow(both, 'time', 'notch', -1), both, 'em cima do notch não há linha')
})

test('regra de não repetir: a bateria some com o status no mesmo lugar e a data do Só dock vai junto da hora; a ficha avisa', () => {
  const dock = settings('dock', { dock: { status: true }, closed: { battery: true } })
  assert.equal(E.suppressedBy(E.sourceOf(dock), 'dock', 'battery'), 'status')
  const noTime = settings('dock', { closed: { time: false } })
  assert.equal(E.suppressedBy(E.sourceOf(noTime), 'dock', 'date'), 'time')
  assert.equal(E.suppressedBy(E.sourceOf(settings('notch')), 'notch', 'time'), null)
})

test('arrasto: o ponteiro decide a linha e a ficha seguinte; fora de todas as linhas não solta; limiar de 5 px', () => {
  assert.equal(D.farEnough(3, 3), false)
  assert.equal(D.farEnough(4, 4), true)
  const box = (x, y, w, h) => ({ x, y, w, h })
  const rowsGeo = [
    { row: 'notch', box: box(0, 0, 400, 60), chips: [{ id: 'a', box: box(0, 0, 80, 26) }, { id: 'b', box: box(90, 0, 80, 26) }, { id: 'c', box: box(180, 0, 80, 26) }, { id: 'd', box: box(0, 32, 80, 26) }] },
    { row: 'dock', box: box(0, 70, 400, 30), chips: [{ id: 'e', box: box(0, 70, 80, 26) }] },
    { row: 'out', box: box(0, 110, 400, 30), chips: [] },
  ]
  assert.deepEqual(D.dropAt(rowsGeo, 'a', 100, 10), { row: 'notch', before: 'b' }, 'na metade esquerda de b')
  assert.deepEqual(D.dropAt(rowsGeo, 'a', 150, 10), { row: 'notch', before: 'c' }, 'na metade direita de b: depois dele')
  assert.deepEqual(D.dropAt(rowsGeo, 'd', 10, 10), { row: 'notch', before: 'a' })
  assert.deepEqual(D.dropAt(rowsGeo, 'a', 300, 10), { row: 'notch', before: 'd' }, 'passou de c: vem antes de d (a linha de baixo)')
  assert.deepEqual(D.dropAt(rowsGeo, 'a', 300, 45), { row: 'notch', before: null }, 'depois de d, no fim')
  assert.deepEqual(D.dropAt(rowsGeo, 'a', 30, 80), { row: 'dock', before: 'e' })
  assert.deepEqual(D.dropAt(rowsGeo, 'a', 200, 120), { row: 'out', before: null })
  assert.equal(D.dropAt(rowsGeo, 'a', 200, 300), null)
  assert.deepEqual(D.dropAt(rowsGeo, 'a', 200, 65), { row: 'dock', before: 'e' }, 'na folga entre linhas: a mais próxima (e acima da ficha dela)')
})

test('perfis: Mínimo deixa só o Neko e a hora no notch; Padrão volta o modo atual ao de fábrica', () => {
  const messy = settings('dock', { closed: { media: false, system: true, mascot: false }, dock: { tray: true, status: false, date: false }, thin: true, variant: { notch: 'neko', dock: 'neko' } })
  const messyOrdered = E.applyDrop(messy, { id: 'time', from: 'dock', to: 'dock', before: 'neko' })
  const minimal = P.applyPatch(messyOrdered, P.minimalPatch(messyOrdered))
  assert.equal(minimal.layout, 'notch')
  assert.equal(minimal.variant.notch, 'strip')
  assert.equal(minimal.thin, false)
  assert.equal(on(minimal, 'notch'), 'neko time')
  assert.deepEqual(minimal.surfaceItems.notch, S.EMPTY_LIST)
  assert.deepEqual(minimal.surfaceItems.dock, messyOrdered.surfaceItems.dock, 'a lista do Só dock não é do perfil')
  // Padrão no Só dock: closed.* e dock.tray/status/date de fábrica, lista do dock apagada; o resto fica
  const def = P.applyPatch(messyOrdered, P.defaultPatch(messyOrdered))
  assert.deepEqual(def.closed, { ...DEFAULT_SETTINGS.closed, seconds: messyOrdered.closed.seconds })
  assert.equal(def.dock.tray, DEFAULT_SETTINGS.dock.tray)
  assert.equal(def.dock.status, DEFAULT_SETTINGS.dock.status)
  assert.equal(def.dock.date, DEFAULT_SETTINGS.dock.date)
  assert.equal(def.dock.edge, messyOrdered.dock.edge, 'só o que é item')
  assert.deepEqual(def.surfaceItems.dock, S.EMPTY_LIST)
  assert.equal(def.layout, 'dock')
  assert.equal(def.thin, true, 'o Modo fino não é item')
  // Padrão em "Os dois": só as listas dele
  const bothMessy = E.toggleChip(settings('both', { closed: { system: true } }), 'time', 'notch')
  const bothDef = P.applyPatch(bothMessy, P.defaultPatch(bothMessy))
  assert.deepEqual(bothDef.surfaceItems.both, { notch: S.EMPTY_LIST, dock: S.EMPTY_LIST })
  assert.equal(bothDef.closed, bothMessy.closed, 'em "Os dois" não mexe nas chaves de Só notch e Só dock')
  assert.equal(bothDef.layout, 'both')
})

test('desfazer: devolve só o que o perfil mexeu e deixa o que se mudou depois', () => {
  const before = settings('dock', { closed: { media: false }, dock: { status: false } })
  const patch = P.minimalPatch(before)
  const inverse = P.inversePatch(before, patch)
  const after = P.applyPatch(before, patch)
  assert.equal(after.layout, 'notch')
  // depois do perfil o Gustavo mexeu em outra coisa (o tamanho e uma chave que o perfil não toca)
  const later = { ...after, size: 'G', dock: { ...after.dock, magnify: true }, sound: false }
  const undone = P.applyPatch(later, inverse)
  assert.equal(undone.layout, 'dock')
  assert.deepEqual(undone.closed, before.closed)
  assert.equal(undone.dock.status, false)
  assert.equal(undone.size, 'G')
  assert.equal(undone.dock.magnify, true)
  assert.equal(undone.sound, false)
  assert.equal(undone.surfaceItems, before.surfaceItems)
  assert.equal(P.UNDO_MS, 10_000)
  // o remendo é um objeto novo: desfazer não depende de guardar os ajustes inteiros
  assert.ok(Object.keys(inverse.closed).length === Object.keys(patch.closed).length)
})

test('busca: "relógio", "bandeja" e "iniciar" levam às fichas; os ids antigos de Indicadores e Dock continuam todos', () => {
  const first = (q, can) => searchSettings(q, [], can).entries[0]?.id
  assert.equal(first('relogio'), 'closed.time')
  assert.equal(first('iniciar'), 'items.windows')
  assert.ok(searchSettings('bandeja').entries.some((e) => e.id === 'dock.tray' && e.page === 'items'))
  assert.ok(searchSettings('bandeja').entries.some((e) => e.id === 'items.trayMenu'))
  assert.ok(searchSettings('os dois').entries.some((e) => e.id === 'items.profile'))
  assert.equal(first('esconder sozinho'), 'dock.autoHide')
  assert.equal(first('crescem'), 'dock.magnify')
  const old = ['closed.mascot', 'closed.time', 'closed.seconds', 'closed.media', 'closed.limit', 'closed.system', 'closed.battery', 'closed.queue', 'closed.fps', 'closed.usage', 'closed.agents', 'closed.thin', 'dock.openApps', 'dock.openFirst', 'dock.thumbnails', 'dock.notifications', 'dock.notifApps', 'dock.status', 'dock.tray', 'dock.trayMenu', 'dock.date', 'mode.layout', 'mode.dockEdge', 'mode.hideTaskbar', 'mode.reserve']
  for (const id of old) assert.ok(SETTING_IDS.includes(id), `nenhum SettingId some: ${id}`)
  for (const id of ['items.windows', 'items.apps', 'items.trayMenu', 'items.bell', 'items.desktop', 'items.profile', 'dock.autoHide', 'dock.magnify']) assert.ok(SETTING_IDS.includes(id), id)
})

test('todo ajuste das páginas O que aparece, Modo e Dock tem uma linha na tela ou cai num fallback que tem', () => {
  const pageSources = ['components/settings-items.tsx', 'components/settings-mode.tsx', 'components/settings-dock.tsx'].map(src).join('\n')
  const fromChips = new Set(Object.values(E.ITEM_SETTING))
  const byId = Object.fromEntries(SETTINGS_INDEX.map((e) => [e.id, e]))
  const hasRow = (id) => fromChips.has(id) || pageSources.includes(`"${id}"`) || pageSources.includes(`'${id}'`)
  for (const entry of SETTINGS_INDEX.filter((e) => ['items', 'mode', 'dock'].includes(e.page))) {
    const ok = hasRow(entry.id) || (entry.fallback && hasRow(entry.fallback) && byId[entry.fallback].page === entry.page)
    assert.ok(ok, `${entry.id} (${entry.page}) sem linha nem fallback`)
  }
  // cada ficha de item tem o seu id e os ids são distintos
  assert.equal(new Set(Object.values(E.ITEM_SETTING)).size, S.ITEM_IDS.length)
  for (const id of S.ITEM_IDS) assert.ok(SETTING_IDS.includes(E.ITEM_SETTING[id]), id)
})

test('a prévia não manda mensagem ao host: nem importa o canal, e o dock e o notch só deixam de pedir ícones e arquivos com `preview`', () => {
  const preview = src('components/surface-preview.tsx')
  assert.ok(!/lib\/bridge|\bsend\(|sendFiles|onHostMessage|requestAppIcons/.test(preview), 'o arquivo da prévia não fala com o host')
  assert.ok(/inert/.test(preview), 'nada nela recebe clique')
  // as capacidades que fazem o dock mandar mensagens ficam desligadas só dentro dela
  for (const cap of ['winKey', 'drives', 'dockBadges', 'dockThumbs']) assert.ok(new RegExp(`${cap}: false`).test(preview), cap)
  const dock = src('components/dock-bar.tsx')
  assert.ok(/if \(!preview\) requestAppIcons\(list/.test(dock) && /if \(!preview\) requestAppIcons\(trayShown/.test(dock), 'o dock da prévia não pede ícones')
  assert.ok(/\{!preview && <FileDropHint \/>\}/.test(dock) && /\{!preview && <FileDropHint \/>\}/.test(src('components/closed-pill.tsx')))
  // as mensagens que sobram no dock saem de clique, roda do mouse ou arrasto (a prévia é `inert`) ou das capacidades acima
  const sends = [...dock.matchAll(/\bsend\(\{ type: '(\w+)'/g)].map((m) => m[1]).sort()
  assert.deepEqual(sends, ['dockSlots', 'dockSlots', 'taskbarKey'], 'se o dock passar a mandar outra mensagem, confira a prévia')
})
