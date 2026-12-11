'use strict'
// L3: funções puras com fixtures (ícone ARGB, .desktop, strut, _NET_WM_STATE, telas, posição, recorte do dock)
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const win = require('../windows')
const apps = require('../apps')
const dock = require('../dock')
const reserve = require('../reserve')
const fsWatch = require('../fullscreen')
const scr = require('../screens')
const drag = require('../drag')
const g = require('../geometry')
const settings = require('../settings')
const { placementMessage } = require('../placement')

// ---------- windows.js ----------

test('WM_CLASS: instância e classe', () => {
  assert.deepEqual(win.parseWmClass(Buffer.from('gnome-terminal-server\0Gnome-terminal\0')), { instance: 'gnome-terminal-server', cls: 'Gnome-terminal' })
  assert.deepEqual(win.parseWmClass(null), { instance: '', cls: '' })
})

test('_NET_WM_ICON: separa os ícones, escolhe ~64 px e corta entrada quebrada', () => {
  const icon = (w, h, px) => [w, h, ...Array(w * h).fill(px)]
  const values = [...icon(16, 16, 1), ...icon(64, 64, 2), ...icon(128, 128, 3)]
  const list = win.parseIcons(values)
  assert.deepEqual(list.map((i) => [i.width, i.height]), [[16, 16], [64, 64], [128, 128]])
  assert.equal(list[1].start, 2 + 256 + 2)
  assert.equal(win.pickIcon(list).width, 64)
  assert.equal(win.pickIcon(list.filter((i) => i.width !== 64)).width, 128) // o menor com pelo menos 64
  assert.equal(win.pickIcon([list[0]]).width, 16) // só pequenos: o maior deles
  assert.equal(win.pickIcon([]), null)
  // tamanho declarado maior que o que veio: para ali
  assert.deepEqual(win.parseIcons([...icon(2, 2, 9), 64, 64, 1, 2, 3]).map((i) => i.width), [2])
  assert.deepEqual(win.parseIcons([0, 0, 5]), [])
})

test('ícone ARGB -> BGRA pré-multiplicado (o que o nativeImage.createFromBitmap espera)', () => {
  // vermelho meio transparente, verde opaco, azul transparente, branco opaco
  const values = [2, 2, 0x80ff0000, 0xff00ff00, 0x000000ff, 0xffffffff]
  const out = win.argbToBgra(values, 2, 2, 2)
  assert.equal(out.length, 16)
  assert.deepEqual([...out.subarray(0, 4)], [0, 0, 128, 128])
  assert.deepEqual([...out.subarray(4, 8)], [0, 255, 0, 255])
  assert.deepEqual([...out.subarray(8, 12)], [0, 0, 0, 0])
  assert.deepEqual([...out.subarray(12, 16)], [255, 255, 255, 255])
})

test('janela entra no dock: fora o próprio notch, docks, avisos, SKIP_TASKBAR e diálogo filho', () => {
  const base = { id: 10, types: ['NORMAL'], states: [], transientFor: 0 }
  assert.equal(win.isListed(base, 99), true)
  assert.equal(win.isListed({ ...base, types: [] }, 99), true) // sem tipo = normal
  assert.equal(win.isListed(base, 10), false)
  for (const t of ['DOCK', 'DESKTOP', 'NOTIFICATION', 'UTILITY']) assert.equal(win.isListed({ ...base, types: [t] }, 99), false, t)
  assert.equal(win.isListed({ ...base, states: ['SKIP_TASKBAR'] }, 99), false)
  assert.equal(win.isListed({ ...base, types: ['DIALOG'], transientFor: 5 }, 99), false)
  assert.equal(win.isListed({ ...base, types: ['DIALOG'] }, 99), true)
})

// ---------- apps.js (.desktop) ----------

const FIREFOX = `# comentário
[Desktop Entry]
Version=1.0
Name=Firefox Web Browser
Name[pt_BR]=Navegador Firefox
Name[pt]=Firefox (pt)
Exec=firefox %u
Icon=firefox
Type=Application
StartupWMClass=firefox
Comment=Linha com \\s espaço

[Desktop Action new-window]
Name=Nova janela
Exec=firefox --new-window %u
`

