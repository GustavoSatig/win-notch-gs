'use strict'
// Regras por desktop (parte 3 de docs/planos/linux-outros-desktops.md): o caminho do i3 comparado chamada a chamada com o que era antes
// dela, e o que muda fora do i3 (painéis, reserva, todas as áreas, limites, compositor, atalhos). Tudo com falsos.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createNotchWindow } = require('../window')
const { NO_PANELS, strutEdges, readPanels, workAreaGap, createPanelWatch, desktopMessage } = require('../panels')
const { buildCapabilities, desktopLimits } = require('../capabilities')
const { launchTable, resolveLaunch, createLauncher } = require('../launch')
const { waitCompositor, HINTS } = require('../wm/detect')
const drag = require('../drag')
const { createPlacement } = require('../placement')
const { createReserve, strutPartial } = require('../reserve')
const { recordedWindow, RecordedX, recordedI3, fakeScreen, OWN } = require('./fakes/desktop-gravado')

const noLog = () => {}
const MON = { x: 0, y: 0, width: 1920, height: 1080 }
const FULL = { width: 1920, height: 1080 }
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notch-regras-'))

/**
 * A vida inteira do notch num WM, do abrir ao fechar, com as peças de verdade: abre no topo, some e volta da tela cheia, digita,
 * vira dock com reserva, volta a notch. Devolve a lista de chamadas.
 */
async function lifeCycle(kind, { minor = 23, panels = { top: 0, bottom: 0 } } = {}) {
  /** @type {string[]} */ const calls = []
  const x = new RecordedX(calls)
  const srv = await recordedI3(calls, { minor })
  const dir = tmp()
  try {
    const i3Socket = kind === 'i3' ? srv.sock : null
    const conn = /** @type {any} */ (x)
    const screen = /** @type {any} */ (fakeScreen())
    let layout = /** @type {'notch' | 'dock'} */ ('notch')
    const w = createNotchWindow({ BrowserWindow: /** @type {any} */ (recordedWindow(calls)), screen, conn, wm: { kind, name: kind }, compositor: true, url: '', preload: '', opaqueCss: '', log: noLog, zoom: 1, offsetY: 0, i3Socket })
    const reserve = createReserve({ wm: kind, conn, xid: () => OWN, i3Socket, stateFile: path.join(dir, 'g.json'), log: noLog })
    const place = createPlacement({ screen, log: noLog, send: () => {}, window: () => w, layout: () => layout, offsetY: 0, reservedDip: () => reserve.px, panels: () => panels, load: () => ({ screen: null, places: {} }), save: () => {}, button: async () => null })
    x.put(1, '_NET_ACTIVE_WINDOW', [500])
    const step = (/** @type {string} */ name) => calls.push(`# ${name}`)
    step('abrir'); await place.restore(); await w.show()
    step('tela cheia'); await w.setHidden(true); await w.setHidden(false)
    step('teclado'); await w.setKeyboard(true); await w.setKeyboard(false)
    step('dock'); layout = 'dock'; await place.restore(); await reserve.apply(50, MON, FULL, panels.bottom); await place.restore()
    step('notch'); layout = 'notch'; await place.restore(); await reserve.apply(0, MON, FULL)
    step('fechar com reserva'); await reserve.apply(58, MON, FULL, panels.bottom); await reserve.release()
    return calls
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }) }
}

// ---------- i3: nada mudou ----------

const TINY = 'win.setShape([{"x":0,"y":0,"width":1,"height":1}])'
// Gravado com o código de antes desta fase (main em 487da52). Mudou aqui = mudou o i3 do Gustavo.
const I3_COMMON = [
  'new BrowserWindow type=notification x=510 y=0',
  '# abrir',
  'x.setInputHint(100, false)', TINY, 'win.showInactive()',
  'i3: [id=100] sticky enable, border none',
  'i3: [id=100] move absolute position 510 0',
  '# tela cheia',
  'win.setBackgroundThrottling(true)', 'win.hide()', 'win.setBackgroundThrottling(false)', TINY, 'win.showInactive()',
  'x.setInputHint(100, false)',
  'i3: [id=100] sticky enable, border none',
  'i3: [id=100] move absolute position 510 0',
  '# teclado',
  'x.setInputHint(100, true)', 'x.sendToRoot(100, _NET_ACTIVE_WINDOW, [2,0,0])', 'win.focus()',
  'x.setInputHint(100, false)', 'x.sendToRoot(500, _NET_ACTIVE_WINDOW, [2,0,100])',
  '# dock',
  'i3: [id=100] move absolute position 510 660',
]

