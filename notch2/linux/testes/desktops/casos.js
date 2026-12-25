'use strict'
// Bateria dos desktops: abre o notch de verdade (Electron) no WM que o entrada.sh subiu e faz as conferências do regras.js.
//   node casos.js <wm> <rodada>      (só pelo entrada.sh, que prepara o X, o D-Bus e as pastas temporárias)
// A interface é comandada pela porta de depuração (cdp.js) com window.notchHost.send; o estado das janelas vem do wm/x11.js do projeto;
// mouse e teclado pelo xdotool. Cada caso abre um notch novo com config.json próprio: um que falhe não atrapalha o seguinte.
// Janela de teste = xterm, que grava num arquivo os cliques e as teclas que recebe (terminal.sh).

const fs = require('node:fs')
const path = require('node:path')
const { spawn, execFile } = require('node:child_process')
const { XConnection } = require('../../wm/x11')
const { detectWm, hasCompositor, waitCompositor } = require('../../wm/detect')
const i3ipc = require('../../wm/i3-ipc')
const { connectPage } = require('./cdp')
const rules = require('./regras')

const LINUX = path.resolve(__dirname, '..', '..')
const TEMP = process.env.NOTCH_TEMP || ''
const OUT = process.env.NOTCH_SAIDA || ''
const PORT = 9300 + Number((process.env.DISPLAY || ':99').slice(1)) // uma porta por display: duas rodadas ao mesmo tempo não se misturam
const START_MS = 30000 // o notch abrir (o Electron com OpenGL por software demora)
const WAIT_MS = 4000 // o WM reagir a um pedido
const SETTLE_MS = 700 // a animação da interface e as rajadas de eventos do WM
const TOTAL_MS = 8 * 60 * 1000 // a rodada inteira; passou disso, algo travou
const PANEL = 40 // altura do painel de mentira
const DOCK_RESERVE = 50 // 40 do dock + 6 da borda + 4 de folga (reserve.js), no tamanho M
const VIEWABLE = 2 // map-state do X: a janela e todas as de cima dela estão mapeadas
const ALL_DESKTOPS = 0xffffffff
// Números fixos do protocolo para os tipos de propriedade
const ATOM_ID = { ATOM: 4, CARDINAL: 6, STRING: 31, WM_SIZE_HINTS: 41 }

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms))

/** Repete `check` até ele devolver algo verdadeiro; no fim do prazo devolve o último valor */
async function until(check, ms = WAIT_MS, step = 100) {
  const deadline = Date.now() + ms
  for (;;) {
    const value = await check()
    if (value || Date.now() > deadline) return value
    await sleep(step)
  }
}

/** Roda um programa curto e devolve a saída (erro ou 10 s = rejeita) @param {string} file @param {string[]} args @param {NodeJS.ProcessEnv} [env] */
const run = (file, args, env = process.env) => new Promise((resolve, reject) => {
  execFile(file, args, { timeout: 10000, env, maxBuffer: 1 << 22 }, (err, stdout) => (err ? reject(err) : resolve(String(stdout))))
})
const xdo = (/** @type {(string | number)[]} */ ...args) => run('xdotool', args.map(String))

const WM = process.argv[2]
const ROUND = process.argv[3]
/** @type {XConnection} */ let conn
/** @type {{ kind: string, name: string | null }} */ let wm = { kind: 'other', name: null }
/** @type {any} */ let shape = null
/** @type {{ width: number, height: number }} */ let screen = { width: 0, height: 0 }
/** @type {string | null} */ let i3Socket = null

// ---------- Janelas pelo X ----------

