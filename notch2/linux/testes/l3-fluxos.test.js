'use strict'
// L3: fluxos com falsos (conexão X falsa, i3 falso num socket, pasta de dados temporária). Nada toca no X nem no i3 de verdade.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const net = require('node:net')
const i3 = require('../wm/i3-ipc')
const { createFullscreenWatch } = require('../fullscreen')
const { createWindows } = require('../windows')
const { createApps } = require('../apps')
const { createDock } = require('../dock')
const { createReserve } = require('../reserve')
const { createGame } = require('../game')
const { createPlacement } = require('../placement')
const { createDrag } = require('../drag')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const noLog = () => {}
const tmp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix))

/** Conexão X falsa: propriedades em memória, eventos disparados à mão, tudo o que se pede ao WM fica gravado */
class FakeConn {
  constructor() {
    this.root = 1
    /** @type {Map<string, any>} */ this.props = new Map()
    /** @type {Map<number, any>} */ this.geo = new Map()
    this.atoms = new Map()
    this.nextAtom = 100
    this.rootL = []
    /** @type {Map<number, Function[]>} */ this.winL = new Map()
    this.sent = []
    this.set = []
    this.created = []
    this.mapped = []
    this.destroyed = []
  }
  async atom(name) { if (!this.atoms.has(name)) this.atoms.set(name, this.nextAtom++); return this.atoms.get(name) }
  a(name) { if (!this.atoms.has(name)) this.atoms.set(name, this.nextAtom++); return this.atoms.get(name) }
  put(win, name, value) { this.props.set(`${win}:${name}`, value) }
  async getCardinals(win, name) { const v = this.props.get(`${win}:${name}`); return Array.isArray(v) ? v : [] }
  async getProperty(win, name) { const v = this.props.get(`${win}:${name}`); return Buffer.isBuffer(v) ? { type: 31, format: 8, data: v } : null }
  async getText(win, name) { const v = this.props.get(`${win}:${name}`); return typeof v === 'string' ? v : null }
  async geometry(win) { return this.geo.get(win) || null }
  watchRoot(l) { this.rootL.push(l); return () => { this.rootL = this.rootL.filter((x) => x !== l) } }
  watchWindow(win, l) { const list = this.winL.get(win) || []; list.push(l); this.winL.set(win, list); return () => this.winL.set(win, (this.winL.get(win) || []).filter((x) => x !== l)) }
  async setProperty32(win, name, type, values) { this.set.push({ win, name, type, values }) }
  async sendToRoot(win, message, data) { this.sent.push({ win, message, data }) }
  createInputOnly(r) { this.created.push(r); return 777 }
  map(w) { this.mapped.push(w) }
  destroy(w) { this.destroyed.push(w) }
  emitRoot(name) { const atom = this.a(name); for (const l of this.rootL) l({ wid: this.root, atom }) }
  emitWin(win, name) { const atom = this.a(name); for (const l of this.winL.get(win) || []) l({ wid: win, atom }) }
}

/** i3 falso num socket (pipe nomeado no Windows): responde versão, árvore e comandos; guarda os comandos; manda eventos aos inscritos */
async function fakeI3({ version = { major: 4, minor: 23, patch: 0 }, tree = { type: 'root', nodes: [] } } = {}) {
  const sock = process.platform === 'win32' ? `\\\\.\\pipe\\i3-l3-${process.pid}-${Math.random().toString(16).slice(2)}` : path.join(os.tmpdir(), `i3-l3-${process.pid}-${Math.random().toString(16).slice(2)}.sock`)
  const commands = []
  const subscribers = []
  const clients = new Set()
  const server = net.createServer((c) => {
    clients.add(c)
    c.on('close', () => clients.delete(c))
    const p = new i3.FrameParser()
    c.on('error', () => {})
    c.on('data', (d) => {
      for (const f of p.push(d)) {
        if (f.type === i3.RUN_COMMAND) { commands.push(f.payload); c.write(i3.encode(0, '[{"success":true}]')) }
        else if (f.type === i3.GET_VERSION) c.write(i3.encode(7, JSON.stringify(version)))
        else if (f.type === i3.GET_TREE) { c.write(i3.encode((i3.EVENT_BIT | 0) >>> 0, '{"change":"focus"}')); c.write(i3.encode(4, JSON.stringify(tree))) } // evento no meio não atrapalha
        else if (f.type === i3.SUBSCRIBE) { subscribers.push(c); c.write(i3.encode(2, '{"success":true}')) }
      }
    })
  })
  await new Promise((r) => server.listen(sock, r))
  return {
    sock, commands,
    event: (body) => { for (const c of subscribers) c.write(i3.encode((i3.EVENT_BIT | i3.EVENT_WORKSPACE) >>> 0, JSON.stringify(body))) },
    close: () => { for (const c of clients) c.destroy(); server.close() },
  }
}