test('i3 ≥ 4.22: a sequência de chamadas é a mesma de antes, uma a uma', async () => {
  assert.deepEqual(await lifeCycle('i3'), [
    ...I3_COMMON,
    'i3: gaps bottom all set 58',
    '# notch', 'i3: [id=100] move absolute position 510 0', 'i3: gaps bottom all set 8',
    '# fechar com reserva', 'i3: gaps bottom all set 66', 'i3: gaps bottom all set 8',
  ])
})

test('i3 antigo (janela-fantasma): a sequência de chamadas é a mesma de antes, uma a uma', async () => {
  const ghost = (/** @type {number} */ id, /** @type {number} */ px) => [
    `x.createInputOnly(0,${1080 - px} 1920x${px})`,
    `x.setProperty32(${id}, _NET_WM_WINDOW_TYPE, [101])`,
    `x.setProperty32(${id}, _NET_WM_STRUT_PARTIAL, [0,0,0,${px},0,0,0,0,0,0,0,1919])`,
    `x.map(${id})`,
  ]
  assert.deepEqual(await lifeCycle('i3', { minor: 20 }), [
    ...I3_COMMON, ...ghost(701, 50),
    '# notch', 'i3: [id=100] move absolute position 510 0', 'x.destroy(701)',
    '# fechar com reserva', ...ghost(702, 58), 'x.destroy(702)',
  ])
})