const isI3 = () => WM === 'i3'
const activeWindow = async () => (await conn.getCardinals(conn.root, '_NET_ACTIVE_WINDOW'))[0] || 0
const attributes = (/** @type {number} */ win) => new Promise((resolve) => conn.X.GetWindowAttributes(win, (/** @type {any} */ e, /** @type {any} */ a) => resolve(e ? null : a)))
const isMapped = async (/** @type {number} */ win) => { const a = await attributes(win); return Boolean(a) && a.mapState === VIEWABLE }
const depthOf = (/** @type {number} */ win) => new Promise((resolve) => conn.X.GetGeometry(win, (/** @type {any} */ e, /** @type {any} */ g) => resolve(e ? 0 : g.depth)))

/** A janela tem o estado _NET_WM_STATE_<nome>? */
async function hasState(win, name) {
  return (await conn.getCardinals(win, '_NET_WM_STATE')).includes(await conn.atom(`_NET_WM_STATE_${name}`))
}

/** Liga (1) ou desliga (0) estados da janela pelo WM */
async function setState(win, on, a, b) {
  await conn.sendToRoot(win, '_NET_WM_STATE', [on ? 1 : 0, await conn.atom(`_NET_WM_STATE_${a}`), b ? await conn.atom(`_NET_WM_STATE_${b}`) : 0, 2])
}

/** Janela da lista do WM com esta classe (WM_CLASS) e, se pedido, este título exato (senão "Notch" casaria com "Notch Dock") */
async function findWindow(cls, title = '') {
  for (const id of await conn.getCardinals(conn.root, '_NET_CLIENT_LIST')) {
    const p = await conn.getProperty(id, 'WM_CLASS')
    if (!p || !p.data.toString('utf8').split('\0').includes(cls)) continue
    if (!title || String(await conn.getText(id, '_NET_WM_NAME')) === title) return id
  }
  return 0
}

/** Base da janela na tela, com a moldura do WM */
async function bottomOf(win) {
  const g = await conn.geometry(win)
  const extents = await conn.getCardinals(win, '_NET_FRAME_EXTENTS')
  return g ? g.y + g.height + (extents[3] || 0) : -1
}

async function activate(win) {
  await conn.sendToRoot(win, '_NET_ACTIVE_WINDOW', [2, 0, 0])
  return until(async () => (await activeWindow()) === win)
}

/** Vai para a área de trabalho (0 = primeira) */
async function goToDesktop(index) {
  if (isI3()) await i3ipc.runCommand(/** @type {string} */ (i3Socket), `workspace number ${index + 1}`)
  else {
    const [count] = await conn.getCardinals(conn.root, '_NET_NUMBER_OF_DESKTOPS')
    if ((count || 1) < 2) { await conn.sendToRoot(conn.root, '_NET_NUMBER_OF_DESKTOPS', [2]); await sleep(300) }
    await conn.sendToRoot(conn.root, '_NET_CURRENT_DESKTOP', [index, 0])
  }
  const ok = await until(async () => (await conn.getCardinals(conn.root, '_NET_CURRENT_DESKTOP'))[0] === index)
  if (!ok) throw new Error(`o WM não foi para a área de trabalho ${index + 1}`)
  await sleep(SETTLE_MS)
}

/** Captura da tela em <saída>/<wm>-<rodada>-<nome>.png; sem programa de captura só avisa */
async function screenshot(name) {
  const file = path.join(OUT, `${WM}-${ROUND}-${name}.png`)
  for (const [exe, args] of /** @type {[string, string[]][]} */ ([['scrot', ['-o', file]], ['import', ['-window', 'root', file]]])) {
    try { await run(exe, args); return } catch { /* tenta o próximo */ }
  }
  console.log(`  aviso: sem captura de tela (${name})`)
}

// ---------- Programas que cada caso abre (encerrados no fim do caso) ----------

/** @type {(() => Promise<unknown> | void)[]} */ let cleanups = []

/** Encerra um processo nosso e espera ele sair (SIGKILL depois de `ms`) @param {import('node:child_process').ChildProcess} child */
async function stopProcess(child, ms = 6000) {
  const gone = () => child.exitCode !== null || child.signalCode !== null
  if (gone() || !child.pid) return
  child.kill('SIGTERM')
  if (await until(gone, ms, 50)) return
  child.kill('SIGKILL')
  await until(gone, 2000, 50)
}