// ---------- i3 ipc ----------

test('i3 ipc: versão, gaps a partir da 4.22, árvore com evento no meio e inscrição em eventos', async () => {
  const srv = await fakeI3({ tree: { type: 'root', name: 'raiz' } })
  try {
    assert.deepEqual(await i3.version(srv.sock), { major: 4, minor: 23, patch: 0 })
    assert.equal(i3.supportsGaps({ major: 4, minor: 22 }), true)
    assert.equal(i3.supportsGaps({ major: 4, minor: 21 }), false)
    assert.equal(i3.supportsGaps({ major: 5, minor: 0 }), true)
    assert.equal(i3.supportsGaps(null), false)
    assert.deepEqual(await i3.request(srv.sock, i3.GET_TREE), { type: 'root', name: 'raiz' })
    const got = []
    const stop = i3.subscribe(srv.sock, ['workspace'], (type, body) => got.push([type, body.change]))
    await sleep(80)
    srv.event({ change: 'init' })
    await sleep(80)
    stop()
    assert.deepEqual(got, [[i3.EVENT_WORKSPACE, 'init']])
    assert.equal(await i3.version(process.platform === 'win32' ? '\\\\.\\pipe\\nao-existe-i3' : '/nao/existe.sock'), null)
  } finally { srv.close() }
})

// ---------- tela cheia ----------

test('tela cheia: some com F11 na janela ativa da tela do notch, volta ao sair; maximizada e outra tela não', async () => {
  const x = new FakeConn()
  const FS = x.a('_NET_WM_STATE_FULLSCREEN')
  const MAX = x.a('_NET_WM_STATE_MAXIMIZED_VERT')
  const changes = []
  const w = createFullscreenWatch({ conn: x, ownId: () => 9, display: () => ({ x: 0, y: 0, width: 1920, height: 1200 }), onChange: (h) => changes.push(h), log: noLog })
  x.put(1, '_NET_ACTIVE_WINDOW', [5])
  x.put(5, '_NET_WM_STATE', [MAX])
  x.geo.set(5, { x: 0, y: 0, width: 1920, height: 1200 })
  await w.start()
  assert.deepEqual(changes, []) // maximizada não é tela cheia
  x.put(5, '_NET_WM_STATE', [FS]); x.emitWin(5, '_NET_WM_STATE'); await sleep(10)
  assert.deepEqual(changes, [true])
  // o notch ficou ativo (modo teclado): nada muda
  x.put(1, '_NET_ACTIVE_WINDOW', [9]); x.emitRoot('_NET_ACTIVE_WINDOW'); await sleep(10)
  assert.deepEqual(changes, [true])
  // outra janela em tela cheia, mas no HDMI à direita: o notch volta
  x.put(1, '_NET_ACTIVE_WINDOW', [6]); x.put(6, '_NET_WM_STATE', [FS]); x.geo.set(6, { x: 1920, y: 0, width: 1920, height: 1080 })
  x.emitRoot('_NET_ACTIVE_WINDOW'); await sleep(10)
  assert.deepEqual(changes, [true, false])
  // a 5 deixou de ser observada (a ativa agora é a 6)
  assert.equal((x.winL.get(5) || []).length, 0)
  x.put(1, '_NET_ACTIVE_WINDOW', [5]); x.emitRoot('_NET_ACTIVE_WINDOW'); await sleep(10)
  assert.deepEqual(changes, [true, false, true])
  x.put(5, '_NET_WM_STATE', []); x.emitWin(5, '_NET_WM_STATE'); await sleep(10)
  assert.deepEqual(changes, [true, false, true, false])
  x.put(5, '_NET_WM_STATE', [FS]); x.emitWin(5, '_NET_WM_STATE'); await sleep(10)
  w.stop() // fechar com o notch escondido o devolve
  assert.deepEqual(changes, [true, false, true, false, true, false])
  assert.equal(x.rootL.length, 0)
})

// ---------- janelas + apps + dock ----------

