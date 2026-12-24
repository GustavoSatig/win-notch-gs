// @ts-check
'use strict'
// Janela do notch no X11 (estratégia A: gerenciada pelo WM, mas que não pega o foco no clique).
//   - WM_HINTS.input=False: o WM não foca a janela quando se clica nela, o clique chega do mesmo jeito.
//   - Área clicável = SHAPE da janela (win.setShape): fora do retângulo do notch o clique cai na janela de baixo.
//   - i3: type 'notification' (já nasce flutuante) + comandos do IPC (sticky, sem borda, posição exata).
//   - Outros WMs (Cinnamon...): type 'dock' + visível em todas as áreas de trabalho.
//   - Sem compositor: janela opaca (a transparência só existe com compositor).
//   - Lugar da janela: placement.js decide (topo, ilha, base no Modo Dock) e chama moveTo; tela cheia: setHidden (fullscreen.js).
//   - Modo "Os dois": a segunda janela (a do dock, nome 'dock') nasce do window.open da página (dock-window.js) e passa pela MESMA função
//     (`existing`): cada janela guarda o seu recorte, o seu escondido e o seu teclado; a guarda de foco conhece as duas como nossas (`isOurs`).
// Quem usa: main.js. Contas puras ficam em geometry.js; conversa com o X em wm/x11.js; i3 em wm/i3-ipc.js.

const geometry = require('./geometry')
const i3ipc = require('./wm/i3-ipc')
const { keepPointer } = require('./pointer')

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms))
const TINY = [{ x: 0, y: 0, width: 1, height: 1 }]
const POINTER_MS = 150

/**
 * @typedef {object} WindowOptions
 * @property {typeof import('electron').BrowserWindow} BrowserWindow
 * @property {import('electron').Screen} screen
 * @property {import('./wm/x11').XConnection | null} conn conexão X (null = sem X: só testes)
 * @property {{ kind: import('./wm/detect').WmKind, name: string | null }} wm
 * @property {boolean} compositor
 * @property {string} url
 * @property {string} preload
 * @property {string} opaqueCss CSS que tira brilho e sombra (só usado sem compositor)
 * @property {(message: string) => void} log
 * @property {number} zoom
 * @property {number} offsetY
 * @property {string | null} [i3Socket]
 * @property {() => void} [onPointerOutside] o cursor saiu da área clicável com o painel aberto
 * @property {'notch' | 'dock'} [name] qual janela é esta (padrão 'notch'; 'dock' = a segunda janela do modo "Os dois")
 * @property {import('electron').BrowserWindow} [existing] janela já criada pelo Electron (window.open da página): não cria outra nem carrega a página
 * @property {(id: number) => boolean} [isOurs] o id (X) é de uma janela nossa? A guarda de foco não devolve o foco para a outra janela do notch
 */

/**
 * Opções da BrowserWindow do notch (as duas janelas usam as mesmas; o window.open do dock as recebe em overrideBrowserWindowOptions).
 * @param {Pick<WindowOptions, 'wm' | 'compositor' | 'preload'>} o
 * @param {{ width: number, height: number }} size @param {{ x: number, y: number }} pos @param {string} title
 */