let terminalCount = 0

/** Abre um xterm e espera a janela dele. `read()` = o que ele recebeu até agora @param {{ maximized?: boolean }} [o] */
async function openTerminal({ maximized = false } = {}) {
  const cls = `Janela${++terminalCount}`
  const file = path.join(TEMP, `${cls}.txt`)
  fs.writeFileSync(file, '')
  const child = spawn('xterm', ['-class', cls, '-title', cls, '-e', 'sh', path.join(__dirname, 'terminal.sh'), file], { stdio: 'ignore' })
  child.on('error', () => {})
  cleanups.push(() => stopProcess(child, 2000))
  const win = await until(() => findWindow(cls), 10000)
  if (!win) throw new Error('o xterm não abriu')
  if (!(await activate(win))) throw new Error('o xterm não ficou ativo')
  const term = { win, cls, child, read: () => fs.readFileSync(file, 'latin1') }
  // o i3 já põe a janela sozinha na tela inteira e ignora o maximizar
  if (maximized && !isI3()) {
    await setState(win, true, 'MAXIMIZED_VERT', 'MAXIMIZED_HORZ')
    if (!(await until(() => hasState(win, 'MAXIMIZED_VERT')))) throw new Error('o WM não maximizou o xterm')
  }
  await sleep(SETTLE_MS)
  return term
}

/** Painel de mentira: janela do tipo dock com strut, como a barra de um desktop @param {'topo' | 'base'} side */
async function openPanel(side) {
  const { rect, strut } = rules.panelSpec(side, PANEL, screen)
  const id = conn.X.AllocID()
  conn.X.CreateWindow(id, conn.root, rect.x, rect.y, rect.width, rect.height, 0, 0, 1 /* InputOutput */, 0, { backgroundPixel: 0x884422 })
  await conn.setProperty32(id, '_NET_WM_WINDOW_TYPE', ATOM_ID.ATOM, [await conn.atom('_NET_WM_WINDOW_TYPE_DOCK')])
  await conn.setProperty32(id, '_NET_WM_STRUT', ATOM_ID.CARDINAL, strut.slice(0, 4))
  await conn.setProperty32(id, '_NET_WM_STRUT_PARTIAL', ATOM_ID.CARDINAL, strut)
  await conn.setProperty32(id, '_NET_WM_DESKTOP', ATOM_ID.CARDINAL, [ALL_DESKTOPS])
  // posição e tamanho pedidos por quem criou (USPosition | USSize | PPosition | PSize): o WM não escolhe outro lugar
  await conn.setProperty32(id, 'WM_NORMAL_HINTS', ATOM_ID.WM_SIZE_HINTS, [15, rect.x, rect.y, rect.width, rect.height, ...Array(13).fill(0)])
  conn.X.ChangeProperty(0, id, await conn.atom('WM_CLASS'), ATOM_ID.STRING, 8, Buffer.from('painel\0Painel\0'))
  conn.map(id)
  cleanups.push(async () => { conn.destroy(id); await sleep(300) })
  if (!(await until(() => isMapped(id)))) throw new Error('o painel de mentira não apareceu')
  await sleep(SETTLE_MS)
  return /** @type {rules.Rect} */ (await conn.geometry(id))
}

/** Ajustes do notch na bateria: painel só no clique (o mouse passa por cima sem abrir) e sem os módulos que leem o sistema */
const settingsFor = (/** @type {'notch' | 'dock'} */ layout) => ({
  size: 'M', layout, openPanel: 'click', variant: { notch: 'strip', dock: 'full' },
  dock: { openApps: true, reserve: true, status: false },
  modules: { claude: false, media: false, accessories: false, agents: false, usage: false, queue: false, chat: false },
})