function desktopTree() {
  const root = tmp('notch-dock-')
  const share = path.join(root, 'share')
  const put = (rel, text) => { const f = path.join(share, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
  put('applications/firefox.desktop', '[Desktop Entry]\nName=Firefox\nExec=firefox %u\nIcon=firefox\nStartupWMClass=firefox')
  put('applications/code.desktop', '[Desktop Entry]\nName=Visual Studio Code\nExec=/usr/share/code/code %F\nIcon=vscode\nStartupWMClass=Code')
  put('icons/hicolor/64x64/apps/firefox.png', '\x89PNG falso')
  return { root, share, data: path.join(root, 'dados') }
}

function fakeDesktop(x) {
  // janelas: 5 Firefox, 6 VS Code, 7 xterm (sem .desktop), 8 painel (DOCK), 9 o notch, 10 diálogo filho
  const NORMAL = x.a('_NET_WM_WINDOW_TYPE_NORMAL')
  x.put(1, '_NET_CLIENT_LIST_STACKING', [6, 7, 8, 9, 10, 5]) // de baixo para cima: o Firefox está na frente
  const wmClass = (i, c) => Buffer.from(`${i}\0${c}\0`)
  const add = (id, title, inst, cls, type = NORMAL) => { x.put(id, '_NET_WM_NAME', title); x.put(id, 'WM_CLASS', wmClass(inst, cls)); x.put(id, '_NET_WM_WINDOW_TYPE', [type]) }
  add(5, 'Notícias - Firefox', 'Navigator', 'firefox')
  add(6, 'main.js - note-setup - Visual Studio Code', 'code', 'Code')
  add(7, 'xterm', 'xterm', 'XTerm')
  add(8, 'polybar', 'polybar', 'Polybar', x.a('_NET_WM_WINDOW_TYPE_DOCK'))
  add(9, 'Notch 2.0', 'notch-linux', 'notch-linux', x.a('_NET_WM_WINDOW_TYPE_NOTIFICATION'))
  add(10, 'Salvar', 'code', 'Code', x.a('_NET_WM_WINDOW_TYPE_DIALOG')); x.put(10, 'WM_TRANSIENT_FOR', [6])
  x.put(7, 'WM_HINTS', [256]) // urgência
  x.put(6, '_NET_WM_STATE', [x.a('_NET_WM_STATE_HIDDEN')])
  x.put(7, '_NET_WM_ICON', [1, 1, 0xff0000ff])
  x.put(1, '_NET_ACTIVE_WINDOW', [5])
}

test('janelas: ordem (a da frente primeiro), filtros, minimizada, atenção; ações viram mensagens ao WM', async () => {
  const x = new FakeConn(); fakeDesktop(x)
  const w = createWindows({ conn: x, ownId: () => 9, wm: 'cinnamon', log: noLog })
  const list = await w.list()
  assert.deepEqual(list.map((r) => [r.id, r.cls, r.minimized, r.attention]), [[5, 'firefox', false, false], [7, 'XTerm', false, true], [6, 'Code', true, false]])
  assert.equal(await w.active(), 5)
  const icon = await w.icon(7)
  assert.deepEqual([icon.width, icon.height, [...icon.bgra]], [1, 1, [255, 0, 0, 255]])
  assert.equal(await w.icon(5), null)
  await w.focus(6); await w.minimize(6); await w.close(6)
  assert.deepEqual(x.sent, [{ win: 6, message: '_NET_ACTIVE_WINDOW', data: [2, 0, 0] }, { win: 6, message: 'WM_CHANGE_STATE', data: [3] }, { win: 6, message: '_NET_CLOSE_WINDOW', data: [0, 2] }])
  // i3: não minimiza e HIDDEN não conta como minimizada
  const wi3 = createWindows({ conn: x, ownId: () => 9, wm: 'i3', log: noLog })
  assert.equal((await wi3.list()).find((r) => r.id === 6).minimized, false)
  assert.equal(await wi3.minimize(6), false)
})

test('janelas: observa só com alguém olhando e junta rajadas de eventos', async () => {
  const x = new FakeConn(); fakeDesktop(x)
  let calls = 0
  const w = createWindows({ conn: x, ownId: () => 9, wm: 'cinnamon', log: noLog, onChange: () => calls++, debounceMs: 20 })
  await w.start()
  await w.list()
  assert.ok((x.winL.get(5) || []).length === 1, 'observa as janelas listadas')
  x.emitWin(5, '_NET_WM_NAME'); x.emitWin(5, '_NET_WM_STATE'); x.emitRoot('_NET_CLIENT_LIST')
  x.emitWin(5, 'OUTRA_PROPRIEDADE')
  await sleep(60)
  assert.equal(calls, 1)
  w.stop()
  assert.equal((x.winL.get(5) || []).length, 0)
  assert.equal(x.rootL.length, 0)
})

function makeDock(x, t, { canMinimize = true, sent = [], settings = { layout: 'dock' } } = {}) {
  const apps = createApps({ log: noLog, env: { XDG_DATA_HOME: t.share, XDG_DATA_DIRS: path.join(t.root, 'vazio'), LANG: 'C' }, home: t.root, pathVar: '', spawnImpl: () => ({ on() {}, unref() {} }) })
  const windows = createWindows({ conn: x, ownId: () => 9, wm: 'cinnamon', log: noLog })
  const launched = []
  const origLaunch = apps.launch
  apps.launch = (id) => { launched.push(id); return origLaunch(id) }
  const d = createDock({
    apps, windows, pinsFile: path.join(t.data, 'apps.json'), send: (m) => sent.push(m), log: noLog,
    toPng: (bgra, w, h) => Buffer.from(`png${w}x${h}:${[...bgra].join(',')}`),
    settings: () => settings, foreground: () => windows.active(), keyboardOff: async () => {},
    status: async () => ({ type: 'dockStatus', net: 'wifi', volume: 50, muted: false, battery: null, charging: false }), canMinimize,
  })
  return { d, sent, launched, windows }
}

test('dock: lista, clique (minimiza a da frente, foca a outra, abre o fechado), fixar e ícones', async () => {
  const t = desktopTree()
  try {
    const x = new FakeConn(); fakeDesktop(x)
    const { d, sent, launched } = makeDock(x, t)
    await d.handle({ type: 'dockWatch', on: true })
    const dockMsg = sent.find((m) => m.type === 'dock')
    assert.deepEqual(dockMsg.apps.map((a) => [a.key, a.windows.map((w) => w.id)]), [['desktop:firefox.desktop', ['5']], ['class:xterm', ['7']], ['desktop:code.desktop', ['6']]])
    assert.equal(dockMsg.foreground, 'desktop:firefox.desktop')
    assert.ok(sent.some((m) => m.type === 'dockStatus'))
    // Firefox na frente com 1 janela: minimiza
    await d.handle({ type: 'dockClick', key: 'desktop:firefox.desktop' })
    assert.deepEqual(x.sent.at(-1), { win: 5, message: 'WM_CHANGE_STATE', data: [3] })
    // VS Code não está na frente: foca
    await d.handle({ type: 'dockClick', key: 'desktop:code.desktop' })
    assert.deepEqual(x.sent.at(-1), { win: 6, message: '_NET_ACTIVE_WINDOW', data: [2, 0, 0] })
    // janela desconhecida e ação inválida: nada
    const before = x.sent.length
    await d.handle({ type: 'dockWindow', id: '999', action: 'close' })
    await d.handle({ type: 'dockWindow', id: '6', action: 'explodir' })
    assert.equal(x.sent.length, before)
    await d.handle({ type: 'dockWindow', id: '6', action: 'close' })
    assert.equal(x.sent.at(-1).message, '_NET_CLOSE_WINDOW')
    // fixar o VS Code e o xterm (sem .desktop: recusa)
    await d.handle({ type: 'dockPin', key: 'desktop:code.desktop', on: true })
    await d.handle({ type: 'dockPin', key: 'class:xterm', on: true })
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.data, 'apps.json'), 'utf8')), [{ id: 'code.desktop', name: 'Visual Studio Code' }])
    assert.equal(sent.filter((m) => m.type === 'dock').at(-1).apps[0].key, 'desktop:code.desktop') // fixado vai para o começo
    // fechar a janela do VS Code: o fixado fica sem janela e o clique abre
    x.put(1, '_NET_CLIENT_LIST_STACKING', [7, 5])
    await d.update()
    await d.handle({ type: 'dockClick', key: 'desktop:code.desktop' })
    assert.deepEqual(launched, ['code.desktop'])
    // ícones: do tema (firefox), da janela (xterm), desconhecido ignorado; cada um uma vez
    await d.handle({ type: 'appIcons', keys: ['app:desktop:firefox.desktop', 'app:class:xterm', 'app:nao-existe'] })
    await d.handle({ type: 'appIcons', keys: ['app:desktop:firefox.desktop'] })
    const images = sent.filter((m) => m.type === 'image')
    assert.deepEqual(images.map((m) => m.key), ['app:desktop:firefox.desktop', 'app:class:xterm'])
    assert.equal(images[0].data, `data:image/png;base64,${Buffer.from('\x89PNG falso').toString('base64')}`)
    assert.equal(images[1].data, `data:image/png;base64,${Buffer.from('png1x1:255,0,0,255').toString('base64')}`)
    d.reset() // a interface recarregou: manda de novo quando pedir
    await d.handle({ type: 'appIcons', keys: ['app:desktop:firefox.desktop'] })
    assert.equal(sent.filter((m) => m.type === 'image').length, 3)
    await d.handle({ type: 'dockWatch', on: false })
    assert.equal(x.rootL.length, 0)
    d.stop()
  } finally { fs.rmSync(t.root, { recursive: true, force: true }) }
})

