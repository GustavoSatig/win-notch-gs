'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { desktopReport, panels, prettyName, scaleFromResources } = require('../diag-desktop')
const { sessionKind, isXwayland, supportedHints, HINTS } = require('../wm/detect')

const ROOT = 1
const WM_WINDOW = 2
const text = (s) => Buffer.from(s, 'utf8')

/** X falso: só o que o diagnóstico usa. A árvore é rasa, menos o que `tree` disser. */
class FakeX {
  constructor({ wm = 'i3', extensions = [], monitors = [{ x: 0, y: 0, width: 1920, height: 1080 }], hints = HINTS, compositor = null } = {}) {
    this.root = ROOT
    this.props = new Map()
    this.tree = new Map([[ROOT, []]])
    this.geo = new Map([[ROOT, { x: 0, y: 0, width: 1920, height: 1080 }]])
    this.hiddenWindows = new Set()
    this.atoms = new Map()
    this.extensions = extensions
    this.monitorList = monitors
    this.owner = 0
    this.closed = 0
    if (wm) { this.put(ROOT, '_NET_SUPPORTING_WM_CHECK', [WM_WINDOW]); this.put(WM_WINDOW, '_NET_WM_NAME', text(wm)) }
    if (hints) this.put(ROOT, '_NET_SUPPORTED', hints.map((h) => this.a(h)))
    if (compositor) { this.owner = 3; this.put(3, '_NET_WM_NAME', text(compositor)) }
  }
  a(name) { if (!this.atoms.has(name)) this.atoms.set(name, 100 + this.atoms.size); return this.atoms.get(name) }
  put(win, name, value) { this.props.set(`${win}:${name}`, value) }
  async atom(name) { return this.a(name) }
  async getCardinals(win, name) { const v = this.props.get(`${win}:${name}`); return Array.isArray(v) ? v : [] }
  async getProperty(win, name) { const v = this.props.get(`${win}:${name}`); return Buffer.isBuffer(v) ? { type: 31, format: 8, data: v } : null }
  async getText(win, name) { const v = this.props.get(`${win}:${name}`); return Buffer.isBuffer(v) ? v.toString('utf8') : null }
  async geometry(win) { return this.geo.get(win) || null }
  async children(win) { return this.tree.get(win) || [] }
  async isViewable(win) { return !this.hiddenWindows.has(win) }
  async hasExtension(name) { return this.extensions.includes(name) }
  async monitors() { return this.monitorList }
  async selectionOwner() { return this.owner }
  close() { this.closed++ }
  /** Janela nova, filha de `parent` */
  add(id, { cls, title = '', type = 'NORMAL', parent = ROOT, strut = null, rect = null, desktop = null, input = null }) {
    this.tree.get(parent).push(id)
    this.tree.set(id, [])
    if (cls) this.put(id, 'WM_CLASS', text(`${cls}\0${cls}\0`))
    this.put(id, '_NET_WM_NAME', text(title))
    if (type) this.put(id, '_NET_WM_WINDOW_TYPE', [this.a(`_NET_WM_WINDOW_TYPE_${type}`)])
    if (strut) this.put(id, '_NET_WM_STRUT_PARTIAL', strut)
    if (rect) this.geo.set(id, rect)
    if (desktop !== null) this.put(id, '_NET_WM_DESKTOP', [desktop])
    if (input !== null) { const h = Buffer.alloc(36); h.writeUInt32LE(1, 0); h.writeUInt32LE(input ? 1 : 0, 4); this.put(id, 'WM_HINTS', h) }
    return this
  }
  notch(more = {}) {
    return this.add(50, { cls: 'notch-linux', title: 'Notch 2.0', type: 'DOCK', rect: { x: 510, y: 0, width: 900, height: 420 }, desktop: 0xffffffff, input: false, ...more })
  }
}

const strut = (top, bottom) => [0, 0, top, bottom, 0, 0, 0, 0, 0, 0, 0, 0]