/** Abre o notch com pasta de dados nova e espera a janela e a interface @param {{ layout?: 'notch' | 'dock' }} [o] */
async function openNotch({ layout = 'notch' } = {}) {
  const data = fs.mkdtempSync(path.join(TEMP, 'dados-'))
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ notch: settingsFor(layout) }))
  const logFile = path.join(data, 'notch-linux.log')
  const env = { ...process.env, NOTCH_DATA_DIR: data, NOTCH_CLAUDE_SETTINGS: path.join(data, 'settings.json'), NOTCH_CLAUDE_JSON: path.join(data, 'claude.json') }
  const flags = ['--ozone-platform=x11', `--remote-debugging-port=${PORT}`, ...(process.env.NOTCH_SEM_SANDBOX === '1' ? ['--no-sandbox'] : [])]
  const output = fs.openSync(path.join(OUT, `${WM}-${ROUND}-electron.log`), 'a')
  const child = spawn(path.join(LINUX, 'node_modules', 'electron', 'dist', 'electron'), [...flags, LINUX], { env, stdio: ['ignore', output, output] })
  fs.closeSync(output)
  child.on('error', () => {})
  const readLog = () => { try { return fs.readFileSync(logFile, 'utf8') } catch { return '' } }
  let closed = false
  async function close() {
    if (closed) return
    closed = true
    page.close()
    await stopProcess(child)
    fs.appendFileSync(path.join(OUT, `${WM}-${ROUND}-notch.log`), `${readLog()}\n`)
  }
  /** @type {{ evaluate: (e: string) => Promise<any>, close: () => void }} */
  let page = { evaluate: async () => null, close: () => {} }
  cleanups.push(close)

  page = await connectPage(PORT, START_MS)
  const win = await until(() => findWindow('notch-linux', 'Notch'), START_MS)
  if (!win) throw new Error(`a janela do notch não apareceu. Log: ${readLog().split('\n').slice(-6).join(' | ')}`)
  if (!(await until(() => page.evaluate('Boolean(window.notchHost && document.querySelector(".notch"))'), START_MS))) throw new Error('a interface do notch não carregou')
  // conta o que chega do mouse na página e guarda a última mensagem de cada tipo que o host manda
  await page.evaluate(`(() => {
    const t = (window.__teste = { mousemove: 0, mousedown: 0, messages: {} })
    for (const type of ['mousemove', 'mousedown']) window.addEventListener(type, () => { t[type]++ }, true)
    window.notchHost.subscribe((m) => { t.messages[m.type] = m })
  })()`)
  await sleep(SETTLE_MS)

  /** Recorte da janela (área clicável) em pixels da tela @returns {Promise<rules.Rect[]>} */
  async function rects() {
    const g = await conn.geometry(win)
    if (!g) return []
    const r = await new Promise((resolve) => shape.GetRectangles(win, shape.Kind.Bounding, (/** @type {any} */ e, /** @type {any} */ v) => resolve(e ? [] : v.rectangles)))
    return r.map((/** @type {number[]} */ [x, y, width, height]) => ({ x: g.x + x, y: g.y + y, width, height }))
  }
  /** Parte desenhada na tela: o recorte menos a folga até a borda (6 px no dock) e a margem do brilho (30 px, só embaixo no notch) */
  async function visible(/** @type {'notch' | 'dock'} */ mode) {
    const box = rules.boxOf(await rects())
    return mode === 'dock' ? { ...box, height: box.height - 6 } : { ...box, height: Math.min(box.height, 34) }
  }
  /** Um ponto dentro do notch (perto do topo) ou do dock */
  async function point(/** @type {'notch' | 'dock'} */ mode) {
    const v = await visible(mode)
    return { x: Math.round(v.x + v.width / 2), y: Math.round(mode === 'dock' ? v.y + v.height - 20 : v.y + 12) }
  }
  const counter = (/** @type {string} */ type) => page.evaluate(`window.__teste.${type}`)
  /** O mouse nesse ponto chega à página? É a prova de que nada está por cima do notch */
  async function reachable(/** @type {{ x: number, y: number }} */ p) {
    await xdo('mousemove', p.x - 4, p.y)
    const before = await counter('mousemove')
    await xdo('mousemove', p.x, p.y)
    return Boolean(await until(async () => (await counter('mousemove')) > before, 1500))
  }
  return {
    win, child, data, close, rects, visible, point, counter, reachable, readLog,
    evaluate: (/** @type {string} */ e) => page.evaluate(e),
    /** interface -> host, pelo mesmo caminho da interface de verdade */
    send: (/** @type {object} */ m) => page.evaluate(`window.notchHost.send(${JSON.stringify(m)})`),
    message: (/** @type {string} */ type) => page.evaluate(`window.__teste.messages[${JSON.stringify(type)}] || null`),
  }
}