test('dock: dockPinMove reordena o apps.json, responde com dock e appList e recusa o que não é fixado', async () => {
  const t = desktopTree()
  try {
    fs.mkdirSync(t.data, { recursive: true })
    const file = path.join(t.data, 'apps.json')
    fs.writeFileSync(file, JSON.stringify([{ id: 'firefox.desktop', name: 'Firefox' }, { id: 'code.desktop', name: 'Visual Studio Code' }]))
    const x = new FakeConn(); fakeDesktop(x)
    const { d, sent } = makeDock(x, t)
    const onDisk = () => JSON.parse(fs.readFileSync(file, 'utf8')).map((p) => p.id).join(',')
    const lastDock = () => sent.filter((m) => m.type === 'dock').at(-1).apps.map((a) => a.key).join(',')
    await d.handle({ type: 'dockWatch', on: true })
    assert.equal(lastDock(), 'desktop:firefox.desktop,desktop:code.desktop,class:xterm')
    // VS Code para antes do Firefox
    sent.length = 0
    await d.handle({ type: 'dockPinMove', key: 'desktop:code.desktop', before: 'desktop:firefox.desktop' })
    assert.equal(onDisk(), 'code.desktop,firefox.desktop')
    assert.equal(lastDock(), 'desktop:code.desktop,desktop:firefox.desktop,class:xterm')
    assert.ok(sent.some((m) => m.type === 'appList' && m.pinned.map((p) => p.id).join(',') === 'code.desktop,firefox.desktop'), 'a aba Apps recebe a ordem nova')
    // VS Code para o fim (before nulo)
    await d.handle({ type: 'dockPinMove', key: 'desktop:code.desktop', before: null })
    assert.equal(onDisk(), 'firefox.desktop,code.desktop')
    // o que não é fixado (xterm), chave desconhecida e destino que não é fixado: nada muda
    const stamp = fs.statSync(file).mtimeMs
    await d.handle({ type: 'dockPinMove', key: 'class:xterm', before: 'desktop:firefox.desktop' })
    await d.handle({ type: 'dockPinMove', key: 'desktop:firefox.desktop', before: 'class:xterm' })
    await d.handle({ type: 'dockPinMove', key: 'desktop:nao-existe.desktop', before: 'desktop:code.desktop' })
    await d.handle({ type: 'dockPinMove', key: 'desktop:firefox.desktop', before: 'desktop:nao-existe.desktop' })
    assert.equal(onDisk(), 'firefox.desktop,code.desktop')
    assert.equal(fs.statSync(file).mtimeMs, stamp, 'não regravou')
    d.stop()
  } finally { fs.rmSync(t.root, { recursive: true, force: true }) }
})