test('i3: o main.js não observa painéis, não lê dicas e não espera compositor; limites e atalhos os de antes', async () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  assert.match(main, /if \(conn && wm\.kind !== 'i3'\) \{\n {6}panelWatch = createPanelWatch\(/)
  assert.equal((main.match(/panelWatch = createPanelWatch/g) || []).length, 1)
  assert.match(main, /wm\.kind === 'other' \? await supportedHints/)
  let asked = 0
  const x = /** @type {any} */ ({ selectionOwner: async () => { asked++; return 0 } })
  assert.equal(await waitCompositor(x, 'i3'), false)
  assert.equal(asked, 1)
  assert.deepEqual(desktopLimits({ kind: 'i3', hints: null, conn: true }), { dock: true, appBar: true, dockWindow: true })
  const t = launchTable('i3', 'i3')
  assert.deepEqual(t.lock, [{ cmd: 'i3lock', args: ['-c', '000000'] }, { cmd: 'loginctl', args: ['lock-session'] }])
  assert.deepEqual(t.signout, [{ cmd: 'i3-msg', args: ['exit'] }])
  assert.deepEqual(t.settings.map((c) => c.cmd), ['cinnamon-settings', 'gnome-control-center', 'xfce4-settings-manager'])
})

// ---------- fora do i3: janela ----------

test('fora do i3: voltar da tela cheia refaz "todas as áreas"', async () => {
  for (const kind of ['openbox', 'kde', 'cinnamon', 'other']) {
    const calls = await lifeCycle(kind)
    const back = calls.slice(calls.indexOf('# tela cheia'), calls.indexOf('# teclado'))
    const shown = back.indexOf('win.showInactive()')
    assert.ok(shown > 0 && back.indexOf('win.setVisibleOnAllWorkspaces(true)') > shown, kind)
    assert.ok(!calls.some((c) => c.startsWith('i3:')), kind)
  }
})

test('fora do i3 com painéis de 40 px: o notch abre abaixo do de cima, o dock para acima do de baixo e a reserva soma', async () => {
  const calls = await lifeCycle('xfce', { panels: { top: 40, bottom: 40 } })
  assert.ok(calls.includes('win.setPosition(510, 40)'))
  assert.ok(calls.includes('win.setPosition(510, 620)')) // 1080 - 40 do painel - 420 da janela
  assert.ok(calls.includes('x.setProperty32(100, _NET_WM_STRUT_PARTIAL, [0,0,0,90,0,0,0,0,0,0,0,1919])'))
  assert.ok(calls.includes('x.setProperty32(100, _NET_WM_STRUT_PARTIAL, [0,0,0,98,0,0,0,0,0,0,0,1919])'))
})

// ---------- contas ----------

test('área: painel do topo e da base saem da área, com e sem a nossa reserva', () => {
  const screen = (/** @type {number} */ taken) => ({ bounds: MON, workArea: { ...MON, height: 1080 - taken } })
  const panels = { top: 40, bottom: 40 }
  assert.deepEqual(drag.screenArea(screen(0), 0, panels), { left: 0, top: 40, width: 1920, bottom: 1040 })
  assert.equal(drag.screenArea(screen(90), 50, panels).bottom, 1040) // painel 40 + reserva 50 aplicada
  assert.equal(drag.screenArea(screen(40), 50, panels).bottom, 1040) // reserva pedida e ainda não aplicada: não desce para cima do painel
  assert.equal(drag.screenArea(screen(50), 50).bottom, 1080) // sem painel, como antes
  // Os dois: a faixa do dock fica acima do painel, reservada ou não
  assert.equal(drag.areaAboveDock(screen(40), 1, panels).bottom, 990)
  assert.equal(drag.areaAboveDock(screen(90), 1, panels).bottom, 990)
  assert.equal(drag.areaAboveDock(screen(0), 1).bottom, 1030)
})

test('linux.offsetY continua somando abaixo do painel e, negativo, sobe por cima dele', async () => {
  for (const [offsetY, y] of [[10, 50], [-40, 0]]) {
    /** @type {number[][]} */ const moves = []
    const w = /** @type {any} */ ({ moveTo: async (/** @type {number} */ x, /** @type {number} */ top) => { moves.push([x, top]) }, setStepped() {}, size: { width: 900, height: 420 }, zoom: 1 })
    const p = createPlacement({ screen: /** @type {any} */ (fakeScreen()), log: noLog, send: () => {}, window: () => w, layout: () => 'notch', offsetY, reservedDip: () => 0, panels: () => ({ top: 40, bottom: 0 }), load: () => ({ screen: null, places: {} }), save: () => {}, button: async () => null })
    await p.restore()
    assert.deepEqual(moves.at(-1), [510, y])
  }
})

test('strut: painel somado; sem reserva é zero mesmo com painel; tela que não encosta na base continua sem', () => {
  assert.equal(/** @type {number[]} */ (strutPartial(50, MON, FULL, 40))[3], 90)
  assert.deepEqual(strutPartial(0, MON, FULL, 40), Array(12).fill(0))
  assert.equal(strutPartial(50, MON, { width: 1920, height: 1200 }, 40), null)
})

test('strutEdges: a partir da borda do monitor, faixa em x e valor torto', () => {
  const RIGHT = { x: 1920, y: 0, width: 1280, height: 1024 }
  const ROOT_2 = { height: 1080 }
  const bar = (/** @type {number} */ top, /** @type {number} */ bottom, from = 0, to = 1919) => [0, 0, top, bottom, 0, 0, 0, 0, from, to, from, to]
  assert.deepEqual(strutEdges(bar(30, 40), MON, ROOT_2), { top: 30, bottom: 40 })
  assert.deepEqual(strutEdges(bar(30, 40), RIGHT, ROOT_2), { top: 0, bottom: 0 }) // a faixa é do outro monitor
  assert.deepEqual(strutEdges(bar(30, 96, 1920, 3199), RIGHT, ROOT_2), { top: 30, bottom: 40 }) // 56 px de sobra embaixo do monitor menor
  assert.deepEqual(strutEdges([0, 0, 30, 40], MON, ROOT_2), { top: 30, bottom: 40 }) // _NET_WM_STRUT antigo
  assert.deepEqual(strutEdges(bar(0, 40, 0, 0), MON, ROOT_2), { top: 0, bottom: 40 }) // faixa não preenchida
  assert.deepEqual(strutEdges(bar(0, 900), MON, ROOT_2), { top: 0, bottom: 0 }) // maior que meia tela
  assert.deepEqual(strutEdges([], MON, ROOT_2), { top: 0, bottom: 0 })
})

// ---------- panels.js ----------

const strut = (/** @type {number} */ top, /** @type {number} */ bottom, x = 0, width = 1920) => [0, 0, top, bottom, 0, 0, 0, 0, x, x + width - 1, x, x + width - 1]
const bottomBar = (/** @type {number} */ px) => ({ strut: strut(0, px), rect: { x: 0, y: 1080 - px, width: 1920, height: px } })
const topBar = (/** @type {number} */ px) => ({ strut: strut(px, 0), rect: { x: 0, y: 0, width: 1920, height: px } })
const newX = () => { const x = new RecordedX([]); return { x, conn: /** @type {any} */ (x) } }

test('readPanels: soma as janelas DOCK alheias da tela do notch, ignora as nossas, as escondidas e as de outra tela', async () => {
  const { x, conn } = newX()
  assert.deepEqual(await readPanels(conn, MON, []), NO_PANELS)
  x.addDock(10, topBar(28))
  x.addDock(11, { ...bottomBar(40), legacy: true, strut: [0, 0, 0, 40] })
  x.addDock(12, { cls: 'Plank', ...bottomBar(60) })
  x.addDock(OWN, bottomBar(200)) // o próprio notch com a reserva
  x.addDock(13, bottomBar(300)); x.hidden.add(13)
  x.addDock(14, { strut: strut(0, 500, 1920, 1280), rect: { x: 1920, y: 580, width: 1280, height: 500 } })
  x.put(1, '_NET_CLIENT_LIST', [...x.props.get('1:_NET_CLIENT_LIST'), 99]) // janela comum
  assert.deepEqual(await readPanels(conn, MON, [OWN]), { top: 28, bottom: 60, docks: ['plank'] })
})

test('área útil: por tela com _GTK_WORKAREAS, pela área de trabalho atual, e "não sei" com _NET_WORKAREA e dois monitores', async () => {
  const { x, conn } = newX()
  assert.equal(await workAreaGap(conn, MON), null) // o WM não publica
  x.put(1, '_NET_WORKAREA', [0, 0, 1920, 1080, 0, 30, 1920, 1010])
  assert.deepEqual(await workAreaGap(conn, MON), { top: 0, bottom: 0 })
  x.put(1, '_NET_CURRENT_DESKTOP', [1])
  assert.deepEqual(await workAreaGap(conn, MON), { top: 30, bottom: 40 })
  const right = { x: 1920, y: 0, width: 1280, height: 1080 }
  x.geo.set(1, { x: 0, y: 0, width: 3200, height: 1080 })
  assert.equal(await workAreaGap(conn, right), null)
  x.put(1, '_GTK_WORKAREAS_D1', [0, 0, 1920, 1080, 1920, 0, 1280, 1050])
  assert.deepEqual(await workAreaGap(conn, right), { top: 0, bottom: 30 })
})

/** Observador ligado, com a reserva simulada pelo teste */
async function watching(kind, prepare = (/** @type {RecordedX} */ _x) => {}) {
  const { x, conn } = newX()
  prepare(x)
  const ours = { strut: 0, used: new Set() }
  /** @type {any[]} */ const changes = []
  const w = createPanelWatch({ conn, kind, own: () => [OWN], monitor: () => MON, ours: () => ours, onChange: (p) => changes.push([p.top, p.bottom]), log: noLog, debounceMs: 5 })
  await w.start()
  return { x, w, ours, changes, settle: () => new Promise((r) => setTimeout(r, 40)) }
}

test('painéis por evento: nasce, muda de tamanho (o que se esconde sozinho) e some; parar larga tudo', async () => {
  const f = await watching('xfce')
  assert.deepEqual(f.changes, [])
  f.x.addDock(10, bottomBar(40)); f.x.emitRoot('_NET_CLIENT_LIST'); f.x.emitRoot('_NET_WORKAREA'); await f.settle()
  assert.deepEqual(f.changes, [[0, 40]]) // uma vez só para a rajada
  f.x.put(10, '_NET_WM_STRUT_PARTIAL', strut(0, 1)); f.x.emitWin(10, '_NET_WM_STRUT_PARTIAL'); await f.settle()
  f.x.emitWin(10, '_NET_WM_NAME'); await f.settle() // não é da nossa conta
  assert.deepEqual(f.changes, [[0, 40], [0, 1]])
  f.x.put(1, '_NET_CLIENT_LIST', []); f.x.emitRoot('_NET_CLIENT_LIST'); await f.settle()
  assert.deepEqual(f.changes.at(-1), [0, 0])
  assert.equal(f.x.winL.get(10).length, 0)
  f.w.stop()
  assert.equal(f.x.rootL.length, 0)
})

test('Cinnamon (painel sem janela): vale a área útil medida sem a nossa reserva, que nunca vira painel', async () => {
  const f = await watching('cinnamon', (x) => x.put(1, '_NET_WORKAREA', [0, 24, 1920, 1016]))
  const area = async (/** @type {number} */ bottom) => { f.x.put(1, '_NET_WORKAREA', [0, 24, 1920, 1080 - 24 - bottom]); f.x.emitRoot('_NET_WORKAREA'); await f.settle() }
  const reserve = (/** @type {number} */ px) => { f.ours.strut = px; if (px) f.ours.used.add(px) }
  assert.deepEqual(f.changes, [[24, 40]])
  reserve(90); await area(90) // painel 40 + dock 50
  reserve(98); await area(90) // tamanho G: o WM ainda mostra a de antes
  await area(98)
  reserve(90); await area(98) // voltou ao M, com a área ainda velha: 98 não é painel
  reserve(0); await area(90) // soltou, com a área ainda velha
  assert.deepEqual(f.changes, [[24, 40]])
  await area(32) // sem a reserva, o painel mudou mesmo
  assert.deepEqual(f.changes.at(-1), [24, 32])
  reserve(82); await area(120) // com a reserva, um painel maior que ela aparece
  assert.deepEqual(f.changes.at(-1), [24, 120])
  f.w.stop()
})

test('Xfce, KDE e MATE: a área útil não entra na conta, só as janelas de painel', async () => {
  const f = await watching('mate', (x) => { x.addDock(10, bottomBar(28)); x.put(1, '_NET_WORKAREA', [0, 0, 1920, 900]) })
  assert.deepEqual(f.changes, [[0, 28]])
  f.w.stop()
})

// ---------- aviso de outro dock (Ajustes › Modo) ----------

test('linuxDesktop: nome, o primeiro dock conhecido e só os limites que faltam', () => {
  const ok = { dock: true, appBar: true }
  assert.deepEqual(desktopMessage({ name: 'Xfwm4', docks: ['plank'], limits: ok }), { type: 'linuxDesktop', name: 'Xfwm4', otherDock: 'plank', limits: [] })
  assert.deepEqual(desktopMessage({ name: null, docks: [], limits: { dock: false, appBar: false } }), { type: 'linuxDesktop', name: '', otherDock: null, limits: ['dock', 'reserve'] })
  assert.deepEqual(desktopMessage({ name: 'x', docks: ['cairo-dock', 'plank'], limits: { dock: true, appBar: false } }), { type: 'linuxDesktop', name: 'x', otherDock: 'cairo-dock', limits: ['reserve'] })
})

test('Plank abre e fecha com o notch ligado: avisa por evento, mesmo sem reservar espaço', async () => {
  const { x, conn } = newX()
  /** @type {string[][]} */ const seen = []
  const w = createPanelWatch({ conn, kind: 'xfce', own: () => [OWN], monitor: () => MON, ours: () => ({ strut: 0, used: new Set() }), onChange: (p) => seen.push(p.docks), log: noLog, debounceMs: 5 })
  const settle = () => new Promise((r) => setTimeout(r, 60))
  await w.start()
  x.addDock(12, { ...bottomBar(60), cls: 'Plank', strut: Array(12).fill(0) }); x.emitRoot('_NET_CLIENT_LIST'); await settle()
  assert.deepEqual(seen, [['plank']])
  x.put(1, '_NET_CLIENT_LIST', []); x.emitRoot('_NET_CLIENT_LIST'); await settle()
  assert.deepEqual(seen, [['plank'], []])
  w.stop()
})

test('main.js manda o linuxDesktop no ready, quando os painéis mudam e quando o WM recusa a reserva', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  assert.match(main, /case 'ready':[\s\S]{0,500}sendLinuxDesktop\(true\)/)
  assert.match(main, /async function onPanelsChanged\(\) \{\n {4}sendLinuxDesktop\(\)/)
  assert.match(main, /reserveRefused = !accepted; sendCapabilities\(\); sendLinuxDesktop\(\)/)
})

// ---------- reserva conferida ----------

test('reserva: confere a área útil e avisa se o WM não aceitou; escondido, sem área ou devolvida não conclui nada', async () => {
  /** @param {(x: RecordedX) => void} prepare @param {boolean} [release] */
  async function outcome(prepare, release = false) {
    const { x, conn } = newX()
    prepare(x)
    /** @type {boolean[]} */ const results = []
    /** @type {string[]} */ const lines = []
    const r = createReserve({ wm: 'other', conn, xid: () => OWN, i3Socket: null, stateFile: '/nao/usa', log: (m) => lines.push(m), onCheck: (ok) => results.push(ok), checkMs: 5 })
    await r.apply(50, MON, FULL, 40)
    assert.deepEqual([r.px, r.ours.strut, [...r.ours.used]], [50, 90, [90]])
    if (release) await r.release()
    await new Promise((res) => setTimeout(res, 40))
    await r.release()
    assert.equal(r.ours.strut, 0)
    return { results, refused: lines.includes('Reserva: o gerenciador de janelas não aceitou') }
  }
  const area = (/** @type {number} */ bottom) => (/** @type {RecordedX} */ x) => x.put(1, '_NET_WORKAREA', [0, 0, 1920, 1080 - bottom])
  assert.deepEqual(await outcome(area(90)), { results: [true], refused: false })
  assert.deepEqual(await outcome(area(40)), { results: [false], refused: true })
  assert.deepEqual(await outcome(() => {}), { results: [], refused: false })
  assert.deepEqual(await outcome((x) => { area(40)(x); x.hidden.add(OWN) }), { results: [], refused: false })
  assert.deepEqual(await outcome(area(40), true), { results: [], refused: false })
})

// ---------- limites, compositor e atalhos ----------

test('limites: desktops conhecidos com tudo; desconhecido pelo que anuncia; sem X, nada', () => {
  const all = { dock: true, appBar: true, dockWindow: true }
  for (const kind of /** @type {const} */ (['cinnamon', 'xfce', 'kde', 'gnome', 'mate', 'openbox', 'gala'])) assert.deepEqual(desktopLimits({ kind, hints: null, conn: true }), all, kind)
  const other = (/** @type {string[]} */ ...missing) => desktopLimits({ kind: 'other', hints: new Set(HINTS.filter((h) => !missing.includes(h))), conn: true })
  assert.deepEqual(other(), all)
  assert.deepEqual(other('_NET_CLIENT_LIST'), { ...all, dock: false })
  assert.deepEqual(other('_NET_ACTIVE_WINDOW'), { ...all, dock: false })
  assert.deepEqual(other('_NET_WM_STRUT_PARTIAL'), { ...all, appBar: false })
  assert.deepEqual(desktopLimits({ kind: 'other', hints: null, conn: true }), { dock: false, appBar: false, dockWindow: true })
  assert.deepEqual(desktopLimits({ kind: 'other', hints: null, conn: false }), { dock: false, appBar: false, dockWindow: false })
  const { caps } = buildCapabilities({ version: 'x', hasNvidiaSmi: false, dock: false, appBar: false })
  assert.deepEqual([caps.dock, caps.appBar], [false, false])
})

test('compositor: espera por ele só nos desktops que sempre têm um', async () => {
  const lateOwner = (/** @type {number} */ after) => { let n = 0; return /** @type {any} */ ({ selectionOwner: async () => (++n > after ? 7 : 0) }) }
  for (const kind of /** @type {const} */ (['cinnamon', 'gnome', 'kde'])) assert.equal(await waitCompositor(lateOwner(2), kind, { stepMs: 1 }), true, kind)
  for (const kind of /** @type {const} */ (['xfce', 'mate', 'openbox', 'other'])) assert.equal(await waitCompositor(lateOwner(2), kind, { stepMs: 1 }), false, kind)
  assert.equal(await waitCompositor(lateOwner(Infinity), 'kde', { timeoutMs: 10, stepMs: 2 }), false)
})

test('atalhos: cada desktop abre as próprias configurações, bloqueia e sai pelo próprio comando, nunca à força', () => {
  const pick = (/** @type {any} */ kind, desktop = '') => {
    const t = launchTable(kind, desktop)
    return [t.settings[0].cmd, t.lock[0].cmd, t.signout[0] ? [t.signout[0].cmd, ...t.signout[0].args].join(' ') : null]
  }
  assert.deepEqual(pick('xfce'), ['xfce4-settings-manager', 'xflock4', 'xfce4-session-logout --logout'])
  assert.deepEqual(pick('mate'), ['mate-control-center', 'mate-screensaver-command', 'mate-session-save --logout'])
  assert.deepEqual(pick('kde'), ['systemsettings', 'loginctl', 'dbus-send --session --type=method_call --dest=org.kde.Shutdown /Shutdown org.kde.Shutdown.logout'])
  assert.deepEqual(pick('gnome'), ['gnome-control-center', 'loginctl', 'gnome-session-quit --logout --no-prompt'])
  assert.deepEqual(pick('cinnamon'), ['cinnamon-settings', 'cinnamon-screensaver-command', 'cinnamon-session-quit --logout --no-prompt'])
  assert.equal(pick('openbox', 'Openbox')[2], 'openbox --exit')
  assert.equal(pick('openbox', 'LXQt')[2], null) // o Openbox é só o WM da sessão do LXQt
  assert.equal(pick('other')[2], null)
  for (const kind of /** @type {const} */ (['i3', 'cinnamon', 'xfce', 'kde', 'gnome', 'mate', 'openbox', 'gala', 'other'])) {
    const t = launchTable(kind, '')
    assert.ok(!JSON.stringify([t.signout, t.lock]).match(/force|kill|terminate/i), kind)
    assert.equal(new Set(t.settings.map((c) => c.cmd)).size, t.settings.length, `${kind}: configurações repetidas`)
  }
  assert.equal(resolveLaunch('signout', launchTable('other', ''), '/usr/bin', () => true), null)
})

test('sair da sessão em WM desconhecido: só uma linha no log, nada é executado', () => {
  /** @type {string[]} */ const lines = []
  const launch = createLauncher({ wm: 'other', log: (m) => lines.push(m), pathVar: '/usr/bin', exists: () => true, spawnImpl: /** @type {any} */ (() => { throw new Error('não devia abrir nada') }) })
  assert.equal(launch('signout'), false)
  assert.deepEqual(lines, ['Abrir signout: nenhum programa da lista no PATH'])
})
