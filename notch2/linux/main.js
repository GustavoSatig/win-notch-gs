// @ts-check
'use strict'
// Notch 2.0 no Linux (host Electron). Abre a mesma interface de notch2/ui/dist numa janela sem moldura no topo da tela principal
// e faz a ponte com o hook do Claude Code. Lançador: notch2/linux/notch.sh (força --ozone-platform=x11).
// Arquivos: window.js (janela e foco), claude.js (sessões e pedidos), settings.js (config.json), wm/* (X11, i3), preload.js (ponte).
// Contrato de mensagens: notch2/CONTRATOS.md e notch2/ui/src/contracts/messages.ts.

const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { app, BrowserWindow, ipcMain, net, protocol, screen, session, shell } = require('electron')

const { notchPaths } = require('./paths')
const { createLog } = require('./log')
const settings = require('./settings')
const { buildCapabilities, findOnPath } = require('./capabilities')
const { placementMessage } = require('./placement')
const { createClaude } = require('./claude')
const { createSound } = require('./sound')
const { focusProject } = require('./focus')
const { zoomFor } = require('./geometry')
const { createNotchWindow } = require('./window')
const { XConnection } = require('./wm/x11')
const { detectWm, hasCompositor } = require('./wm/detect')
const i3ipc = require('./wm/i3-ipc')

const VERSION = require('./package.json').version
const DEV = process.argv.includes('--dev')
const DEV_URL = 'http://127.0.0.1:5173/'
const APP_URL = 'notch://app/'
const DIST = path.resolve(process.env.NOTCH_DIST || path.join(__dirname, '..', 'ui', 'dist'))

const paths = notchPaths()
const log = createLog(paths.log)

