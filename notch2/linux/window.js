// @ts-check
'use strict'
// Janela do notch no X11 (estratégia A: gerenciada pelo WM, mas que não pega o foco no clique).
//   - WM_HINTS.input=False: o WM não foca a janela quando se clica nela, o clique chega do mesmo jeito.
//   - Área clicável = SHAPE da janela (win.setShape): fora do retângulo do notch o clique cai na janela de baixo.
//   - i3: type 'notification' (já nasce flutuante) + comandos do IPC (sticky, sem borda, posição exata).
//   - Outros WMs (Cinnamon...): type 'dock' + visível em todas as áreas de trabalho.
//   - Sem compositor: janela opaca (a transparência só existe com compositor).
// Quem usa: main.js. Contas puras ficam em geometry.js; conversa com o X em wm/x11.js; i3 em wm/i3-ipc.js.

const geometry = require('./geometry')
const i3ipc = require('./wm/i3-ipc')

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms))
const TINY = [{ x: 0, y: 0, width: 1, height: 1 }]
const POINTER_MS = 150

/**
 * @typedef {object} WindowOptions
 * @property {typeof import('electron').BrowserWindow} BrowserWindow
 * @property {import('electron').Screen} screen
 * @property {import('./wm/x11').XConnection | null} conn conexão X (null = sem X: só testes)
 * @property {{ kind: 'i3' | 'cinnamon' | 'other', name: string | null }} wm
 * @property {boolean} compositor
 * @property {string} url
 * @property {string} preload
 * @property {string} opaqueCss CSS que tira brilho e sombra (só usado sem compositor)
 * @property {(message: string) => void} log
 * @property {number} zoom
 * @property {number} offsetY
 * @property {string | null} [i3Socket]
 * @property {() => void} [onPointerOutside] o cursor saiu da área clicável com o painel aberto
 */