test('.desktop: só a seção [Desktop Entry], nome localizado e escapes', () => {
  const e = apps.parseDesktopEntry(FIREFOX)
  assert.equal(e.Exec, 'firefox %u') // não pega o Exec da ação
  assert.equal(e.Comment, 'Linha com ' + ' ' + ' espaço') // "\s" vira espaço
  assert.equal(apps.localized(e, 'Name', 'pt_BR.UTF-8'), 'Navegador Firefox')
  assert.equal(apps.localized(e, 'Name', 'pt_PT.UTF-8'), 'Firefox (pt)')
  assert.equal(apps.localized(e, 'Name', 'C'), 'Firefox Web Browser')
  const a = apps.toApp(e, 'firefox.desktop', '/x/firefox.desktop', { lang: 'pt_BR.UTF-8' })
  assert.deepEqual(a, { id: 'firefox.desktop', name: 'Navegador Firefox', icon: 'firefox', exec: 'firefox %u', wmClass: 'firefox', terminal: false, file: '/x/firefox.desktop' })
})

test('.desktop: fora NoDisplay, Hidden, Type=Link e OnlyShowIn/NotShowIn do desktop atual', () => {
  const e = (extra) => apps.parseDesktopEntry(`[Desktop Entry]\nName=X\nExec=x\n${extra}`)
  assert.equal(apps.toApp(e('NoDisplay=true'), 'x.desktop', 'f'), null)
  assert.equal(apps.toApp(e('Hidden=true'), 'x.desktop', 'f'), null)
  assert.equal(apps.toApp(e('Type=Link'), 'x.desktop', 'f'), null)
  assert.equal(apps.toApp(e('OnlyShowIn=GNOME;'), 'x.desktop', 'f', { desktop: 'X-Cinnamon' }), null)
  assert.ok(apps.toApp(e('OnlyShowIn=GNOME;X-Cinnamon;'), 'x.desktop', 'f', { desktop: 'X-Cinnamon' }))
  assert.equal(apps.toApp(e('NotShowIn=i3;'), 'x.desktop', 'f', { desktop: 'i3' }), null)
  assert.equal(apps.toApp(apps.parseDesktopEntry('[Desktop Entry]\nName=Sem exec'), 'x.desktop', 'f'), null)
})