test('dock no i3: o clique no app da frente não minimiza (o i3 não minimiza)', async () => {
  const t = desktopTree()
  try {
    const x = new FakeConn(); fakeDesktop(x)
    const { d } = makeDock(x, t, { canMinimize: false })
    await d.handle({ type: 'dockWatch', on: true })
    await d.handle({ type: 'dockClick', key: 'desktop:firefox.desktop' })
    assert.ok(!x.sent.some((m) => m.message === 'WM_CHANGE_STATE'))
    d.stop()
  } finally { fs.rmSync(t.root, { recursive: true, force: true }) }
})

test('aba Apps: lista dos .desktop, fixados (com "sumiu"), janelas e foco só das listadas', async () => {
  const t = desktopTree()
  try {
    fs.mkdirSync(t.data, { recursive: true })
    fs.writeFileSync(path.join(t.data, 'apps.json'), JSON.stringify([{ id: 'desinstalado.desktop', name: 'Velho' }]))
    const x = new FakeConn(); fakeDesktop(x)
    const { d, sent, launched } = makeDock(x, t, { settings: { layout: 'notch' } })
    await d.handle({ type: 'appsWatch', on: true })
    const list = sent.find((m) => m.type === 'appList')
    assert.deepEqual(list.apps.map((a) => a.id), ['firefox.desktop', 'code.desktop'])
    assert.deepEqual(list.pinned, [{ id: 'desinstalado.desktop', name: 'Velho', icon: 'app:desktop:desinstalado.desktop', missing: true }])
    const wins = sent.find((m) => m.type === 'windows')
    assert.deepEqual(wins.windows.map((w) => [w.id, w.app, w.icon]), [['5', 'Firefox', 'app:desktop:firefox.desktop'], ['7', 'XTerm', 'app:class:xterm'], ['6', 'Visual Studio Code', 'app:desktop:code.desktop']])
    assert.ok(!sent.some((m) => m.type === 'dockStatus'), 'status só com o dock')
    await d.handle({ type: 'windowFocus', id: '7' })
    await d.handle({ type: 'windowFocus', id: '8' }) // painel: fora da lista
    assert.deepEqual(x.sent.map((m) => m.win), [7])
    await d.handle({ type: 'appLaunch', id: 'firefox.desktop' })
    await d.handle({ type: 'appLaunch', id: 'rm-rf.desktop' })
    assert.deepEqual(launched, ['firefox.desktop', 'rm-rf.desktop']) // o segundo é recusado dentro do apps.launch
    await d.handle({ type: 'appPin', id: 'firefox.desktop', on: true })
    assert.deepEqual(sent.filter((m) => m.type === 'appList').at(-1).pinned.map((p) => p.id), ['desinstalado.desktop', 'firefox.desktop'])
    await d.handle({ type: 'appPin', id: 'desinstalado.desktop', on: false })
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.data, 'apps.json'), 'utf8')).map((p) => p.id), ['firefox.desktop'])
    d.stop()
  } finally { fs.rmSync(t.root, { recursive: true, force: true }) }
})