/** @param {WindowOptions} o */
function createNotchWindow(o) {
  const { BrowserWindow, screen, conn, wm, compositor, log } = o
  let zoom = o.zoom
  let size = geometry.windowSize(zoom)
  let rects = TINY
  let panelOpen = false
  let keyboardOn = false
  /** última janela ativa que não é a nossa (para quem devolver o foco) @type {number | null} */
  let lastActive = null
  /** @type {NodeJS.Timeout | null} */
  let pointerTimer = null
  let inside = true
  let managed = false

  const display = screen.getPrimaryDisplay()
  const pos = geometry.windowPosition(display.bounds, size, { offsetY: o.offsetY })

  const win = new BrowserWindow({
    width: size.width,
    height: size.height,
    x: pos.x,
    y: pos.y,
    show: false,
    frame: false,
    transparent: compositor,
    backgroundColor: compositor ? '#00000000' : '#000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    type: wm.kind === 'i3' ? 'notification' : 'dock',
    title: 'Notch 2.0',
    webPreferences: { preload: o.preload, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  })
  win.removeMenu()
  // A cada carga da página (inclui Recarregar): zoom do tamanho P/M/G e, sem compositor, o CSS que tira brilho e sombra
  win.webContents.on('did-finish-load', () => {
    win.webContents.setZoomFactor(zoom)
    if (!compositor && o.opaqueCss) win.webContents.insertCSS(o.opaqueCss).catch((e) => log(`opaque.css: ${e}`))
  })
  const xid = win.getNativeWindowHandle().readUInt32LE(0)

  /** Comando do i3 para a nossa janela (repete até o i3 enxergá-la: ele só conhece a janela depois de mapeada) */
  async function i3Command(command, tries = 60) {
    if (!o.i3Socket) return false
    for (let i = 0; i < tries; i++) {
      try {
        const reply = await i3ipc.runCommand(o.i3Socket, `[id=${xid}] ${command}`)
        if (reply.length && reply.every((r) => r.success)) return true
      } catch (e) {
        log(`i3: ${e instanceof Error ? e.message : e}`)
        return false
      }
      await sleep(50)
    }
    log(`i3: janela ${xid} não apareceu para o comando "${command}"`)
    return false
  }

  function currentPosition(dx = 0) {
    return geometry.windowPosition(screen.getPrimaryDisplay().bounds, size, { dx, offsetY: o.offsetY })
  }

  /** Põe a janela no lugar (topo da tela principal) */
  async function place() {
    const p = currentPosition()
    if (wm.kind === 'i3' && o.i3Socket) {
      const phys = screen.dipToScreenPoint({ x: p.x, y: p.y })
      await i3Command(`move absolute position ${phys.x} ${phys.y}`)
    } else {
      win.setPosition(p.x, p.y)
    }
  }

  async function show() {
    if (conn) await conn.setInputHint(xid, false).catch((e) => log(`WM_HINTS: ${e}`))
    win.setShape(TINY)
    win.showInactive()
    if (wm.kind === 'i3') {
      // sticky = aparece em todas as áreas de trabalho; border none = sem barra de título e sem moldura
      const ok = await i3Command('sticky enable, border none')
      if (!ok) log('i3: não consegui aplicar sticky/border none')
      await place()
    } else {
      win.setVisibleOnAllWorkspaces(true)
    }
    managed = true
    if (conn) await watchFocus(conn)
    log(`janela ${xid} (0x${xid.toString(16)}) mapeada em ${wm.name || 'sem WM'}, ${compositor ? 'transparente' : 'opaca'}`)
  }

  /**
   * O i3 foca a janela clicada mesmo com WM_HINTS.input=False (o Chromium não anuncia WM_TAKE_FOCUS). Por isso a guarda:
   * se a nossa janela ficar ativa sem o modo teclado, devolve o foco à última janela ativa de outro app.
   * @param {import('./wm/x11').XConnection} x
   */
  async function watchFocus(x) {
    const activeAtom = await x.atom('_NET_ACTIVE_WINDOW')
    const [first] = await x.getCardinals(x.root, '_NET_ACTIVE_WINDOW')
    if (first && first !== xid) lastActive = first
    x.watchRoot(async (ev) => {
      if (ev.atom !== activeAtom) return
      const [active] = await x.getCardinals(x.root, '_NET_ACTIVE_WINDOW')
      if (!active) return
      if (active !== xid) { lastActive = active; return }
      if (!keyboardOn) await giveFocusBack()
    })
  }

  async function giveFocusBack() {
    if (!conn || !lastActive) return
    await conn.sendToRoot(lastActive, '_NET_ACTIVE_WINDOW', [2, 0, xid]).catch((e) => log(`devolver foco: ${e}`))
  }

  /** Recorta a janela ao retângulo do notch (e dos extras, se vierem) @param {{ x: number, y: number, w: number, h: number, rects?: any[] }} bounds */
  function setBounds(bounds) {
    rects = geometry.shapeRects(bounds, zoom, size, !compositor)
    win.setShape(rects)
  }

  /** Tamanho P/M/G: muda o zoom da página e o tamanho da janela, mantendo o recorte coerente */
  async function setZoom(newZoom) {
    if (Math.abs(newZoom - zoom) < 0.001) return
    zoom = newZoom
    size = geometry.windowSize(zoom)
    win.webContents.setZoomFactor(zoom)
    win.setResizable(true)
    win.setSize(size.width, size.height)
    win.setResizable(false)
    if (managed) await place()
  }

  /** Painel aberto: confere o cursor a cada 150 ms (o Chromium não avisa que o mouse saiu quando o clique é recortado pelo SHAPE) */
  function setPanelOpen(open) {
    panelOpen = open
    if (pointerTimer) { clearInterval(pointerTimer); pointerTimer = null }
    if (open) {
      inside = true
      pointerTimer = setInterval(() => {
        const b = win.getBounds()
        const now = geometry.insideShape(screen.getCursorScreenPoint(), { x: b.x, y: b.y }, rects)
        if (inside && !now && o.onPointerOutside) o.onPointerOutside()
        inside = now
      }, POINTER_MS)
    } else {
      setKeyboard(false)
    }
  }

  /**
   * Modo teclado: a janela passa a aceitar foco (WM_HINTS.input=True) e vem para frente; ao desligar, devolve o foco ao app de antes.
   * Em X11 não dá para trocar override-redirect depois, por isso a janela é gerenciada desde o começo.
   */
  async function setKeyboard(on) {
    if (on === keyboardOn || !conn) return
    keyboardOn = on
    try {
      if (on) {
        await conn.setInputHint(xid, true)
        await conn.sendToRoot(xid, '_NET_ACTIVE_WINDOW', [2, 0, 0])
        win.focus()
        win.webContents.focus()
      } else {
        await conn.setInputHint(xid, false)
        await giveFocusBack()
        inside = true
      }
    } catch (e) { log(`teclado: ${e}`) }
  }

  function destroy() {
    if (pointerTimer) clearInterval(pointerTimer)
    if (!win.isDestroyed()) win.destroy()
  }

  return {
    win, xid, show, setBounds, setZoom, setPanelOpen, setKeyboard, place, destroy,
    get zoom() { return zoom },
    get rects() { return rects },
    get keyboardOn() { return keyboardOn },
    get panelOpen() { return panelOpen },
  }
}

module.exports = { createNotchWindow }