test('.desktop: varre as pastas, a primeira ganha (inclusive para esconder) e subpasta vira id com "-"', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-apps-'))
  try {
    const user = path.join(root, 'user'); const sys = path.join(root, 'sys')
    const put = (dir, rel, text) => { const f = path.join(dir, 'applications', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
    put(sys, 'firefox.desktop', FIREFOX)
    put(sys, 'escondido.desktop', '[Desktop Entry]\nName=Some\nExec=some')
    put(user, 'escondido.desktop', '[Desktop Entry]\nName=Some\nExec=some\nNoDisplay=true') // o do usuário esconde o do sistema
    put(sys, 'kde/konsole.desktop', '[Desktop Entry]\nName=Konsole\nExec=konsole\nIcon=utilities-terminal')
    put(user, 'firefox.desktop', '[Desktop Entry]\nName=Meu Firefox\nExec=firefox')
    fs.writeFileSync(path.join(sys, 'applications', 'leia.txt'), 'x')
    const list = apps.scanApps([user, sys], { lang: 'C' })
    assert.deepEqual(list.map((a) => [a.id, a.name]), [['kde-konsole.desktop', 'Konsole'], ['firefox.desktop', 'Meu Firefox']])
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('ícone do .desktop: absoluto, hicolor perto de 64, scalable, pixmaps; vira data URL', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-icones-'))
  try {
    const put = (rel, bytes = 'x') => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, bytes); return f }
    const p48 = put('icons/hicolor/48x48/apps/a.png')
    const p64 = put('icons/hicolor/64x64/apps/a.png')
    const svg = put('icons/hicolor/scalable/apps/b.svg', '<svg/>')
    const pix = put('pixmaps/c.png')
    put('pixmaps/d.xpm')
    assert.equal(apps.resolveIcon('a', [root]), p64)
    fs.rmSync(p64)
    assert.equal(apps.resolveIcon('a', [root]), p48)
    assert.equal(apps.resolveIcon('b', [root]), svg)
    assert.equal(apps.resolveIcon('c.png', [root]), pix)
    assert.equal(apps.resolveIcon('d', [root]), null) // XPM não
    assert.equal(apps.resolveIcon(svg, [root]), svg)
    assert.equal(apps.resolveIcon('/nao/existe.png', [root]), null)
    assert.equal(apps.resolveIcon(null, [root]), null)
    assert.equal(apps.iconDataUrl(svg), `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`)
    assert.ok(apps.iconDataUrl(pix).startsWith('data:image/png;base64,'))
    const big = put('big.png', Buffer.alloc(600 * 1024))
    assert.equal(apps.iconDataUrl(big), null)
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('Exec: aspas, barra invertida e códigos de campo', () => {
  assert.deepEqual(apps.execArgs('firefox %u'), ['firefox'])
  assert.deepEqual(apps.execArgs('"/opt/My App/run" --flag %F'), ['/opt/My App/run', '--flag'])
  assert.deepEqual(apps.execArgs('sh -c "echo \\"oi\\"" 100%%'), ['sh', '-c', 'echo "oi"', '100%'])
  assert.deepEqual(apps.execArgs('code --file=%f'), ['code', '--file='])
  assert.deepEqual(apps.execArgs(''), [])
})

test('janela -> app: StartupWMClass ganha; depois id, último pedaço do id e executável', () => {
  const list = [
    { id: 'firefox.desktop', name: 'Firefox', icon: null, exec: 'firefox %u', wmClass: 'firefox', terminal: false, file: '' },
    { id: 'org.gnome.Terminal.desktop', name: 'Terminal', icon: null, exec: 'gnome-terminal', wmClass: null, terminal: false, file: '' },
    { id: 'com.spotify.Client.desktop', name: 'Spotify', icon: null, exec: '/usr/bin/flatpak run com.spotify.Client', wmClass: 'Spotify', terminal: false, file: '' },
    { id: 'code.desktop', name: 'Visual Studio Code', icon: null, exec: '/usr/share/code/code --unity-launch %F', wmClass: 'Code', terminal: false, file: '' },
    { id: 'falso.desktop', name: 'Falso', icon: null, exec: 'firefox', wmClass: null, terminal: false, file: '' },
  ]
  const idx = apps.classIndex(list)
  assert.equal(apps.appForWindow(idx, { cls: 'firefox', instance: 'Navigator' }), 'firefox.desktop')
  assert.equal(apps.appForWindow(idx, { cls: 'Spotify', instance: 'spotify' }), 'com.spotify.Client.desktop')
  assert.equal(apps.appForWindow(idx, { cls: 'Code', instance: 'code' }), 'code.desktop')
  assert.equal(apps.appForWindow(idx, { cls: 'Gnome-terminal', instance: 'gnome-terminal' }), 'org.gnome.Terminal.desktop')
  assert.equal(apps.appForWindow(idx, { cls: 'Xterm', instance: 'xterm' }), null)
})

test('pastas de dados: usuário, XDG_DATA_DIRS e flatpak, sem repetir', () => {
  const dirs = apps.dataDirs({ XDG_DATA_DIRS: '/usr/share:/usr/local/share:/usr/share' }, '/home/u')
  assert.deepEqual(dirs, [path.join('/home/u', '.local', 'share'), '/usr/share', '/usr/local/share', path.join('/home/u', '.local', 'share', 'flatpak', 'exports', 'share'), '/var/lib/flatpak/exports/share'])
})

// ---------- dock.js (puro) ----------

const W = (id, cls, extra = {}) => ({ id, title: `${cls} ${id}`, instance: cls.toLowerCase(), cls, pid: null, minimized: false, attention: false, ...extra })

test('dock: fixados primeiro, janelas agrupadas por app, abertos na ordem em que apareceram', () => {
  const names = { 'firefox.desktop': 'Firefox', 'code.desktop': 'Code', 'org.gnome.Nautilus.desktop': 'Arquivos' }
  const appFor = (w) => ({ firefox: 'firefox.desktop', code: 'code.desktop' })[w.instance] || null
  const appName = (id) => names[id] || null
  const r = dock.buildDock({
    pins: [{ id: 'org.gnome.Nautilus.desktop', name: 'Arquivos' }, { id: 'sumiu.desktop', name: 'Sumiu' }],
    windows: [W(3, 'Code'), W(1, 'Firefox', { attention: true }), W(2, 'Firefox', { minimized: true }), W(4, 'XTerm')],
    appFor, appName, showOpen: true, order: ['class:xterm'],
  })
  assert.deepEqual(r.apps.map((a) => a.key), ['desktop:org.gnome.Nautilus.desktop', 'desktop:sumiu.desktop', 'class:xterm', 'desktop:code.desktop', 'desktop:firefox.desktop'])
  assert.deepEqual(r.order, ['class:xterm', 'desktop:code.desktop', 'desktop:firefox.desktop'])
  const ff = r.apps.find((a) => a.key === 'desktop:firefox.desktop')
  assert.deepEqual(ff.windows, [{ id: '1', title: 'Firefox 1', minimized: false, flashing: true }, { id: '2', title: 'Firefox 2', minimized: true, flashing: false }])
  assert.equal(ff.icon, 'app:desktop:firefox.desktop')
  assert.equal(r.apps[1].launchable, false) // fixado sem .desktop instalado
  assert.equal(r.apps[1].name, 'Sumiu')
  const xterm = r.apps.find((a) => a.key === 'class:xterm')
  assert.deepEqual({ name: xterm.name, icon: xterm.icon, launchable: xterm.launchable, pinned: xterm.pinned }, { name: 'XTerm', icon: 'app:class:xterm', launchable: false, pinned: false })
  // "apps abertos" desligado: só os fixados (com as janelas deles)
  const only = dock.buildDock({ pins: [{ id: 'firefox.desktop', name: 'Firefox' }], windows: [W(1, 'Firefox'), W(4, 'XTerm')], appFor, appName, showOpen: false, order: [] })
  assert.deepEqual(only.apps.map((a) => [a.key, a.windows.length]), [['desktop:firefox.desktop', 1]])
})

test('dock: reordenar fixados (movePin): meio, pontas, fim, e o que não muda nada', () => {
  const P = (...ids) => ids.map((id) => ({ id, name: `App ${id}` }))
  const ids = (list) => (list ? list.map((p) => p.id).join(',') : null)
  const abcd = P('a', 'b', 'c', 'd')
  assert.equal(ids(dock.movePin(abcd, 'a', 'c')), 'b,a,c,d')
  assert.equal(ids(dock.movePin(abcd, 'd', 'b')), 'a,d,b,c')
  assert.equal(ids(dock.movePin(abcd, 'c', 'a')), 'c,a,b,d') // para o começo
  assert.equal(ids(dock.movePin(abcd, 'a', null)), 'b,c,d,a') // para o fim
  assert.equal(ids(dock.movePin(abcd, 'b', '')), 'a,c,d,b')
  assert.equal(dock.movePin(abcd, 'd', null), null) // já no fim
  assert.equal(dock.movePin(abcd, 'b', 'c'), null) // já antes do destino
  assert.equal(dock.movePin(abcd, 'b', 'b'), null) // antes de si mesmo
  assert.equal(dock.movePin(abcd, 'zzz', 'a'), null) // id desconhecido
  assert.equal(dock.movePin(abcd, 'a', 'zzz'), null) // destino desconhecido
  assert.equal(dock.movePin([], 'a', null), null)
  assert.equal(dock.movePin(P('a'), 'a', null), null)
  assert.equal(ids(abcd), 'a,b,c,d') // a lista original fica como estava
  // lista cheia: continua com o mesmo tamanho e os mesmos itens
  const full = P(...Array.from({ length: dock.MAX_PINNED }, (_, i) => `app${i + 1}`))
  const moved = dock.movePin(full, `app${dock.MAX_PINNED}`, 'app1')
  assert.equal(moved.length, dock.MAX_PINNED)
  assert.deepEqual([moved[0].id, moved[1].id, moved.at(-1).id], [`app${dock.MAX_PINNED}`, 'app1', `app${dock.MAX_PINNED - 1}`])
  assert.deepEqual(moved.map((p) => p.id).sort(), full.map((p) => p.id).sort())
})

test('dock: o que o clique faz (abrir, focar, minimizar, alternar)', () => {
  const app = (ids) => ({ key: 'k', name: 'n', icon: null, pinned: false, pinId: null, launchable: true, windows: ids.map((id) => ({ id: String(id), title: '', minimized: false, flashing: false })) })
  assert.deepEqual(dock.clickPlan(app([]), 0), { action: 'launch', id: null })
  assert.deepEqual(dock.clickPlan(app([30, 10]), 99), { action: 'focus', id: '30' }) // a mais recente
  assert.deepEqual(dock.clickPlan(app([10]), 10), { action: 'minimize', id: '10' })
  assert.deepEqual(dock.clickPlan(app([30, 10, 20]), 20), { action: 'focus', id: '30' }) // ordem pelo id: 10, 20, 30
  assert.deepEqual(dock.clickPlan(app([30, 10, 20]), 30), { action: 'focus', id: '10' })
})

test('dock: status (cabo ganha do Wi-Fi), apps.json com lixo', () => {
  assert.deepEqual(dock.dockStatusFrom({ wifi: { name: 'Casa' }, cable: { connected: true } }, { volume: 40, muted: true }, { pct: 76.4, charging: true }),
    { type: 'dockStatus', net: 'cable', volume: 40, muted: true, battery: 76, charging: true })
  assert.deepEqual(dock.dockStatusFrom({ wifi: { name: 'Casa' }, cable: { connected: false } }, null, null),
    { type: 'dockStatus', net: 'wifi', volume: null, muted: false, battery: null, charging: false })
  assert.equal(dock.dockStatusFrom(null, null, null).net, 'none')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-pins-'))
  try {
    const f = path.join(dir, 'apps.json')
    assert.deepEqual(dock.readPins(f), [])
    fs.writeFileSync(f, '{lixo')
    assert.deepEqual(dock.readPins(f), [])
    fs.writeFileSync(f, JSON.stringify([{ id: 'a.desktop', name: 'A' }, { id: 3 }, null, { id: 'b.desktop' }]))
    assert.deepEqual(dock.readPins(f), [{ id: 'a.desktop', name: 'A' }, { id: 'b.desktop', name: 'b.desktop' }])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

// ---------- reserve.js ----------

test('reserva: só no Modo Dock, variante Completo e "Reservar espaço"; (40 + 6 + 4) × zoom', () => {
  assert.equal(reserve.reserveDip({}, 1), 0)
  assert.equal(reserve.reserveDip({ layout: 'notch' }, 1), 0)
  assert.equal(reserve.reserveDip({ layout: 'dock' }, 1), 50) // padrões da interface: full e reservar ligado
  assert.equal(reserve.reserveDip({ layout: 'dock', variant: { dock: 'full' }, dock: { reserve: true } }, 1.15), 58)
  assert.equal(reserve.reserveDip({ layout: 'dock', variant: { dock: 'neko' } }, 1), 0)
  assert.equal(reserve.reserveDip({ layout: 'dock', display: 'dynamic' }, 1), 0) // ajuste antigo = Neko
  assert.equal(reserve.reserveDip({ layout: 'dock', dock: { reserve: false } }, 1), 0)
  assert.equal(reserve.reserveDip(null, 1), 0)
  // Dock · Neko com "Reservar espaço" (reserveNeko): altura do dock inteiro
  assert.equal(reserve.reserveDip({ layout: 'dock', variant: { dock: 'neko' }, dock: { reserveNeko: true } }, 1), 50)
  assert.equal(reserve.reserveDip({ layout: 'dock', display: 'dynamic', dock: { reserveNeko: true } }, 1), 50)
  assert.equal(reserve.reserveDip({ layout: 'dock', variant: { dock: 'neko' }, dock: { reserveNeko: 'sim' } }, 1), 0)
  assert.equal(reserve.reserveDip({ layout: 'dock', variant: { dock: 'full' }, dock: { reserve: false, reserveNeko: true } }, 1), 0)
  assert.equal(reserve.reserveDip({ layout: 'dock', variant: { dock: 'neko' }, dock: { reserveNeko: true } }, 1.15), 58)
})

test('strut: bottom e faixa da tela; tela que não encosta na base da tela X = null', () => {
  // notebook 1920×1200 em (0,0) e HDMI 1920×1080 à direita: tela X 3840×1200
  const root = { width: 3840, height: 1200 }
  assert.deepEqual(reserve.strutPartial(50, { x: 0, y: 0, width: 1920, height: 1200 }, root), [0, 0, 0, 50, 0, 0, 0, 0, 0, 0, 0, 1919])
  assert.equal(reserve.strutPartial(50, { x: 1920, y: 0, width: 1920, height: 1080 }, root), null) // sobram 120 px embaixo
  assert.deepEqual(reserve.strutPartial(0, { x: 1920, y: 0, width: 1920, height: 1080 }, root), Array(12).fill(0)) // devolver sempre vale
  assert.deepEqual(reserve.ghostRect(75, { x: 1920, y: 0, width: 1920, height: 1080 }), { x: 1920, y: 1005, width: 1920, height: 75 })
  assert.equal(reserve.gapsCommand(57.6), 'gaps bottom all set 58')
})

test('gaps de antes, pela árvore do i3 (o menor das áreas de trabalho de verdade)', () => {
  const tree = { type: 'root', nodes: [
    { type: 'output', name: '__i3', nodes: [{ type: 'con', nodes: [{ type: 'workspace', name: '__i3_scratch', gaps: { bottom: 0 } }] }] },
    { type: 'output', name: 'eDP', nodes: [{ type: 'con', name: 'content', nodes: [
      { type: 'workspace', name: '1', gaps: { inner: 5, outer: 0, top: 0, right: 0, bottom: 12, left: 0 } },
      { type: 'workspace', name: '2', gaps: { bottom: 8 } },
    ] }] },
  ] }
  assert.equal(reserve.baseBottomGap(tree), 8)
  assert.equal(reserve.baseBottomGap({ type: 'root', nodes: [{ type: 'workspace', name: '1' }] }), 0) // i3 sem o campo
  assert.equal(reserve.baseBottomGap(null), 0)
})

// ---------- fullscreen.js ----------

test('tela cheia: só FULLSCREEN conta (maximizada não), nunca a nossa janela, e só na tela do notch', () => {
  const FS = 400; const MAX_V = 401; const MAX_H = 402
  const display = { x: 0, y: 0, width: 1920, height: 1200 }
  const full = { x: 0, y: 0, width: 1920, height: 1200 }
  assert.equal(fsWatch.shouldHide({ active: 5, own: 9, states: [FS], fullscreenAtom: FS, rect: full, display }), true)
  assert.equal(fsWatch.shouldHide({ active: 5, own: 9, states: [MAX_V, MAX_H], fullscreenAtom: FS, rect: full, display }), false)
  assert.equal(fsWatch.shouldHide({ active: 9, own: 9, states: [FS], fullscreenAtom: FS, rect: full, display }), false)
  assert.equal(fsWatch.shouldHide({ active: 0, own: 9, states: [FS], fullscreenAtom: FS, rect: full, display }), false)
  // tela cheia no HDMI à direita: o notch (no notebook) fica
  assert.equal(fsWatch.shouldHide({ active: 5, own: 9, states: [FS], fullscreenAtom: FS, rect: { x: 1920, y: 0, width: 1920, height: 1080 }, display }), false)
  // sem geometria: conta como nesta tela (como no Windows)
  assert.equal(fsWatch.coversDisplay(null, display), true)
})

// ---------- screens.js ----------

const DISPLAYS = [
  { id: 22, label: 'HDMI-A-0', internal: false, bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, workArea: { x: 1920, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
  { id: 11, label: '', internal: true, bounds: { x: 0, y: 0, width: 1920, height: 1200 }, workArea: { x: 0, y: 30, width: 1920, height: 1170 }, scaleFactor: 1 },
]

test('telas: da esquerda para a direita, nome, principal e próxima', () => {
  const list = scr.screenList(DISPLAYS, 11)
  assert.deepEqual(list.map((s) => [s.key, s.name, s.primary]), [['11', 'Tela do note', true], ['22', 'HDMI-A-0', false]])
  assert.equal(scr.pickScreen(list, '22').key, '22')
  assert.equal(scr.pickScreen(list, 'sumiu').key, '11') // desconectada: a principal
  assert.equal(scr.nextScreen(list, '11').key, '22')
  assert.equal(scr.nextScreen(list, '22').key, '11')
  assert.equal(scr.nextScreen([list[0]], '11'), null)
  assert.deepEqual(scr.screensMessage(list, '11'), { type: 'screens', screens: [{ key: '11', name: 'Tela do note', current: true, scale: 100 }, { key: '22', name: 'HDMI-A-0', current: false, scale: 100 }], next: '22' })
  // nomes repetidos ganham o número
  const twins = scr.screenList([{ ...DISPLAYS[0], id: 1, label: '' }, { ...DISPLAYS[0], id: 2, label: '', bounds: { ...DISPLAYS[0].bounds, x: 3840 } }], 1)
  assert.deepEqual(twins.map((s) => s.name), ['Tela 1', 'Tela 2'])
  assert.deepEqual(scr.screenList([{ ...DISPLAYS[0], id: 1, label: 'X' }, { ...DISPLAYS[0], id: 2, label: 'X', bounds: { ...DISPLAYS[0].bounds, x: 3840 } }], 1).map((s) => s.name), ['X (1)', 'X (2)'])
  assert.deepEqual(scr.toPixels({ x: 10, y: 0, width: 1280, height: 800 }, 1.5), { x: 15, y: 0, width: 1920, height: 1200 })
  assert.equal(scr.screenAt(list, { x: 2000, y: 10 }).key, '22')
  assert.equal(scr.screenAt(list, { x: -50, y: 10 }).key, '11') // fora de todas: a mais perto
})

// ---------- drag.js ----------

const AREA = { left: 0, top: 0, width: 1920, bottom: 1200 }
const WIN = { width: 900, height: 420 }

test('posição: centro do topo, borda, ilha para baixo e para cima, dock na base', () => {
  // centro do topo
  let r = drag.placeWindow({ cx: 960, top: 0, floating: false, area: AREA, win: WIN, zoom: 1, layout: 'notch' })
  assert.deepEqual([r.left, r.top, r.dx, r.place.up], [510, 0, 0, false])
  // com deslocamento vertical do config
  assert.equal(drag.placeWindow({ cx: 960, top: 0, floating: false, area: AREA, win: WIN, zoom: 1, layout: 'notch', offsetY: 32 }).top, 32)
  // perto da borda: a janela para e o notch anda dentro dela (dx); o centro fica a 90 px da borda
  r = drag.placeWindow({ cx: 10, top: 0, floating: false, area: AREA, win: WIN, zoom: 1, layout: 'notch' })
  assert.deepEqual([r.left, r.dx, r.place.x], [0, 90 - 450, 90])
  // ilha na metade de cima: notch a 30 px do topo da janela
  r = drag.placeWindow({ cx: 960, top: 300, floating: true, area: AREA, win: WIN, zoom: 1, layout: 'notch' })
  assert.deepEqual([r.top, r.place.y, r.place.up], [270, 300, false])
  // ilha na metade de baixo: painel abre para cima (notch no pé da janela)
  r = drag.placeWindow({ cx: 960, top: 1000, floating: true, area: AREA, win: WIN, zoom: 1, layout: 'notch' })
  assert.equal(r.place.up, true)
  assert.equal(r.top + WIN.height - 34 - 30, r.place.y)
  // dock: base da tela, 6 px de folga, notch de 40
  r = drag.placeWindow({ ...drag.restoreTarget({ layout: 'dock', area: AREA, saved: null }), area: AREA, win: WIN, zoom: 1, layout: 'dock' })
  assert.deepEqual([r.left, r.top, r.place.up, r.place.y], [510, 1200 - 420, true, 1200 - 40 - 6])
})

test('área: a base útil, devolvendo só o que a reserva do próprio dock tirou', () => {
  const s = { bounds: { x: 0, y: 0, width: 1920, height: 1200 }, workArea: { x: 0, y: 0, width: 1920, height: 1150 } }
  assert.equal(drag.screenArea(s, 0).bottom, 1150) // painel de outro (ex.: barra do Cinnamon embaixo)
  assert.equal(drag.screenArea(s, 50).bottom, 1200) // a reserva é nossa: o dock fica dentro dela
  assert.equal(drag.screenArea(s, 80).bottom, 1200) // nunca passa da tela
  assert.equal(drag.screenArea({ ...s, workArea: s.bounds }, 50).bottom, 1200) // área útil ainda não encolheu
})

test('arrasto: cursor no meio do notch, solto longe do topo vira ilha; soltar perto do centro volta a "centralizado"', () => {
  assert.deepEqual(drag.dragTarget({ x: 700, y: 20 }, AREA, 1), { cx: 700, top: 3, floating: false })
  assert.equal(drag.dragTarget({ x: 700, y: 100 }, AREA, 1).floating, true)
  assert.equal(drag.savedFromPlace({ x: 970, y: 0, floating: false, up: false }, AREA), null)
  assert.deepEqual(drag.savedFromPlace({ x: 480, y: 0, floating: false, up: false }, AREA), { x: 0.25, y: 0, floating: false })
  assert.deepEqual(drag.savedFromPlace({ x: 960, y: 600, floating: true, up: false }, AREA), { x: 0.5, y: 0.5, floating: true })
  const back = drag.restoreTarget({ layout: 'notch', area: AREA, saved: { x: 0.25, y: 0.5, floating: true } })
  assert.deepEqual(back, { cx: 480, top: 600, floating: true })
  assert.deepEqual(drag.restoreTarget({ layout: 'notch', area: AREA, saved: null }), { cx: 960, top: 0, floating: false })
  assert.equal(drag.validSaved({ x: 2, y: 0 }), null)
  assert.equal(drag.validSaved('x'), null)
  assert.deepEqual(drag.validSaved({ x: 0.1, y: 1, floating: 'sim' }), { x: 0.1, y: 1, floating: false })
})

test('placement: dock manda edgeGap 6; notch 30', () => {
  assert.deepEqual(placementMessage({ layout: 'dock', floating: true, up: true, dx: 0 }), { type: 'placement', dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6 })
  assert.equal(placementMessage({ layout: 'notch' }).edgeGap, 30)
})

// ---------- geometry.js: rects do Modo Dock (regra da Modos 2A) ----------

test('recorte: rects de 1 a 4 válidos valem; vazia, mais de 4 ou com inválido = o retângulo que contém tudo', () => {
  const SIZE = { width: 900, height: 420 }
  const box = { x: 100, y: 200, w: 700, h: 220 }
  const base = { x: 300, y: 374, w: 300, h: 46 }
  const card = { x: 350, y: 200, w: 200, h: 174 }
  assert.deepEqual(g.shapeRects({ ...box, rects: [base, card] }, 1, SIZE), [{ x: 300, y: 374, width: 300, height: 46 }, { x: 350, y: 200, width: 200, height: 174 }])
  const only = [{ x: 100, y: 200, width: 700, height: 220 }]
  assert.deepEqual(g.shapeRects({ ...box, rects: [] }, 1, SIZE), only)
  assert.deepEqual(g.shapeRects({ ...box, rects: [base, card, base, card, base] }, 1, SIZE), only)
  assert.deepEqual(g.shapeRects({ ...box, rects: [base, { x: 'a', y: 0, w: 1, h: 1 }] }, 1, SIZE), only)
  assert.deepEqual(g.shapeRects({ ...box, rects: 'x' }, 1, SIZE), only)
})

// ---------- settings.js: posição por tela ----------

test('config: linux.screen e linux.places gravados sem mexer em gpu/offsetY nem nas outras chaves', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-place-'))
  try {
    const f = path.join(dir, 'config.json')
    fs.writeFileSync(f, JSON.stringify({ notch: { size: 'G' }, linux: { gpu: 'off', offsetY: 32, places: { lixo: { x: 5, y: 0 } } }, outra: 1 }))
    assert.deepEqual(settings.linuxPlace(settings.readConfig(f)), { screen: null, places: {} })
    settings.saveLinuxPlace(f, { screen: '22', places: { 22: { x: 0.25, y: 0.5, floating: true } } })
    const c = settings.readConfig(f)
    assert.deepEqual(c.linux, { gpu: 'off', offsetY: 32, places: { 22: { x: 0.25, y: 0.5, floating: true } }, screen: '22' })
    assert.deepEqual(c.notch, { size: 'G' })
    assert.equal(c.outra, 1)
    assert.deepEqual(settings.linuxPlace(c), { screen: '22', places: { 22: { x: 0.25, y: 0.5, floating: true } } })
    settings.saveLinuxPlace(f, { screen: null, places: {} })
    assert.deepEqual(settings.readConfig(f).linux, { gpu: 'off', offsetY: 32 })
    assert.equal(settings.layoutOf({ layout: 'dock' }), 'dock')
    assert.equal(settings.layoutOf({ layout: 'x' }), 'notch')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