test('apps: abrir pelo gtk-launch; sem ele, o Exec sem os códigos; id fora da lista recusado', () => {
  const t = desktopTree()
  try {
    const calls = []
    const spawnImpl = (cmd, args) => { calls.push([cmd, args]); return { on() {}, unref() {} } }
    const bin = path.join(t.root, 'bin')
    const env = { XDG_DATA_HOME: t.share, XDG_DATA_DIRS: path.join(t.root, 'vazio'), LANG: 'C' }
    const withGtk = createApps({ log: noLog, env, home: t.root, pathVar: bin, exists: (p) => p === path.join(bin, 'gtk-launch') || fs.existsSync(p), spawnImpl })
    withGtk.refresh(true)
    assert.equal(withGtk.launch('firefox.desktop'), true)
    const noGtk = createApps({ log: noLog, env, home: t.root, pathVar: bin, spawnImpl })
    noGtk.refresh(true)
    assert.equal(noGtk.launch('code.desktop'), true)
    assert.equal(noGtk.launch('nao.desktop'), false)
    assert.deepEqual(calls, [[path.join(bin, 'gtk-launch'), ['firefox.desktop']], ['/usr/share/code/code', []]])
  } finally { fs.rmSync(t.root, { recursive: true, force: true }) }
})

// ---------- reserva ----------

