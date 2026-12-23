'use strict'
// Os dois no Linux (dock-window.js, window.js com `existing`, placement, reserva, capacidade, ajustes): tudo com falsos.
// Sem Electron e sem X: a BrowserWindow, o Screen e a conexão X são falsos. O que só dá para ver no i3 de verdade fica na lista do LOG.md.
const test = require('node:test')
const assert = require('node:assert/strict')
const { createDockWindow, isDockRequest, DOCK_WINDOW_NAME, OPEN_WAIT_MS, LOST_RETRY_MAX } = require('../dock-window')
const { createNotchWindow, windowOptions } = require('../window')
const { createPlacement } = require('../placement')
const drag = require('../drag')
const reserve = require('../reserve')
const settings = require('../settings')
const { buildCapabilities } = require('../capabilities')
const { isListed } = require('../windows')

const noLog = () => {}

/** Relógio falso: setTimeout que só dispara quando o teste manda */
function fakeTimers() {
  let id = 0
  const pending = new Map()
  return {
    setTimer: (fn, ms) => { pending.set(++id, { fn, ms }); return id },
    clearTimer: (h) => { pending.delete(h) },
    get count() { return pending.size },
    /** dispara tudo o que está agendado (uma vez) */
    fire() { const list = [...pending.values()]; pending.clear(); for (const t of list) t.fn() },
  }
}

/** BrowserWindow falsa com o que o window.js usa */
class FakeBrowserWindow {
  constructor(options) {
    this.options = options
    this.destroyed = false
    this.calls = []
    this.handlers = {}
    this.shape = null
    this.webContents = {
      handlers: {},
      zoom: 1,
      css: [],
      on: (ev, fn) => { this.webContents.handlers[ev] = fn },
      setZoomFactor: (z) => { this.webContents.zoom = z },
      insertCSS: async (c) => { this.webContents.css.push(c); return `k${this.webContents.css.length}` },
      removeInsertedCSS: async () => {},
      setBackgroundThrottling: () => {},
      focus: () => {},
    }
  }
  removeMenu() {}
  setTitle(t) { this.title = t }
  setBackgroundColor() {}
  getNativeWindowHandle() { const b = Buffer.alloc(4); b.writeUInt32LE(this.options && this.options.xid ? this.options.xid : FakeBrowserWindow.next++, 0); return b }
  setShape(r) { this.shape = r }
  showInactive() { this.calls.push('showInactive') }
  hide() { this.calls.push('hide') }
  setPosition(x, y) { this.calls.push(`pos ${x},${y}`) }
  setSize() {}
  setResizable() {}
  getBounds() { return { x: 0, y: 0, width: 900, height: 420 } }
  isDestroyed() { return this.destroyed }
  destroy() { this.destroyed = true; if (this.handlers.closed) this.handlers.closed() }
  on(ev, fn) { this.handlers[ev] = fn }
  focus() {}
  setVisibleOnAllWorkspaces() {}
}
FakeBrowserWindow.next = 100

const fakeScreen = () => ({
  getPrimaryDisplay: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 }),
  getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1, label: 'Tela' }],
  getCursorScreenPoint: () => ({ x: 960, y: 17 }),
  dipToScreenPoint: (p) => p,
})

/** Conexão X falsa mínima para o show() e a guarda de foco do window.js */
function fakeConn() {
  const root = []
  return {
    root: 1,
    atoms: new Map(),
    active: 0,
    sent: [],
    hints: [],
    async atom(n) { if (!this.atoms.has(n)) this.atoms.set(n, this.atoms.size + 10); return this.atoms.get(n) },
    async getCardinals() { return this.active ? [this.active] : [] },
    watchRoot(fn) { root.push(fn); return () => {} },
    emitActive(id) { this.active = id; const atom = this.atoms.get('_NET_ACTIVE_WINDOW'); for (const fn of root) fn({ atom }) },
    async setInputHint(xid, on) { this.hints.push([xid, on]) },
    async sendToRoot(win, message, data) { this.sent.push({ win, message, data }) },
    async pointer() { return null },
  }
}

// ---------- dock-window.js: o fluxo ----------

