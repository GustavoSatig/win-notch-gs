'use strict'
// Falsos que gravam TUDO na mesma lista, na ordem em que acontece: a BrowserWindow, a conexão X e o i3 (num socket de verdade).
// Servem para comparar chamada a chamada o que o host pede em cada desktop. Quem usa: desktops-regras.test.js.
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')
const i3 = require('../../wm/i3-ipc')

const ROOT = 1
const OWN = 100

/** BrowserWindow falsa: grava o que muda a janela no sistema @param {string[]} calls */
function recordedWindow(calls) {
  const record = (/** @type {string} */ name) => (/** @type {any[]} */ ...args) => { calls.push(`win.${name}(${args.map((a) => JSON.stringify(a)).join(', ')})`) }
  return class {
    constructor(/** @type {any} */ options) {
      calls.push(`new BrowserWindow type=${options.type} x=${options.x} y=${options.y}`)
      this.webContents = { on() {}, setZoomFactor() {}, insertCSS: async () => 'k', removeInsertedCSS: async () => {}, setBackgroundThrottling: record('setBackgroundThrottling'), focus() {} }
      for (const name of ['setShape', 'showInactive', 'hide', 'setPosition', 'setVisibleOnAllWorkspaces', 'setSize', 'focus']) /** @type {any} */ (this)[name] = record(name)
    }
    removeMenu() {}
    setTitle() {}
    setBackgroundColor() {}
    setResizable() {}
    getNativeWindowHandle() { const b = Buffer.alloc(4); b.writeUInt32LE(OWN, 0); return b }
    getBounds() { return { x: 0, y: 0, width: 900, height: 420 } }
    isDestroyed() { return false }
    destroy() {}
  }
}

/** Conexão X falsa: propriedades em memória, eventos disparados à mão; grava só o que MUDA algo no servidor */
class RecordedX {
  constructor(/** @type {string[]} */ calls) {
    this.calls = calls
    this.root = ROOT
    this.props = new Map()
    this.geo = new Map([[ROOT, { x: 0, y: 0, width: 1920, height: 1080 }]])
    this.hidden = new Set()
    this.atoms = new Map()
    this.rootL = []
    this.winL = new Map()
    this.owner = 0
    this.lastId = 700
  }
  a(name) { if (!this.atoms.has(name)) this.atoms.set(name, 100 + this.atoms.size); return this.atoms.get(name) }
  put(win, name, value) { this.props.set(`${win}:${name}`, value) }
  async atom(name) { return this.a(name) }
  async getCardinals(win, name) { const v = this.props.get(`${win}:${name}`); return Array.isArray(v) ? v : [] }
  async getProperty(win, name) { const v = this.props.get(`${win}:${name}`); return Buffer.isBuffer(v) ? { type: 31, format: 8, data: v } : null }
  async getText(win, name) { const v = this.props.get(`${win}:${name}`); return typeof v === 'string' ? v : null }
  async geometry(win) { return this.geo.get(win) || null }
  async children() { return [] }
  async isViewable(win) { return !this.hidden.has(win) }
  async selectionOwner() { return this.owner }
  async pointer() { return null }
  watchRoot(l) { this.rootL.push(l); return () => { this.rootL = this.rootL.filter((x) => x !== l) } }
  watchWindow(win, l) { this.winL.set(win, [...(this.winL.get(win) || []), l]); return () => { this.winL.set(win, (this.winL.get(win) || []).filter((x) => x !== l)) } }
  async setInputHint(win, on) { this.calls.push(`x.setInputHint(${win}, ${on})`) }
  async setProperty32(win, name, _type, values) { this.calls.push(`x.setProperty32(${win}, ${name}, ${JSON.stringify(values)})`) }
  async sendToRoot(win, message, data) { this.calls.push(`x.sendToRoot(${win}, ${message}, ${JSON.stringify(data)})`) }
  createInputOnly(r) { this.calls.push(`x.createInputOnly(${r.x},${r.y} ${r.width}x${r.height})`); return ++this.lastId }
  map(win) { this.calls.push(`x.map(${win})`) }
  destroy(win) { this.calls.push(`x.destroy(${win})`) }
  emitRoot(name) { const atom = this.a(name); for (const l of this.rootL) l({ wid: ROOT, atom }) }
  emitWin(win, name) { const atom = this.a(name); for (const l of this.winL.get(win) || []) l({ wid: win, atom }) }
  /** Janela alheia do tipo dock (painel, Plank), já na lista do WM @param {number} id @param {{ cls?: string, strut?: number[], legacy?: boolean, rect: object }} o */
  addDock(id, { cls = 'painel', strut, legacy = false, rect }) {
    this.put(id, 'WM_CLASS', Buffer.from(`${cls}\0${cls}\0`))
    this.put(id, '_NET_WM_WINDOW_TYPE', [this.a('_NET_WM_WINDOW_TYPE_DOCK')])
    if (strut) this.put(id, legacy ? '_NET_WM_STRUT' : '_NET_WM_STRUT_PARTIAL', strut)
    this.geo.set(id, rect)
    this.put(ROOT, '_NET_CLIENT_LIST', [...(this.props.get(`${ROOT}:_NET_CLIENT_LIST`) || []), id])
  }
}

/** i3 falso: responde versão, árvore e comandos, e grava cada comando na mesma lista @param {string[]} calls @param {{ minor?: number, tree?: object }} [o] */
async function recordedI3(calls, { minor = 23, tree = { type: 'root', nodes: [{ type: 'workspace', name: '1', gaps: { bottom: 8 } }] } } = {}) {
  const id = `${process.pid}-${Math.random().toString(16).slice(2)}`
  const sock = process.platform === 'win32' ? `\\\\.\\pipe\\i3-gravado-${id}` : path.join(os.tmpdir(), `i3-gravado-${id}.sock`)
  const clients = new Set()
  const server = net.createServer((c) => {
    clients.add(c)
    c.on('close', () => clients.delete(c))
    c.on('error', () => {})
    const parser = new i3.FrameParser()
    c.on('data', (d) => {
      for (const f of parser.push(d)) {
        if (f.type === i3.RUN_COMMAND) { calls.push(`i3: ${f.payload}`); c.write(i3.encode(0, '[{"success":true}]')) }
        else if (f.type === i3.GET_VERSION) c.write(i3.encode(7, JSON.stringify({ major: 4, minor, patch: 0 })))
        else if (f.type === i3.GET_TREE) c.write(i3.encode(4, JSON.stringify(tree)))
        else if (f.type === i3.SUBSCRIBE) c.write(i3.encode(2, '{"success":true}'))
      }
    })
  })
  await new Promise((r) => server.listen(sock, () => r(undefined)))
  return { sock, close: () => { for (const c of clients) c.destroy(); server.close() } }
}

/** Tela única do Electron, em DIPs @param {{ x: number, y: number, width: number, height: number }} [workArea] */
function fakeScreen(workArea) {
  const bounds = { x: 0, y: 0, width: 1920, height: 1080 }
  const display = { id: 1, label: 'Tela', bounds, workArea: workArea || { ...bounds }, scaleFactor: 1 }
  return { display, getPrimaryDisplay: () => display, getAllDisplays: () => [display], getCursorScreenPoint: () => ({ x: 960, y: 17 }), dipToScreenPoint: (/** @type {any} */ p) => p }
}

module.exports = { recordedWindow, RecordedX, recordedI3, fakeScreen, ROOT, OWN }