/** Tira o mouse de cima do notch e do dock (meio da tela) */
const parkMouse = async () => { await xdo('mousemove', 300, 620); await sleep(300) }

// ---------- Casos ----------

/** @typedef {(id: string, ok: unknown, detail?: string) => void} Report */
/** @type {Record<number, (report: Report) => Promise<void>>} */
const CASES = {
  async 1(report) {
    await xdo('mousemove', screen.width / 2, 12) // antes de abrir: o notch nasce embaixo do mouse
    const n = await openNotch()
    report('1.mapeada', await isMapped(n.win))
    const type = isI3() ? 'NOTIFICATION' : 'DOCK'
    report('1.tipo', (await conn.getCardinals(n.win, '_NET_WM_WINDOW_TYPE'))[0] === await conn.atom(`_NET_WM_WINDOW_TYPE_${type}`), `esperado ${type}`)
    const g = await conn.geometry(n.win)
    report('1.lugar', g && g.y === 0 && Math.abs(g.x + g.width / 2 - screen.width / 2) <= 1, JSON.stringify(g))
    const { height } = rules.boxOf(await n.rects())
    report('1.fechado', height < 100, `área clicável com ${height} px de altura`) // fechado 64 com a margem do brilho; painel 340
    await parkMouse()
  },

  async 2(report) {
    const n = await openNotch()
    const t = await openTerminal({ maximized: true })
    await xdo('mousemove', 300, 620, 'click', 1) // clicar traz o xterm para a frente
    await sleep(SETTLE_MS)
    const p = await n.point('notch')
    const g = await conn.geometry(t.win)
    if (!g || !rules.intersects(g, { x: p.x, y: p.y - 12, width: 1, height: 40 })) throw new Error(`o xterm não ficou embaixo do notch: ${JSON.stringify(g)}`)
    report('2.por-cima', await n.reachable(p), `ponto ${p.x},${p.y}`)
    await parkMouse()
    await screenshot('notch')
  },

  async 3(report) {
    const n = await openNotch()
    const t = await openTerminal({ maximized: true })
    const p = await n.point('notch')
    const downs = await n.counter('mousedown')
    // Primeiro o recorte, com o painel ainda fechado: dentro da janela de 900x420 do notch, fora do que ele desenha
    const g = /** @type {rules.Rect} */ (await conn.geometry(n.win))
    const outside = { x: g.x + 40, y: g.y + 300 }
    const clicks = rules.terminalClicks(t.read())
    await xdo('mousemove', outside.x, outside.y, 'click', 1)
    const arrived = await until(() => rules.terminalClicks(t.read()) > clicks, 2000)
    report('3.recorte', arrived && (await n.counter('mousedown')) === downs, `xterm recebeu: ${arrived ? 'sim' : 'não'}`)

    if (!(await activate(t.win))) throw new Error('o xterm não ficou ativo')
    await xdo('mousemove', p.x, p.y, 'click', 1)
    if (!(await until(async () => (await n.counter('mousedown')) > downs, 2000))) throw new Error('o clique não chegou ao notch')
    await sleep(1000) // o i3 foca no clique e a guarda do window.js devolve: vale o estado final
    const now = await activeWindow()
    report('3.foco', now === t.win, now === n.win ? 'o notch ficou ativo' : `ativa 0x${now.toString(16)}`)
  },

  async 4(report) {
    const n = await openNotch()
    const t = await openTerminal({ maximized: true })
    const before = rules.terminalText(t.read())
    // campo de teste na própria página: o que se confere é o teclado do host, não uma tela da interface
    await n.evaluate(`(() => {
      const i = Object.assign(document.createElement('input'), { id: 'campo-teste' })
      i.style.cssText = 'position:fixed;left:450px;top:4px;width:60px;z-index:9999'
      document.body.append(i); i.focus()
    })()`)
    await n.send({ type: 'keyboard', on: true })
    await until(async () => (await activeWindow()) === n.win)
    await sleep(300)
    await n.evaluate('document.getElementById("campo-teste").focus()')
    await xdo('type', '--delay', 40, 'notch')
    await sleep(300)
    const typed = await n.evaluate('document.getElementById("campo-teste").value')
    const leaked = rules.terminalText(t.read()).slice(before.length)
    report('4.digita', typed === 'notch' && leaked === '', `notch: "${typed}"; xterm: "${leaked}"`)
    await n.send({ type: 'keyboard', on: false })
    report('4.foco-volta', await until(async () => (await activeWindow()) === t.win))
  },

  async 5(report) {
    let n = await openNotch()
    const t = await openTerminal({ maximized: true })
    const full = await bottomOf(t.win)
    const limit = screen.height - DOCK_RESERVE
    const backTo = () => until(async () => (await bottomOf(t.win)) === full, WAIT_MS + 2000)
    const above = () => until(async () => (await bottomOf(t.win)) <= limit, WAIT_MS + 2000)

    await n.send({ type: 'notchConfigSave', ...settingsFor('dock') })
    const ok = await above()
    report('5.reserva', ok, `base da janela: ${full} -> ${await bottomOf(t.win)}, limite ${limit}`)
    await sleep(1200) // o notch se reposiciona 0,8 s depois de reservar
    await parkMouse()
    await screenshot('dock')
    await n.send({ type: 'notchConfigSave', ...settingsFor('notch') })
    report('5.sair', ok && await backTo(), ok ? `base: ${await bottomOf(t.win)}, antes ${full}` : 'a reserva não funcionou')
    await n.close()

    n = await openNotch({ layout: 'dock' })
    const again = await above()
    await n.close()
    report('5.fechar', again && await backTo(), again ? `base: ${await bottomOf(t.win)}, antes ${full}` : 'a reserva não funcionou')
  },

  async 6(report) {
    const n = await openNotch()
    const t = await openTerminal()
    const onScreen = async () => (await isMapped(n.win)) && n.reachable(await n.point('notch'))
    const visitOther = async (/** @type {string} */ id) => {
      await goToDesktop(1)
      report(id, await onScreen())
      await parkMouse()
      await goToDesktop(0)
    }
    await visitOther('6.area-antes')
    if (!(await activate(t.win))) throw new Error('o xterm não ficou ativo')
    await setState(t.win, true, 'FULLSCREEN')
    if (!(await until(() => hasState(t.win, 'FULLSCREEN')))) throw new Error('o WM não pôs o xterm em tela cheia')
    const hidden = await until(async () => !(await isMapped(n.win)))
    report('6.esconde', hidden)
    await setState(t.win, false, 'FULLSCREEN')
    report('6.volta', hidden && await until(() => isMapped(n.win)), hidden ? '' : 'não chegou a sumir')
    await sleep(SETTLE_MS)
    await visitOther('6.area-depois')
  },

  async 7(report) {
    const n = await openNotch({ layout: 'dock' })
    const a = await openTerminal()
    const b = await openTerminal()
    await n.send({ type: 'dockWatch', on: true }) // o host relê e manda a lista inteira
    const listed = async () => {
      const dock = await n.message('dock')
      const ids = dock ? dock.apps.flatMap((/** @type {any} */ app) => app.windows.map((/** @type {any} */ w) => Number(w.id))) : []
      return ids.includes(a.win) && ids.includes(b.win)
    }
    const ok = await until(listed)
    report('7.lista', ok)
    if (!ok) throw new Error('sem as janelas na lista o dock não age')
    const act = (/** @type {number} */ id, /** @type {string} */ action) => n.send({ type: 'dockWindow', id: String(id), action })
    await act(a.win, 'focus')
    report('7.foca', await until(async () => (await activeWindow()) === a.win))
    await act(a.win, 'minimize')
    report('7.minimiza', await until(() => hasState(a.win, 'HIDDEN')))
    await act(b.win, 'close')
    report('7.fecha', await until(async () => (await attributes(b.win)) === null))
  },

  async 8(report) {
    const top = await openPanel('topo')
    let n = await openNotch()
    const p = await n.point('notch')
    await n.reachable(p) // passa o mouse e sai: há WM que rebaixa a janela nessa hora
    await parkMouse()
    const v = await n.visible('notch')
    report('8.topo-clicavel', await n.reachable(p), `ponto ${p.x},${p.y}`)
    report('8.topo-nao-cobre', !rules.intersects(v, top), `notch começa em ${v.y}, painel vai até ${top.y + top.height}`)
    await parkMouse()
    await screenshot('painel-topo')
    await runCleanups()

    const base = await openPanel('base')
    n = await openNotch({ layout: 'dock' })
    const t = await openTerminal({ maximized: true })
    await sleep(1200)
    const d = await n.point('dock')
    await n.reachable(d)
    await parkMouse()
    const vd = await n.visible('dock')
    report('8.base-clicavel', await n.reachable(d), `ponto ${d.x},${d.y}`)
    report('8.base-nao-cobre', !rules.intersects(vd, base), `dock vai até ${vd.y + vd.height}, painel começa em ${base.y}`)
    const bottom = await bottomOf(t.win)
    report('8.base-janela', bottom <= vd.y && bottom <= base.y, `janela vai até ${bottom}, dock começa em ${vd.y}`)
    await parkMouse()
    await screenshot('painel-base')
  },

  async 9(report) {
    const n = await openNotch()
    const real = await hasCompositor(conn)
    const seen = /compositor: (sim|não)/.exec(n.readLog())
    const wanted = ROUND === 'nativo' ? real : ROUND === 'picom'
    report('9.compositor', real === wanted && Boolean(seen) && (seen?.[1] === 'sim') === real, `no X: ${real ? 'sim' : 'não'}; no notch: ${seen ? seen[1] : '?'}`)
    const depth = await depthOf(n.win)
    report('9.janela', (depth === 32) === real, `${depth} bits`)
  },

  async 10(report) {
    let failed = ''
    const openPlank = () => {
      const p = spawn('plank', [], { stdio: 'ignore' })
      p.on('error', (e) => { failed = e.message })
      cleanups.push(() => stopProcess(p, 2000))
      return p
    }
    const child = openPlank()
    const plank = await until(async () => failed || Number((await xdo('search', '--onlyvisible', '--class', 'plank').catch(() => '')).split('\n')[0]), 10000)
    if (failed || !plank) throw new Error(`o Plank não abriu ${failed}`)
    const n = await openNotch({ layout: 'dock' })
    await sleep(1500)
    report('10.vivo', child.exitCode === null && child.signalCode === null && await isMapped(Number(plank)))
    await screenshot('plank')
    const text = await run(process.execPath, [path.join(LINUX, 'diagnostico.js')], { ...process.env, NOTCH_DATA_DIR: n.data })
    report('10.detectado', rules.reportsPlank(text))
    if (isI3()) return // lá o notch não olha os painéis (esperado.json)
    const notice = (/** @type {string | null} */ dock) => until(async () => { const m = await n.message('linuxDesktop'); return Boolean(m) && m.otherDock === dock }, 10000)
    await stopProcess(child, 2000)
    report('10.aviso-fecha', await notice(null))
    openPlank()
    report('10.aviso-abre', await notice('plank'))
  },
}