function makeManager(over = {}) {
  const timers = fakeTimers()
  const sent = []
  const state = { want: true, ui: true, fs: false, confirmed: 0, fell: [] }
  const wins = []
  const m = createDockWindow({
    available: true,
    wanted: () => state.want,
    uiReady: () => state.ui,
    fullscreen: () => state.fs,
    send: (x) => sent.push(x),
    log: noLog,
    windowOptions: (size, pos) => ({ width: size.width, height: size.height, x: pos.x, y: pos.y, show: false }),
    size: () => ({ width: 900, height: 420 }),
    pos: () => ({ x: 510, y: 660 }),
    wrap: (child) => {
      const w = { destroyed: false, shown: 0, hidden: [], styled: 0, xid: 500 + wins.length, applyPageStyle() { this.styled++ }, async show() { this.shown++ }, async setHidden(h) { this.hidden.push(h) }, destroy() { this.destroyed = true; child.destroy() } }
      wins.push(w)
      return w
    },
    onConfirmed: async () => { state.confirmed++ },
    onFallback: (why) => state.fell.push(why),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    ...over,
  })
  return { m, timers, sent, state, wins }
}
const child = () => { const c = new FakeBrowserWindow({}); return c }

test('dock-window: só o nome notch-dock com endereço vazio passa', () => {
  assert.equal(DOCK_WINDOW_NAME, 'notch-dock')
  assert.equal(isDockRequest('notch-dock', ''), true)
  assert.equal(isDockRequest('notch-dock', 'about:blank'), true)
  assert.equal(isDockRequest('notch-dock', 'https://exemplo.com/'), false)
  assert.equal(isDockRequest('outro', ''), false)
  assert.equal(isDockRequest('', ''), false)
  assert.equal(isDockRequest('Notch-Dock', ''), false)
})

test('dock-window: Os dois ligado manda ready uma vez, o window.open vira janela e dockWindowOpened ok a mostra', async () => {
  const f = makeManager()
  f.m.sync()
  f.m.sync() // repetido não manda de novo
  assert.deepEqual(f.sent, [{ type: 'dockWindow', state: 'ready' }])
  assert.equal(f.timers.count, 1, 'o prazo de 5 s corre')
  const r = f.m.openHandler({ frameName: 'notch-dock', url: '' })
  assert.equal(r.action, 'allow')
  assert.deepEqual(r.overrideBrowserWindowOptions, { width: 900, height: 420, x: 510, y: 660, show: false })
  assert.equal(f.m.window, null, 'antes da confirmação não conta como janela na tela')
  const c = child()
  f.m.adopt(c)
  assert.equal(f.wins.length, 1)
  assert.equal(f.m.any, f.wins[0])
  assert.equal(f.m.window, null)
  await f.m.opened(true)
  assert.equal(f.m.window, f.wins[0])
  assert.equal(f.wins[0].shown, 1)
  assert.equal(f.wins[0].styled, 1, 'a página reescreveu o documento: zoom e CSS de novo')
  assert.equal(f.state.confirmed, 1)
  assert.equal(f.timers.count, 0, 'prazo cancelado')
  assert.deepEqual(f.wins[0].hidden, [])
})

test('dock-window: window.open de outro nome, com endereço ou fora do modo é negado', () => {
  const f = makeManager()
  assert.equal(f.m.openHandler({ frameName: 'notch-dock', url: '' }).action, 'deny', 'antes do ready')
  f.m.sync()
  assert.equal(f.m.openHandler({ frameName: '', url: 'https://x.com/' }).action, 'deny')
  assert.equal(f.m.openHandler({ frameName: 'notch-dock', url: 'file:///etc/passwd' }).action, 'deny')
  assert.equal(f.m.openHandler({ frameName: 'x', url: '' }).action, 'deny')
  f.state.want = false
  assert.equal(f.m.openHandler({ frameName: 'notch-dock', url: '' }).action, 'deny', 'fora de Os dois')
})

test('dock-window: sem a capacidade (available false) nada acontece', () => {
  const f = makeManager({ available: false })
  f.m.sync()
  f.m.sync({ resend: true })
  assert.deepEqual(f.sent, [])
  assert.equal(f.timers.count, 0)
  assert.equal(f.m.openHandler({ frameName: 'notch-dock', url: '' }).action, 'deny')
})

test('dock-window: página ainda não carregada não anuncia nem corre o prazo; o ready dela anuncia', () => {
  const f = makeManager()
  f.state.ui = false
  f.m.sync()
  assert.deepEqual(f.sent, [])
  assert.equal(f.timers.count, 0)
  f.state.ui = true
  f.m.sync({ resend: true })
  assert.deepEqual(f.sent, [{ type: 'dockWindow', state: 'ready' }])
  assert.equal(f.timers.count, 1)
})