/** Raiz falsa com os-release, sessões e o arquivo do AppArmor */
function fakeRoot({ osRelease = 'PRETTY_NAME="Linux Mint 23"\n', x = ['cinnamon'], wayland = [], apparmor = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notch-desk-'))
  const put = (file, body) => { const f = path.join(root, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body) }
  put('etc/os-release', osRelease)
  for (const n of x) put(`usr/share/xsessions/${n}.desktop`, '')
  for (const n of wayland) put(`usr/share/wayland-sessions/${n}.desktop`, '')
  if (apparmor !== null) put('proc/sys/kernel/apparmor_restrict_unprivileged_userns', `${apparmor}\n`)
  return root
}

/** Roda o diagnóstico com o X falso (x = null: sem X) */
async function run(x, { env = {}, rootOptions = {}, ...opts } = {}) {
  const root = fakeRoot(rootOptions)
  try {
    return await desktopReport({
      root, kernel: '6.8.0', arch: 'x64', glibc: async () => 'glibc 2.39\n', open: async () => { if (!x) throw Object.assign(new Error('connect ECONNREFUSED 10.1.2.3'), { code: 'ECONNREFUSED' }); return x },
      env: { DISPLAY: ':0', XDG_SESSION_TYPE: 'x11', XDG_CURRENT_DESKTOP: 'X-Cinnamon', ...env }, ...opts,
    })
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
}

test('puros: nome da distro e escala', () => {
  assert.equal(prettyName('NAME=x\nPRETTY_NAME="Ubuntu 24.04.4 LTS"\nID=y'), 'Ubuntu 24.04.4 LTS')
  assert.equal(prettyName('NAME=x'), '')
  assert.equal(scaleFromResources('Xcursor.size:\t24\nXft.dpi:\t144\n'), 1.5)
  assert.equal(scaleFromResources(null), undefined)
})

test('sessionKind, isXwayland e supportedHints', async () => {
  assert.equal(sessionKind({ XDG_SESSION_TYPE: 'x11' }), 'x11')
  assert.equal(sessionKind({ XDG_SESSION_TYPE: 'Wayland' }), 'wayland')
  assert.equal(sessionKind({ XDG_SESSION_TYPE: 'tty' }), 'unknown')
  assert.equal(sessionKind({}), 'unknown')
  assert.equal(await isXwayland(new FakeX({ extensions: ['XWAYLAND'] })), true)
  assert.equal(await isXwayland(new FakeX()), false)
  assert.deepEqual([...await supportedHints(new FakeX({ hints: ['_NET_ACTIVE_WINDOW', '_NET_WM_ICON'] }))], ['_NET_ACTIVE_WINDOW'])
  assert.equal(await supportedHints(new FakeX({ hints: null })), null)
})

test('relatório completo: rótulos do contrato, dock, painel e janela do notch', async () => {
  const x = new FakeX({ wm: 'Mutter (Muffin)', compositor: 'Mutter (Muffin)' })
  x.put(ROOT, '_NET_WORKAREA', [0, 0, 1920, 1040])
  x.put(ROOT, 'RESOURCE_MANAGER', text('Xft.dpi:\t96\n'))
  x.notch()
  x.add(60, { cls: 'plank', title: 'plank', type: 'DOCK' })
  const out = await run(x, { rootOptions: { wayland: ['cinnamon-wayland'], apparmor: 0 } })
  assert.equal(out, [
    'Desktop',
    '  distro: Linux Mint 23; kernel 6.8.0; x86_64; glibc 2.39',
    '  sessão: x11; XWayland: não; desktop: X-Cinnamon',
    '  sessões instaladas: X11: cinnamon; Wayland: cinnamon-wayland',
    '  WM: Mutter (Muffin) (cinnamon); compositor: sim (muffin)',
    '  telas: 1920x1080+0+0; escala 1; área útil 1920x1040+0+0',
    '  outros docks: plank; painéis: topo 0 px, base 40 px',
    '  o WM não anuncia: nada (tem tudo que o notch usa)',
    '  sandbox: restrição do AppArmor não',
    'Janela do notch',
    '  notch: dock, 900x420+510+0, por cima sim, todas as áreas sim, foco desligado sim, reserva 0 px',
    'Problemas achados',
    '  - o plank também está aberto: com o Dock do notch ligado ficam dois docks',
  ].join('\n'))
  assert.equal(x.closed, 1, 'fecha a conexão com o X')
})

test('cada gerenciador de janelas da tabela aparece com o seu tipo', async () => {
  for (const [name, kind] of [['i3', 'i3'], ['Mutter (Muffin)', 'cinnamon'], ['Xfwm4', 'xfce'], ['KWin', 'kde'], ['GNOME Shell', 'gnome'], ['Metacity (Marco)', 'mate'], ['Openbox', 'openbox'], ['Mutter(Gala)', 'gala'], ['Awesome', 'other']]) {
    const out = await run(new FakeX({ wm: name }).notch())
    assert.ok(out.includes(`WM: ${name} (${kind}); compositor: não`), `${name}: ${out}`)
    assert.match(out, /sem compositor: o notch fica opaco/)
  }
})

test('não imprime título, classe de janela nem o motivo cru do erro do X', async () => {
  const x = new FakeX({ compositor: 'segredo-compositor' }).notch()
  x.add(70, { cls: 'segredo-app', title: 'segredo-projeto - Visual Studio Code' })
  x.add(71, { cls: 'segredo-painel', title: 'segredo-barra', type: 'DOCK', strut: strut(32, 0) })
  const out = await run(x)
  assert.doesNotMatch(out, /segredo|Visual Studio/)
  assert.match(out, /compositor: sim \(não sei\)/)
  assert.match(out, /painéis: topo 32 px, base 0 px/)
  const none = await run(null)
  assert.doesNotMatch(none, /10\.1\.2\.3/)
  assert.match(none, /não consegui ler o servidor X \(ECONNREFUSED\)/)
})

test('sem X e sem DISPLAY: tudo que vem do X é "não sei" e o resto sai', async () => {
  const out = await run(null, { env: { DISPLAY: '' } })
  assert.match(out, /distro: Linux Mint 23/)
  assert.match(out, /WM: não sei; compositor: não sei/)
  assert.match(out, /telas: não sei; escala não sei; área útil não sei/)
  assert.match(out, /outros docks: não sei; painéis: topo não sei, base não sei/)
  assert.match(out, /Janela do notch\n {2}notch: não sei/)
  assert.match(out, /\(sem DISPLAY\)/)
})

test('notch fechado: diz, e só fala do AppArmor onde ele restringe', async () => {
  const closed = await run(new FakeX(), { rootOptions: { apparmor: 1 } })
  assert.match(closed, /notch: não está aberto/)
  assert.match(closed, /restrição do AppArmor sim/)
  assert.match(closed, /o AppArmor deste sistema bloqueia/)
  assert.doesNotMatch(await run(new FakeX(), { rootOptions: { apparmor: 0 } }), /o AppArmor deste sistema bloqueia/)
})

test('janela do notch com defeito: uma área só, foco ligado, escondida; a janela auxiliar do Electron não conta', async () => {
  const x = new FakeX().notch({ desktop: 2, input: true })
  x.add(51, { cls: 'notch-linux', type: null })
  x.add(52, { cls: 'notch-linux', title: 'Notch 2.0 Dock', type: 'DOCK', strut: strut(0, 50), desktop: 0xffffffff, input: false })
  x.hiddenWindows.add(52)
  const out = await run(x)
  assert.match(out, /notch: dock, 900x420\+510\+0, por cima sim, todas as áreas não, foco desligado não/)
  assert.match(out, /dock: dock, posição não sei, .*reserva 50 px \(no i3 ela é feita pelo gaps\)/)
  assert.match(out, /a janela do notch só aparece em uma área de trabalho/)
  assert.match(out, /a janela do notch pode roubar o foco ao clicar/)
  assert.match(out, /a janela do dock está escondida/)
  assert.equal(out.match(/reserva /g).length, 2)
})

test('acha o dock dentro da moldura do gerenciador de janelas', async () => {
  const x = new FakeX().notch().add(80, { type: null })
  x.add(81, { cls: 'Cairo-dock', type: 'DOCK', parent: 80 })
  assert.match(await run(x), /outros docks: cairo-dock;/)
})

test('Wayland: avisa; XWayland antigo (sem a extensão) é "não sei"', async () => {
  const env = { XDG_SESSION_TYPE: 'wayland' }
  const old = await run(new FakeX(), { env })
  assert.match(old, /sessão: wayland; XWayland: não sei/)
  assert.match(old, /a sessão é Wayland e o notch só funciona em X11/)
  assert.match(await run(new FakeX(), { env: { XDG_SESSION_TYPE: '', WAYLAND_DISPLAY: 'wayland-0' } }), /sessão: não sei; XWayland: não sei/)
  assert.match(await run(new FakeX({ extensions: ['XWAYLAND'] }), { env }), /sessão: wayland; XWayland: sim/)
  assert.match(await run(new FakeX({ extensions: ['XWAYLAND'] }), { env: { XDG_SESSION_TYPE: '' } }), /sessão: não sei; XWayland: sim[\s\S]*o servidor X é o XWayland/)
})

test('ARM e dicas que faltam viram problemas', async () => {
  const out = await run(new FakeX({ hints: ['_NET_ACTIVE_WINDOW'] }).notch(), { arch: 'arm64' })
  assert.match(out, /só há pacote para x86_64 \(esta máquina é aarch64\)/)
  assert.match(out, /o WM não anuncia: _NET_CLIENT_LIST,/)
  assert.match(out, /o dock não mostra nem troca de app/)
  assert.match(out, /não reserva espaço/)
  assert.match(await run(new FakeX({ hints: null }).notch()), /o WM não anuncia: não sei/)
})

test('tempo esgotado: devolve o que já leu, avisa e fecha a conexão que chegar depois', async () => {
  const stuck = new FakeX()
  stuck.monitors = () => new Promise(() => {})
  const out = await run(stuck, { timeoutMs: 80 })
  assert.match(out, /WM: i3 \(i3\)/)
  assert.match(out, /telas: não sei/)
  assert.match(out, /a leitura passou de 3 s/)
  assert.equal(stuck.closed, 1)

  const late = new FakeX()
  let release = () => {}
  const waiting = new Promise((r) => { release = () => r(late) })
  assert.match(await run(null, { timeoutMs: 30, open: () => waiting }), /WM: não sei/)
  release()
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(late.closed, 1)
})

test('painéis: a nossa reserva não vira painel; no Cinnamon, se ela cobre o painel, a base é "não sei"', () => {
  const one = [{ x: 0, y: 0, width: 1920, height: 1080 }]
  const facts = (kind, workBottom, reserve, bottom = 0, monitors = one) => /** @type {any} */ ({
    wm: { kind, name: kind }, monitors, root: { width: 1920, height: 1080 }, workArea: { x: 0, y: 30, width: 1920, height: 1050 - workBottom },
    struts: { top: 0, bottom }, notch: [{ reserve }],
  })
  assert.deepEqual(panels(facts('xfce', 50, 50)), { top: 30, bottom: 0 })
  assert.deepEqual(panels(facts('xfce', 50, 50, 40)), { top: 30, bottom: 40 })
  assert.deepEqual(panels(facts('cinnamon', 50, 50)), { top: 30, bottom: null })
  assert.deepEqual(panels(facts('cinnamon', 60, 50)), { top: 30, bottom: 60 })
  // dois monitores: a área útil é da soma das telas, só as janelas de painel valem
  assert.deepEqual(panels(facts('xfce', 40, 0, 0, [...one, ...one])), { top: 0, bottom: 0 })
  assert.deepEqual(panels(facts('gnome', 40, 0, 0, [...one, ...one])), { top: null, bottom: null })
})

test('a dica de sessão X11 é igual no instalador e no notch.sh', () => {
  const body = (file) => /^dica_x11\(\) \{\n[\s\S]*?^\}$/m.exec(fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n'))?.[0]
  assert.ok(body('notch.sh'))
  assert.equal(body('notch.sh'), body('instalar-linux.sh'))
})