/** Fecha tudo o que o caso abriu, do último para o primeiro */
async function runCleanups() {
  for (const stop of cleanups.reverse()) await Promise.resolve().then(stop).catch((e) => console.log(`  aviso ao fechar: ${e.message}`))
  cleanups = []
}

/** @param {number} number @returns {Promise<{ id: string, ok: boolean, detail?: string, skipped?: boolean }[]>} */
async function runCase(number) {
  /** @type {{ id: string, ok: boolean, detail?: string, skipped?: boolean }[]} */ const results = []
  let problem = ''
  try {
    await CASES[number]((id, ok, detail) => { results.push({ id, ok: Boolean(ok), detail }) })
  } catch (e) {
    problem = e instanceof Error ? e.message : String(e)
    await screenshot(`caso${number}-erro`)
  }
  await runCleanups()
  if (!isI3()) await conn.sendToRoot(conn.root, '_NET_CURRENT_DESKTOP', [0, 0])
  // conferência que o caso não chegou a fazer é falha, com o motivo
  for (const id of rules.checksOf(number)) if (!results.some((r) => r.id === id)) results.push({ id, ok: false, skipped: true, detail: `não chegou a conferir: ${problem || 'caso interrompido'}` })
  return results
}

async function main() {
  if (!rules.ROUNDS[WM] || !rules.ROUNDS[WM].includes(ROUND) || !TEMP || !OUT) { console.error('casos.js: rode pelo entrada.sh'); return 2 }
  const numbers = rules.parseCases(process.env.NOTCH_CASOS)
  const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'esperado.json'), 'utf8'))
  conn = await XConnection.open()
  wm = await detectWm(conn, { timeoutMs: 20000 })
  if (!wm.name) { console.error(`${WM}: o gerenciador de janelas não subiu em 20 s`); return 2 }
  if (ROUND === 'picom' && !(await until(() => hasCompositor(conn), 10000))) { console.error(`${WM}: o picom não subiu em 10 s`); return 2 }
  shape = await new Promise((resolve, reject) => conn.X.require('shape', (/** @type {any} */ e, /** @type {any} */ ext) => (e ? reject(e) : resolve(ext))))
  screen = /** @type {any} */ (await conn.geometry(conn.root))
  if (isI3()) i3Socket = await i3ipc.socketPath({ rootProperty: () => conn.getText(conn.root, 'I3_SOCKET_PATH') })
  console.log(`== ${WM}, rodada ${ROUND}: ${wm.name}, compositor ${(await waitCompositor(conn, wm.kind)) ? 'sim' : 'não'}, tela ${screen.width}x${screen.height}`)

  const judged = []
  for (const number of numbers) {
    const some = rules.judge(await runCase(number), expected, WM, ROUND)
    for (const j of some) console.log(rules.line(j))
    judged.push(...some)
  }
  console.log(`== ${WM}, rodada ${ROUND}: ${rules.summary(judged)}`)
  return rules.exitCode(judged)
}

setTimeout(() => { console.error(`casos.js: passou de ${TOTAL_MS / 60000} minutos, desistindo`); process.exit(2) }, TOTAL_MS).unref()
main().then((code) => process.exit(code), async (e) => {
  console.error(`casos.js: ${e instanceof Error ? e.stack : e}`)
  await runCleanups()
  process.exit(2)
})