test('reserva no i3 ≥ 4.22: gaps de baixo = antes + reserva, reaplicado em área nova, devolvido ao fechar', async () => {
  const tree = { type: 'root', nodes: [{ type: 'workspace', name: '1', gaps: { bottom: 8 } }] }
  const srv = await fakeI3({ tree })
  const dir = tmp('notch-reserva-')
  try {
    const stateFile = path.join(dir, 'i3-gaps.json')
    const r = createReserve({ wm: 'i3', conn: null, xid: () => 9, i3Socket: srv.sock, stateFile, log: noLog })
    const mon = { x: 0, y: 0, width: 1920, height: 1200 }
    assert.equal(await r.apply(50, mon, { width: 3840, height: 1200 }), true)
    assert.equal(await r.apply(50, mon, { width: 3840, height: 1200 }), false) // igual: não mexe
    assert.deepEqual(srv.commands, ['gaps bottom all set 58'])
    assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, 'utf8')), { base: 8 })
    await sleep(80)
    srv.event({ change: 'init', current: { name: '5' } })
    srv.event({ change: 'focus' })
    await sleep(80)
    assert.deepEqual(srv.commands, ['gaps bottom all set 58', 'gaps bottom all set 58'])
    await r.release()
    assert.deepEqual(srv.commands.at(-1), 'gaps bottom all set 8')
    assert.equal(fs.existsSync(stateFile), false)
    assert.equal(r.px, 0)
    // queda com a reserva aplicada: ao abrir de novo, recover devolve
    fs.writeFileSync(stateFile, JSON.stringify({ base: 3 }))
    const again = createReserve({ wm: 'i3', conn: null, xid: () => 9, i3Socket: srv.sock, stateFile, log: noLog })
    await again.recover()
    assert.equal(srv.commands.at(-1), 'gaps bottom all set 3')
    assert.equal(fs.existsSync(stateFile), false)
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('reserva no i3 antigo: janela-fantasma DOCK na base da tela; devolver destrói', async () => {
  const srv = await fakeI3({ version: { major: 4, minor: 20, patch: 3 } })
  const dir = tmp('notch-reserva-')
  try {
    const x = new FakeConn()
    const r = createReserve({ wm: 'i3', conn: x, xid: () => 9, i3Socket: srv.sock, stateFile: path.join(dir, 'g.json'), log: noLog })
    await r.apply(50, { x: 1920, y: 0, width: 1920, height: 1080 }, { width: 3840, height: 1200 })
    assert.deepEqual(x.created, [{ x: 1920, y: 1030, width: 1920, height: 50 }])
    assert.deepEqual(x.set.map((s) => [s.win, s.name]), [[777, '_NET_WM_WINDOW_TYPE'], [777, '_NET_WM_STRUT_PARTIAL']])
    assert.deepEqual(x.set[0].values, [x.a('_NET_WM_WINDOW_TYPE_DOCK')])
    assert.deepEqual(x.set[1].values, [0, 0, 0, 50, 0, 0, 0, 0, 0, 0, 1920, 3839])
    assert.deepEqual(x.mapped, [777])
    assert.deepEqual(srv.commands, [])
    await r.release()
    assert.deepEqual(x.destroyed, [777])
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('reserva no Cinnamon: strut na janela do notch; tela que não encosta na base não reserva', async () => {
  const x = new FakeConn()
  const logs = []
  const r = createReserve({ wm: 'cinnamon', conn: x, xid: () => 9, i3Socket: null, stateFile: '/nao/usa', log: (m) => logs.push(m) })
  await r.apply(75, { x: 0, y: 0, width: 2560, height: 1600 }, { width: 2560, height: 1600 })
  assert.deepEqual(x.set, [{ win: 9, name: '_NET_WM_STRUT_PARTIAL', type: 6, values: [0, 0, 0, 75, 0, 0, 0, 0, 0, 0, 0, 2559] }])
  await r.release()
  assert.deepEqual(x.set.at(-1).values, Array(12).fill(0))
  assert.equal(await r.apply(75, { x: 2560, y: 0, width: 1920, height: 1080 }, { width: 4480, height: 1600 }), false)
  assert.ok(logs.some((l) => l.includes('não encosta')))
})

test('reserva: ir para uma tela que não encosta na base devolve a de antes, avisa uma vez só, e voltar reserva de novo', async () => {
  const x = new FakeConn()
  const logs = []
  const r = createReserve({ wm: 'cinnamon', conn: x, xid: () => 9, i3Socket: null, stateFile: '/nao/usa', log: (m) => logs.push(m) })
  const root = { width: 4480, height: 1600 }
  const main = { x: 0, y: 0, width: 2560, height: 1600 }
  const side = { x: 2560, y: 0, width: 1920, height: 1080 }
  assert.equal(await r.apply(75, main, root), true)
  assert.equal(await r.apply(75, side, root), true) // mudou: quem chama reposiciona
  assert.deepEqual(x.set.at(-1).values, Array(12).fill(0))
  assert.deepEqual([r.px, r.ours.strut], [0, 0])
  const writes = x.set.length
  assert.equal(await r.apply(75, side, root), false)
  assert.equal(x.set.length, writes)
  assert.equal(logs.filter((l) => l.includes('não encosta')).length, 1)
  assert.equal(await r.apply(75, main, root), true)
  assert.deepEqual([r.px, x.set.at(-1).values[3]], [75, 75])
  await r.apply(75, side, root)
  await r.release()
  assert.deepEqual([r.px, r.ours.strut, x.set.at(-1).values[3]], [0, 0, 0])
})

// ---------- Modo Jogo ----------

test('Modo Jogo: liga e desliga pelo arquivo, percebe mudança de fora e responde config vazia', async () => {
  const dir = tmp('notch-jogo-')
  try {
    const flag = path.join(dir, 'modo-jogo.ativo')
    const sent = []
    const changes = []
    const gm = createGame({ flag, send: (m) => sent.push(m), log: noLog, onChange: (on) => changes.push(on) })
    gm.start()
    assert.deepEqual(sent, [{ type: 'game', on: false }])
    gm.handle({ type: 'gameMode', on: true })
    assert.equal(fs.existsSync(flag), true)
    assert.equal(gm.isOn(), true)
    fs.rmSync(flag) // apagado por fora
    gm.check()
    assert.equal(gm.isOn(), false)
    assert.deepEqual(changes, [true, false])
    gm.handle({ type: 'gameMode', on: false }) // já desligado: idempotente
    gm.handle({ type: 'gameConfig' })
    gm.handle({ type: 'gameConfigSave', closeApps: ['steam'], killApps: [], stopWsl: true, avellTurbo: true, anticheatPause: false })
    const cfg = sent.filter((m) => m.type === 'gameConfig')
    assert.equal(cfg.length, 2)
    assert.deepEqual(cfg[1], { type: 'gameConfig', closeApps: [], killApps: [], stopWsl: false, avellTurbo: false, anticheatPause: false, apps: [], hasAvell: false })
    gm.stop()
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

// ---------- lugar e arrasto ----------

function fakeScreen() {
  const displays = [
    { id: 11, label: '', internal: true, bounds: { x: 0, y: 0, width: 1920, height: 1200 }, workArea: { x: 0, y: 0, width: 1920, height: 1200 }, scaleFactor: 1 },
    { id: 22, label: 'HDMI-A-0', internal: false, bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, workArea: { x: 1920, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
  ]
  const s = { cursor: { x: 960, y: 17 }, getPrimaryDisplay: () => displays[0], getAllDisplays: () => displays, getCursorScreenPoint: () => s.cursor }
  return s
}

function fakePlacement({ layout = 'notch', stored = { screen: null, places: {} } } = {}) {
  const screen = fakeScreen()
  const moves = []
  const stepped = []
  const sent = []
  const saves = []
  const state = { layout, button: true }
  const winApi = { moveTo: async (x, y) => { moves.push([x, y]) }, setStepped: (on) => stepped.push(on), size: { width: 900, height: 420 }, zoom: 1 }
  const p = createPlacement({
    screen, log: noLog, send: (m) => sent.push(m), window: () => winApi, layout: () => state.layout, offsetY: 0, reservedDip: () => 0,
    load: () => stored, save: (v) => saves.push(JSON.parse(JSON.stringify(v))), button: async () => state.button,
  })
  return { p, screen, moves, stepped, sent, saves, state }
}

test('lugar: centro do topo, Modo Dock na base, telas e "Outra tela"', async () => {
  const f = fakePlacement()
  await f.p.restore()
  assert.deepEqual(f.moves.at(-1), [510, 0])
  assert.deepEqual(f.stepped.at(-1), true)
  assert.deepEqual(f.sent.find((m) => m.type === 'screens'), { type: 'screens', screens: [{ key: '11', name: 'Tela do note', current: true, scale: 100 }, { key: '22', name: 'HDMI-A-0', current: false, scale: 100 }], next: '22' })
  assert.deepEqual(f.sent.filter((m) => m.type === 'placement').at(-1), { type: 'placement', dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 })
  f.state.layout = 'dock'
  await f.p.restore()
  assert.deepEqual(f.moves.at(-1), [510, 780])
  assert.equal(f.stepped.at(-1), false)
  assert.deepEqual(f.sent.filter((m) => m.type === 'placement').at(-1), { type: 'placement', dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 })
  f.p.startDrag() // o dock não arrasta
  assert.equal(f.p.dragging, false)
  await f.p.moveToScreen()
  assert.deepEqual(f.moves.at(-1), [1920 + 510, 1080 - 420])
  assert.deepEqual(f.saves.at(-1), { screen: '22', places: {} })
  assert.equal(f.sent.filter((m) => m.type === 'screens').at(-1).screens[1].current, true)
})

test('arrastar: segue o cursor, vira ilha longe do topo, grava em fração ao soltar o botão e "Voltar pro centro" apaga', async () => {
  const f = fakePlacement()
  await f.p.restore()
  f.screen.cursor = { x: 480, y: 417 }
  f.p.startDrag()
  assert.equal(f.sent.filter((m) => m.type === 'placement').at(-1).dragging, true)
  await sleep(60)
  assert.deepEqual(f.moves.at(-1), [30, 370]) // ilha: cursor no meio do notch (topo 400), janela 30 px acima dele
  f.state.button = false // soltou fora da janela
  await sleep(60)
  assert.equal(f.p.dragging, false)
  assert.deepEqual(f.saves.at(-1), { screen: '11', places: { 11: { x: 0.25, y: 0.3333, floating: true } } })
  const last = f.sent.filter((m) => m.type === 'placement').at(-1)
  assert.deepEqual([last.dragging, last.floating, last.moved], [false, true, true])
  await f.p.reset()
  assert.deepEqual(f.saves.at(-1), { screen: '11', places: {} })
  assert.deepEqual(f.moves.at(-1), [510, 0])
  // dragEnd da interface também termina
  f.state.button = true
  f.p.startDrag()
  f.p.endDrag()
  assert.equal(f.p.dragging, false)
})

test('lugar: posição salva de outra execução volta ao abrir', async () => {
  const f = fakePlacement({ stored: { screen: '11', places: { 11: { x: 0.25, y: 0, floating: false } } } })
  await f.p.restore()
  assert.deepEqual(f.moves.at(-1), [30, 0])
  assert.equal(f.sent.filter((m) => m.type === 'placement').at(-1).moved, true)
})

test('timer do arrasto: sem saber do botão (sem X) só o stop termina', async () => {
  let ends = 0
  const moves = []
  const d = createDrag({ cursor: async () => ({ x: 1, y: 2, button1: null }), onMove: (p) => moves.push(p), onEnd: () => ends++, intervalMs: 5 })
  assert.equal(d.start(), true)
  try {
    assert.equal(d.start(), false)
    // o timer do Windows tem ~15 ms de resolução: espera 3 movimentos (até 1 s) em vez de um tempo fixo
    for (let i = 0; i < 100 && moves.length <= 2; i++) await sleep(10)
    assert.equal(ends, 0)
    assert.ok(moves.length > 2)
    assert.equal(d.stop(), true)
    assert.equal(d.stop(), false)
    assert.equal(ends, 1)
  } finally {
    d.stop() // falhou no meio: não deixa o timer segurando o processo
  }
})