function windowOptions(o, size, pos, title = 'Notch 2.0') {
  return {
    width: size.width,
    height: size.height,
    x: pos.x,
    y: pos.y,
    show: false,
    frame: false,
    transparent: o.compositor,
    backgroundColor: o.compositor ? '#00000000' : '#000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    type: o.wm.kind === 'i3' ? 'notification' : 'dock',
    title,
    webPreferences: { preload: o.preload, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  }
}

/** @param {WindowOptions} o */
function createNotchWindow(o) {
  const { BrowserWindow, screen, conn, wm, compositor, log } = o
  const name = o.name || 'notch'
  const title = name === 'dock' ? 'Notch 2.0 Dock' : 'Notch 2.0'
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
  let hidden = false
  /** recorte em degraus sem compositor: só no Modo Notch colado no topo (main.js avisa pelo setStepped); o dock nunca */
  let stepped = name !== 'dock'
  /** chave do CSS opaco inserido (para tirar antes de inserir de novo) @type {string | null} */
  let cssKey = null
  /** último bounds da interface (para refazer o recorte quando o modo muda) @type {any} */
  let lastBounds = null

  const display = screen.getPrimaryDisplay()
  /** canto da janela em DIPs (quem decide é placement.js; aqui começa no topo central da principal) */
  let pos = geometry.windowPosition(display.bounds, size, { offsetY: o.offsetY })

  const win = o.existing || new BrowserWindow(windowOptions(o, size, pos, title))
  if (o.existing) { win.setTitle(title); win.setBackgroundColor(compositor ? '#00000000' : '#000000') }
  win.removeMenu()
  /** Zoom do tamanho P/M/G e, sem compositor, o CSS que tira brilho e sombra (repete a cada carga e quando a página reescreve a janela do dock) */
  function applyPageStyle() {
    if (win.isDestroyed()) return
    win.webContents.setZoomFactor(zoom)
    if (compositor || !o.opaqueCss) return
    const old = cssKey
    cssKey = null
    if (old) win.webContents.removeInsertedCSS(old).catch(() => {})
    win.webContents.insertCSS(o.opaqueCss).then((key) => { cssKey = key }).catch((e) => log(`opaque.css: ${e}`))
  }
  // A cada carga da página (inclui Recarregar)
  win.webContents.on('did-finish-load', applyPageStyle)
  if (o.existing) applyPageStyle()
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

  /** Põe a janela no lugar guardado em `pos` (i3: pelo IPC, em pixels do X; outros: setPosition em DIPs) */
  async function place() {
    if (wm.kind === 'i3' && o.i3Socket) {
      const phys = screen.dipToScreenPoint({ x: pos.x, y: pos.y })
      await i3Command(`move absolute position ${phys.x} ${phys.y}`)
    } else {
      win.setPosition(pos.x, pos.y)
    }
  }

  /** Um movimento do i3 por vez: arrastando, só o último pedido conta */
  let moving = false
  let moveAgain = false

  /** Move a janela para o canto (DIPs). Antes de mapear só guarda (o show() põe no lugar) @param {number} x @param {number} y */
  async function moveTo(x, y) {
    if (pos.x === x && pos.y === y && managed) return
    pos = { x, y }
    if (!managed || hidden) { if (!(wm.kind === 'i3' && o.i3Socket)) win.setPosition(x, y); return }
    if (!(wm.kind === 'i3' && o.i3Socket)) { win.setPosition(x, y); return }
    if (moving) { moveAgain = true; return }
    moving = true
    try {
      do { moveAgain = false; await place() } while (moveAgain)
    } finally { moving = false }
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
    log(`janela ${name} ${xid} (0x${xid.toString(16)}) mapeada em ${wm.name || 'sem WM'}, ${compositor ? 'transparente' : 'opaca'}`)
  }

  /**
   * O i3 foca a janela clicada mesmo com WM_HINTS.input=False (o Chromium não anuncia WM_TAKE_FOCUS). Por isso a guarda:
   * se a nossa janela ficar ativa sem o modo teclado, devolve o foco à última janela ativa de outro app.
   * @param {import('./wm/x11').XConnection} x
   */
  async function watchFocus(x) {
    const activeAtom = await x.atom('_NET_ACTIVE_WINDOW')
    const [first] = await x.getCardinals(x.root, '_NET_ACTIVE_WINDOW')
    if (first && first !== xid && !(o.isOurs && o.isOurs(first))) lastActive = first
    x.watchRoot(async (ev) => {
      if (ev.atom !== activeAtom) return
      const [active] = await x.getCardinals(x.root, '_NET_ACTIVE_WINDOW')
      if (!active) return
      if (active !== xid) { if (!(o.isOurs && o.isOurs(active))) lastActive = active; return }
      if (!keyboardOn) await giveFocusBack()
    })
  }

  async function giveFocusBack() {
    if (!conn || !lastActive) return
    // O WM leva o ponteiro ao monitor da janela que recebe o foco: pointer.js o recoloca onde estava (clique na engrenagem com o app em outro monitor)
    const target = lastActive
    await keepPointer(conn, () => conn.sendToRoot(target, '_NET_ACTIVE_WINDOW', [2, 0, xid]), { log }).catch((e) => log(`devolver foco: ${e}`))
  }

  /** Recorta a janela ao retângulo do notch (e dos extras, se vierem) @param {{ x: number, y: number, w: number, h: number, rects?: any[] }} bounds */
  function setBounds(bounds) {
    lastBounds = bounds
    rects = geometry.shapeRects(bounds, zoom, size, !compositor && stepped)
    win.setShape(rects)
  }

  /** Recorte em degraus (sem compositor) só no Modo Notch colado no topo; no dock e na ilha, retângulos simples @param {boolean} on */
  function setStepped(on) {
    if (on === stepped) return
    stepped = on
    if (lastBounds) setBounds(lastBounds)
  }

  /**
   * Tela cheia na tela do notch: some (o painel recolhe por `pointer`); ao sair, volta sem pegar o foco.
   * Mapear de novo é uma janela nova para o WM: reaplica "todas as áreas" (no i3: sticky e sem borda) e a posição.
   * @param {boolean} hide
   */
  async function setHidden(hide) {
    if (hide === hidden || !managed) { hidden = hide; return }
    hidden = hide
    // Escondido: o Chromium segura timers e desenho da página; ao mostrar, volta ao normal
    if (!win.isDestroyed()) win.webContents.setBackgroundThrottling(hide)
    if (hide) {
      if (pointerTimer) { clearInterval(pointerTimer); pointerTimer = null }
      if (keyboardOn) await setKeyboard(false, { restore: false })
      win.hide()
      return
    }
    win.setShape(rects)
    win.showInactive()
    if (conn) await conn.setInputHint(xid, false).catch((e) => log(`WM_HINTS: ${e}`))
    if (wm.kind === 'i3') await i3Command('sticky enable, border none')
    else win.setVisibleOnAllWorkspaces(true) // Openbox e KWin esquecem "todas as áreas" ao esconder a janela
    await place()
    if (panelOpen) setPanelOpen(true)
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
    if (lastBounds) setBounds(lastBounds)
  }

  /** Painel aberto: confere o cursor a cada 150 ms (o Chromium não avisa que o mouse saiu quando o clique é recortado pelo SHAPE) */
  function setPanelOpen(open) {
    panelOpen = open
    if (pointerTimer) { clearInterval(pointerTimer); pointerTimer = null }
    if (open && hidden) return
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
  /**
   * @param {boolean} on
   * @param {{ restore?: boolean }} [opts] restore false: sai do modo teclado sem devolver o foco (o dock ou a aba Apps vão focar outra janela)
   */
  async function setKeyboard(on, { restore = true } = {}) {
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
        if (restore) await giveFocusBack()
        inside = true
      }
    } catch (e) { log(`teclado: ${e}`) }
  }

  function destroy() {
    if (pointerTimer) clearInterval(pointerTimer)
    if (!win.isDestroyed()) win.destroy()
  }

  return {
    name, win, xid, show, setBounds, applyPageStyle, setStepped, setZoom, setPanelOpen, setKeyboard, setHidden, place, moveTo, destroy,
    get size() { return size },
    get hidden() { return hidden },
    /** a janela já foi mostrada e posta no lugar (show() terminou) */
    get managed() { return managed },
    /** última janela ativa de outro app (o foco "de verdade" quando o notch está ativo) */
    get lastActive() { return lastActive },
    get zoom() { return zoom },
    get rects() { return rects },
    get keyboardOn() { return keyboardOn },
    get panelOpen() { return panelOpen },
  }
}

module.exports = { createNotchWindow, windowOptions }