test('dock-window: sem resposta em 5 s, ou ok false, volta para Notch só na memória e a janela some', async () => {
  const a = makeManager()
  a.m.sync()
  a.m.openHandler({ frameName: 'notch-dock', url: '' })
  a.m.adopt(child())
  a.timers.fire()
  assert.equal(a.state.fell.length, 1)
  assert.equal(a.wins[0].destroyed, true)
  assert.equal(a.m.any, null)
  assert.equal(a.sent.at(-1).state, 'off')
  assert.equal(OPEN_WAIT_MS, 5000)

  const b = makeManager()
  b.m.sync()
  b.m.openHandler({ frameName: 'notch-dock', url: '' })
  b.m.adopt(child())
  await b.m.opened(false)
  assert.equal(b.state.fell.length, 1)
  assert.equal(b.wins[0].destroyed, true)
  assert.equal(b.state.confirmed, 0)

  // ok mas sem janela nenhuma (a página mentiu)
  const c = makeManager()
  c.m.sync()
  await c.m.opened(true)
  assert.equal(c.state.fell.length, 1)
})

test('dock-window: página recarregada reanuncia; a janela confirmada continua e o prazo não corre de novo', async () => {
  const f = makeManager()
  f.m.sync()
  f.m.openHandler({ frameName: 'notch-dock', url: '' })
  f.m.adopt(child())
  await f.m.opened(true)
  f.sent.length = 0
  f.m.sync({ resend: true })
  assert.deepEqual(f.sent, [{ type: 'dockWindow', state: 'ready' }])
  assert.equal(f.timers.count, 0, 'já estava confirmada')
  assert.equal(f.m.window, f.wins[0])
  await f.m.opened(true) // a página abriu de novo: zoom e CSS de novo, sem mostrar duas vezes
  assert.equal(f.wins[0].shown, 1)
  assert.equal(f.wins[0].styled, 2)
})

test('dock-window: sair de Os dois destrói a janela e avisa off; voltar anuncia de novo', async () => {
  const f = makeManager()
  f.m.sync()
  f.m.openHandler({ frameName: 'notch-dock', url: '' })
  f.m.adopt(child())
  await f.m.opened(true)
  f.state.want = false
  f.sent.length = 0
  f.m.sync()
  assert.deepEqual(f.sent, [{ type: 'dockWindow', state: 'off' }])
  assert.equal(f.wins[0].destroyed, true)
  assert.equal(f.m.window, null)
  assert.equal(f.state.fell.length, 0, 'não é queda')
  f.state.want = true
  f.sent.length = 0
  f.m.sync()
  assert.deepEqual(f.sent, [{ type: 'dockWindow', state: 'ready' }])
})

test('dock-window: tela cheia na hora de mostrar esconde a janela depois de mostrar', async () => {
  const f = makeManager()
  f.state.fs = true
  f.m.sync()
  f.m.openHandler({ frameName: 'notch-dock', url: '' })
  f.m.adopt(child())
  await f.m.opened(true)
  assert.deepEqual(f.wins[0].hidden, [true])
})

test('dock-window: janela fechada de fora é pedida de novo até o limite, depois volta para Notch', async () => {
  const f = makeManager()
  f.m.sync()
  for (let i = 0; i < LOST_RETRY_MAX; i++) {
    f.m.openHandler({ frameName: 'notch-dock', url: '' })
    const c = child()
    f.m.adopt(c)
    f.sent.length = 0
    c.destroy() // fechou sozinha antes de a página confirmar (confirmar zera a conta)
    assert.equal(f.sent[0].state, 'off', `queda ${i + 1}: avisa a página`)
    f.timers.fire() // o prazo curto de pedir de novo
    assert.equal(f.sent.at(-1).state, 'ready', `queda ${i + 1}: pede de novo`)
    assert.equal(f.state.fell.length, 0)
  }
  f.m.openHandler({ frameName: 'notch-dock', url: '' })
  const c = child()
  f.m.adopt(c)
  c.destroy()
  assert.equal(f.state.fell.length, 1, 'quarta queda: desiste')
})

test('dock-window: um segundo window.open com a janela viva fica só com a nova', () => {
  const f = makeManager()
  f.m.sync()
  f.m.openHandler({ frameName: 'notch-dock', url: '' })
  f.m.adopt(child())
  const first = f.wins[0]
  assert.equal(f.m.openHandler({ frameName: 'notch-dock', url: '' }).action, 'allow')
  assert.equal(first.destroyed, true)
  f.m.adopt(child())
  assert.equal(f.m.any, f.wins[1])
})

test('dock-window: stop (fechar o notch) destrói a janela', async () => {
  const f = makeManager()
  f.m.sync()
  f.m.openHandler({ frameName: 'notch-dock', url: '' })
  f.m.adopt(child())
  await f.m.opened(true)
  f.m.stop()
  assert.equal(f.wins[0].destroyed, true)
  assert.equal(f.m.any, null)
})