// ---------- Antes do ready ----------
fs.mkdirSync(paths.userData, { recursive: true })
app.setPath('userData', paths.userData)
const earlyConfig = settings.readConfig(paths.config)
if (settings.linuxSettings(earlyConfig).gpu === 'off') app.disableHardwareAcceleration()
// Desliga o que um notch local não usa (como no host do Windows). As duas últimas features evitam o próprio notch virar player MPRIS.
// WM_CLASS = notch-linux (regras do picom e do i3 casam por ele)
app.commandLine.appendSwitch('class', 'notch-linux')
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-features', 'Translate,MediaRouter,OptimizationHints,HardwareMediaKeyHandling,MediaSessionService')
protocol.registerSchemesAsPrivileged([{ scheme: 'notch', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])

if (!app.requestSingleInstanceLock()) {
  // Já há um notch aberto: ele recebe o second-instance (e, com --reabrir, reinicia). Este processo sai.
  app.quit()
} else {
  main()
}

function main() {
  /** @type {ReturnType<typeof createNotchWindow> | null} */
  let notch = null
  /** @type {XConnection | null} */
  let conn = null
  let uiReady = false
  let config = earlyConfig
  let quitting = false
  const unknownLogged = new Set()

  /** @param {object} message host -> interface */
  function send(message) {
    const win = notch && notch.win
    if (!win || win.isDestroyed() || !uiReady) return
    win.webContents.send('notch:host', message)
  }

  const claude = createClaude({ paths, send, log })
  const playSound = createSound(log)

  function currentNotch() {
    return settings.notchSettings(config)
  }

  function sendNotchSettings() {
    send({ type: 'notchConfig', ...currentNotch() })
  }

  /** O que muda no host quando os ajustes mudam: tamanho (zoom) e módulo Claude (batimento) */
  async function applySettings() {
    const n = currentNotch()
    claude.setEnabled(settings.moduleEnabled(n, 'claude'))
    if (notch) await notch.setZoom(settings.zoomOf(n))
  }

  function memoryStats() {
    const metrics = app.getAppMetrics()
    const mb = (/** @type {number} */ kb) => Math.round(kb / 1024)
    const host = metrics.filter((m) => m.type === 'Browser').reduce((s, m) => s + m.memory.workingSetSize, 0)
    const web = metrics.filter((m) => m.type !== 'Browser').reduce((s, m) => s + m.memory.workingSetSize, 0)
    return { hostMb: mb(host), webviewMb: mb(web) }
  }

  function aboutInfo() {
    let builtAt = null
    try { builtAt = fs.statSync(path.join(DIST, 'index.html')).mtime.toISOString() } catch {}
    return { type: 'about', version: VERSION, webview: process.versions.chrome, commit: null, builtAt, root: path.resolve(__dirname, '..', '..'), dataDir: paths.data, updating: false }
  }

  /** Roteador das mensagens da interface. Tipo desconhecido é ignorado, com uma linha no log por tipo. @param {any} msg */
  async function onUiMessage(msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return
    switch (msg.type) {
      case 'ready':
        uiReady = true
        send({ type: 'hello', version: VERSION, webview: process.versions.chrome, dpi: screen.getPrimaryDisplay().scaleFactor })
        send(buildCapabilities({ version: VERSION, hasNvidiaSmi: findOnPath('nvidia-smi', process.env.PATH, fs.existsSync) }))
        sendNotchSettings()
        send(placementMessage())
        send({ type: 'screens', screens: [{ key: 'primary', name: screen.getPrimaryDisplay().label || 'Tela principal', current: true, scale: Math.round(screen.getPrimaryDisplay().scaleFactor * 100) }], next: null })
        claude.refresh(true)
        break
      case 'bounds':
        if (notch) notch.setBounds(msg)
        break
      case 'ping': send({ type: 'pong', id: msg.id }); break
      case 'stats': send({ type: 'stats', ...memoryStats() }); break
      case 'panel': if (notch) notch.setPanelOpen(Boolean(msg.open)); break
      case 'keyboard': if (notch) await notch.setKeyboard(Boolean(msg.on)); break
      case 'permission':
        claude.answer(msg.id, msg.decision, msg.answers)
        claude.refresh(true)
        break
      case 'focus':
        if (conn && typeof msg.project === 'string') await focusProject(conn, msg.project, { origin: msg.origin, log })
        break
      case 'sound': playSound(msg.kind); break
      case 'notchConfig': sendNotchSettings(); break
      case 'notchConfigSave':
        if (settings.saveNotchSettings(paths.config, msg)) {
          config = settings.readConfig(paths.config)
          await applySettings()
        }
        sendNotchSettings()
        break
      case 'maintenance':
        if (msg.action === 'about') send(aboutInfo())
        else if (msg.action === 'restart') { app.relaunch(); app.exit(0) }
        else if (msg.action === 'openLog') shell.openPath(paths.log)
        else if (msg.action === 'openData') shell.openPath(paths.data)
        break
      case 'quit': app.quit(); break
      default:
        if (!unknownLogged.has(msg.type)) { unknownLogged.add(msg.type); log(`mensagem da interface ignorada: ${msg.type}`) }
    }
  }

  /** Só aceita mensagens vindas da nossa página */
  function fromOurPage(/** @type {import('electron').IpcMainEvent} */ event) {
    const url = event.senderFrame ? event.senderFrame.url : ''
    return url.startsWith(APP_URL) || (DEV && url.startsWith(DEV_URL))
  }

  app.on('second-instance', (_event, argv) => {
    // O atraso deixa a outra instância receber a confirmação e sair: se este processo morresse na hora, ela acharia a trava abandonada
    // e viraria o notch (o notch.sh ficaria esperando por ela para sempre).
    if (argv.includes('--reabrir')) { log('reabrir pedido por outra instância'); setTimeout(() => { app.relaunch(); app.exit(0) }, 400) }
  })

  app.whenReady().then(async () => {
    fs.mkdirSync(paths.data, { recursive: true })
    try { fs.writeFileSync(paths.pid, String(process.pid)) } catch {}
    log(`notch-linux ${VERSION} iniciando (electron ${process.versions.electron}, chrome ${process.versions.chrome}, DISPLAY=${process.env.DISPLAY || ''})`)

    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    protocol.handle('notch', async (request) => {
      const rel = decodeURIComponent(new URL(request.url).pathname)
      const file = path.normalize(path.join(DIST, rel === '/' || rel === '' ? 'index.html' : rel))
      if (file !== DIST && !file.startsWith(DIST + path.sep)) return new Response('', { status: 403 })
      try { return await net.fetch(pathToFileURL(file).toString()) } catch { return new Response('', { status: 404 }) }
    })

    // Janela: precisa do gerenciador de janelas (i3, Cinnamon...) e do compositor detectados antes de criar a janela
    let wm = /** @type {{ kind: 'i3' | 'cinnamon' | 'other', name: string | null }} */ ({ kind: 'other', name: null })
    let compositor = false
    let i3Socket = null
    try {
      conn = await XConnection.open()
      wm = await detectWm(conn, { timeoutMs: 10000 })
      compositor = await hasCompositor(conn)
      if (wm.kind === 'i3') i3Socket = await i3ipc.socketPath({ rootProperty: () => /** @type {XConnection} */ (conn).getText(/** @type {XConnection} */ (conn).root, 'I3_SOCKET_PATH') })
    } catch (e) {
      log(`X11: ${e instanceof Error ? e.message : e} (sem X o foco e o recorte da janela não funcionam)`)
    }
    log(`WM: ${wm.name || 'nenhum'} (${wm.kind}); compositor: ${compositor ? 'sim' : 'não'}; i3 ipc: ${i3Socket || '-'}`)

    let opaqueCss = ''
    try { opaqueCss = fs.readFileSync(path.join(__dirname, 'opaque.css'), 'utf8') } catch {}
    const linux = settings.linuxSettings(config)
    notch = createNotchWindow({
      BrowserWindow, screen, conn, wm, compositor, log,
      url: DEV ? DEV_URL : APP_URL,
      preload: path.join(__dirname, 'preload.js'),
      opaqueCss,
      zoom: zoomFor(currentNotch().size),
      offsetY: linux.offsetY,
      i3Socket,
      onPointerOutside: () => send({ type: 'pointer', inside: false }),
    })
    const win = notch.win
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event, url) => { if (!(url.startsWith(APP_URL) || (DEV && url.startsWith(DEV_URL)))) event.preventDefault() })
    win.webContents.on('render-process-gone', (_e, details) => {
      log(`renderer caiu (${details.reason}): recarregando`)
      uiReady = false
      setTimeout(() => { if (!win.isDestroyed()) win.webContents.reload() }, 1000)
    })
    win.webContents.on('did-start-loading', () => { uiReady = false })
    win.webContents.once('did-finish-load', () => { notch && notch.show().catch((e) => log(`mostrar janela: ${e}`)) })
    ipcMain.on('notch:ui', (event, msg) => { if (fromOurPage(event)) onUiMessage(msg).catch((e) => log(`erro em ${msg && msg.type}: ${e}`)) })
    win.on('closed', () => { if (!quitting) app.quit() })

    claude.start()
    await applySettings()
    await win.loadURL(DEV ? DEV_URL : APP_URL)
  })

  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => {
    quitting = true
    claude.stop()
    try { fs.rmSync(paths.pid, { force: true }) } catch {}
    if (conn) conn.close()
    log('notch-linux encerrado')
  })
  for (const sig of /** @type {const} */ (['SIGINT', 'SIGTERM'])) process.on(sig, () => app.quit())
}