// ---------- window.js: as duas janelas pela mesma função ----------

function makeWindowPair({ compositor = true } = {}) {
  const conn = fakeConn()
  const base = { BrowserWindow: FakeBrowserWindow, screen: fakeScreen(), conn, wm: { kind: 'other', name: 'x' }, compositor, url: 'u', preload: 'p', opaqueCss: 'body{}', log: noLog, zoom: 1, offsetY: 0, i3Socket: null }
  const ids = []
  const isOurs = (id) => ids.includes(id)
  const notch = createNotchWindow({ ...base, isOurs })
  ids.push(notch.xid)
  const nativeDock = new FakeBrowserWindow({ xid: 777 })
  const dock = createNotchWindow({ ...base, name: 'dock', existing: nativeDock, isOurs })
  ids.push(dock.xid)
  return { conn, notch, dock, nativeDock }
}

test('window: a segunda janela usa a mesma função, com nome, título e estado próprios', async () => {
  const { notch, dock, nativeDock } = makeWindowPair({ compositor: false })
  assert.equal(notch.name, 'notch')
  assert.equal(dock.name, 'dock')
  assert.equal(nativeDock.title, 'Notch 2.0 Dock')
  assert.notEqual(notch.xid, dock.xid)
  assert.equal(dock.win, nativeDock)
  // recorte, escondido e teclado por janela
  notch.setBounds({ x: 100, y: 0, w: 400, h: 60 })
  dock.setBounds({ x: 200, y: 300, w: 300, h: 60 })
  assert.notEqual(JSON.stringify(notch.rects), JSON.stringify(dock.rects))
  assert.equal(dock.rects.length, 1, 'o dock nunca usa o recorte em degraus do notch colado no topo')
  assert.ok(notch.rects.length > 1, 'o notch sem compositor no topo recorta em degraus')
  await dock.show()
  await dock.setHidden(true)
  assert.equal(dock.hidden, true)
  assert.equal(notch.hidden, false)
  await dock.setKeyboard(true)
  assert.equal(dock.keyboardOn, true)
  assert.equal(notch.keyboardOn, false)
  // a página reescreveu a janela do dock: o CSS opaco entra de novo
  nativeDock.webContents.css.length = 0
  dock.applyPageStyle()
  assert.equal(nativeDock.webContents.css.length, 1)
  assert.equal(nativeDock.webContents.zoom, 1)
})

test('window: com compositor não insere o CSS opaco; o zoom vale nas duas', async () => {
  const { dock, nativeDock } = makeWindowPair({ compositor: true })
  assert.equal(nativeDock.webContents.css.length, 0)
  await dock.setZoom(1.15)
  assert.equal(nativeDock.webContents.zoom, 1.15)
})

test('window: a guarda de foco não devolve o foco para a outra janela nossa', async () => {
  const { conn, notch, dock } = makeWindowPair()
  await notch.show()
  await dock.show()
  conn.emitActive(4242) // um app de fora fica ativo: vira o "foco de verdade"
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(notch.lastActive, 4242)
  assert.equal(dock.lastActive, 4242)
  conn.emitActive(dock.xid) // o i3 ativa o dock: o notch NÃO guarda o dock como app de fora
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(notch.lastActive, 4242)
  // e o dock devolve o foco ao app de fora, não à janela do notch
  assert.ok(conn.sent.some((s) => s.message === '_NET_ACTIVE_WINDOW' && s.data[2] === dock.xid && s.win === 4242))
})

test('window: windowOptions é a mesma para as duas janelas (transparência, tipo e título)', () => {
  const i3 = windowOptions({ wm: { kind: 'i3' }, compositor: true, preload: 'p' }, { width: 900, height: 420 }, { x: 1, y: 2 }, 'Notch 2.0 Dock')
  assert.equal(i3.type, 'notification')
  assert.equal(i3.title, 'Notch 2.0 Dock')
  assert.equal(i3.transparent, true)
  assert.equal(i3.show, false)
  assert.equal(i3.focusable, true)
  assert.equal(windowOptions({ wm: { kind: 'other' }, compositor: false, preload: 'p' }, { width: 1, height: 1 }, { x: 0, y: 0 }).backgroundColor, '#000000')
})

test('windows: a janela do dock (e a do notch) não entram na lista de apps', () => {
  const w = { id: 20, types: ['NORMAL'], states: [], transientFor: 0 }
  assert.equal(isListed(w, 20), false)
  assert.equal(isListed(w, [10, 20]), false)
  assert.equal(isListed(w, [10, 30]), true)
})

// ---------- placement.js, drag.js, reserve.js ----------

test('drag: Os dois — o notch fica acima da faixa do dock; sem o dock a área é a de sempre', () => {
  const s = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 } }
  assert.equal(drag.dockStripDip(1), 50)
  assert.equal(drag.dockStripDip(1.15), 58)
  assert.equal(drag.areaAboveDock(s, 1).bottom, 1030)
  // com a reserva já aplicada (a área útil perdeu a faixa) não tira duas vezes
  const reserved = { ...s, workArea: { x: 0, y: 0, width: 1920, height: 1030 } }
  assert.equal(drag.areaAboveDock(reserved, 1).bottom, 1030)
  assert.equal(drag.screenArea(s, 0).bottom, 1080)
})

function fakePlacementBoth({ both = true } = {}) {
  const moves = { notch: [], dock: [] }
  const sent = []
  const state = { both }
  const notchApi = { moveTo: async (x, y) => { moves.notch.push([x, y]) }, setStepped: () => {}, size: { width: 900, height: 420 }, zoom: 1 }
  const dockApi = { moveTo: async (x, y) => { moves.dock.push([x, y]) }, size: { width: 900, height: 420 }, zoom: 1 }
  const p = createPlacement({
    screen: fakeScreen(), log: noLog, send: (m) => sent.push(m), window: () => notchApi, layout: () => 'notch',
    dockWindow: () => (state.both ? dockApi : null), offsetY: 0, reservedDip: () => 0,
    load: () => ({ screen: null, places: {} }), save: () => {}, button: async () => false,
  })
  return { p, moves, sent, state }
}

test('placement: Os dois — o dock fica no centro da base, o notch no topo, e o placement continua o do notch', async () => {
  const f = fakePlacementBoth()
  await f.p.restore()
  assert.deepEqual(f.moves.notch.at(-1), [510, 0])
  assert.deepEqual(f.moves.dock.at(-1), [510, 1080 - 420])
  assert.deepEqual(f.sent.filter((m) => m.type === 'placement').at(-1), { type: 'placement', dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 })
  // o notch arrasta; o dock não se mexe
  f.p.startDrag()
  assert.equal(f.p.dragging, true)
  f.p.endDrag()
})

test('placement: sem a janela do dock nada se move para a base', async () => {
  const f = fakePlacementBoth({ both: false })
  await f.p.restore()
  assert.equal(f.moves.dock.length, 0)
})

test('reserva: Os dois reserva a faixa pelo "Reservar espaço", sem olhar a variante; esconder sozinho zera', () => {
  assert.equal(reserve.reserveDip({ layout: 'both' }, 1), 50)
  assert.equal(reserve.reserveDip({ layout: 'both', variant: { dock: 'neko' } }, 1), 50, 'a variante não conta')
  assert.equal(reserve.reserveDip({ layout: 'both', dock: { reserve: false } }, 1), 0)
  assert.equal(reserve.reserveDip({ layout: 'both', dock: { autoHide: true } }, 1), 0)
  assert.equal(reserve.reserveDip({ layout: 'both' }, 1.15), 58)
  assert.equal(reserve.reserveDip({ layout: 'notch' }, 1), 0)
})

// ---------- settings.js e capabilities.js ----------

test('settings: Os dois conta como notch na janela principal e linux.dockWindow desliga a opção', () => {
  assert.equal(settings.layoutOf({ layout: 'both' }), 'notch')
  assert.equal(settings.bothOf({ layout: 'both' }), true)
  assert.equal(settings.bothOf({ layout: 'dock' }), false)
  assert.equal(settings.bothOf({}), false)
  assert.equal(settings.dockWindowEnabled({}), true)
  assert.equal(settings.dockWindowEnabled({ linux: { dockWindow: false } }), false)
  assert.equal(settings.dockWindowEnabled({ linux: { dockWindow: 'não' } }), true, 'só false desliga')
  assert.deepEqual(settings.linuxSettings({ linux: { dockWindow: false } }), { gpu: 'auto', offsetY: 0 }, 'a chave de emergência não entra em linuxSettings')
})

test('capacidades: dockWindow só quando o main.js diz que dá', () => {
  assert.equal(buildCapabilities({ version: 'x', hasNvidiaSmi: false }).caps.dockWindow, false)
  assert.equal(buildCapabilities({ version: 'x', hasNvidiaSmi: false, dockWindow: true }).caps.dockWindow, true)
})
