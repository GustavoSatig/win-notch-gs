// @ts-check
'use strict'
// Notch 2.0 no Linux (host Electron). Abre a mesma interface de notch2/ui/dist numa janela sem moldura no topo da tela principal
// e faz a ponte com o hook do Claude Code. Lançador: notch2/linux/notch.sh (força --ozone-platform=x11).
// Arquivos: window.js (janela e foco), claude.js (sessões e pedidos), settings.js (config.json), wm/* (X11, i3), preload.js (ponte).
// L2 (sistema): media.js (MPRIS), device.js (aba Note) com audio.js, brightness.js, system.js, network.js, bluetooth.js e launch.js;
// queue.js (Fila), usage.js (uso da IA), agents.js (subagentes); dbus.js (barramentos da sessão e do sistema).
// Contrato de mensagens: notch2/CONTRATOS.md e notch2/ui/src/contracts/messages.ts.

const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { app, BrowserWindow, clipboard, ipcMain, net, protocol, screen, session, shell } = require('electron')

const { notchPaths } = require('./paths')
const { createLog } = require('./log')
const settings = require('./settings')
const { buildCapabilities, findOnPath } = require('./capabilities')
const { placementMessage } = require('./placement')
const { createClaude } = require('./claude')
const { createSound } = require('./sound')
const { focusProject, focusApp } = require('./focus')
const { zoomFor } = require('./geometry')
const { createBus } = require('./dbus')
const { createMedia } = require('./media')
const { createAudio } = require('./audio')
const { createBrightness } = require('./brightness')
const { createSystem } = require('./system')
const { createNetwork } = require('./network')
const { createBluetooth } = require('./bluetooth')
const { createLauncher } = require('./launch')
const { createDevice } = require('./device')
const { createQueue } = require('./queue')
const { createUsage } = require('./usage')
const { createAgents } = require('./agents')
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
const ROOT = path.resolve(__dirname, '..', '..')

// Mensagem da interface -> módulo dono dela (ids de lib/settings.ts). Com o módulo desligado o host ignora a mensagem, como no Windows
/** @type {Record<string, string>} */
const MODULE_MESSAGES = {
  media: 'media', mediaFocus: 'media',
  battery: 'accessories', btWatch: 'accessories', btLink: 'accessories',
  queue: 'queue', queueAdd: 'queue', queuePaste: 'queue', queueTarget: 'queue', queueRemove: 'queue', queueUp: 'queue', queueUse: 'queue',
  usageStatus: 'usage', usageInstall: 'usage',
}
const ACCESSORIES_MS = 2 * 60 * 1000 // bateria dos acessórios (aviso de bateria fraca no notch fechado)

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

  // ---------- L2: sistema, mídia e Claude completo ----------
  const sessionBus = createBus('session', { log })
  const systemBus = createBus('system', { log })
  /** @type {(target: unknown) => boolean} trocado depois que o WM é detectado (a lista de atalhos depende dele) */
  let launcher = () => false
  const nvidiaSmi = findOnPath('nvidia-smi', process.env.PATH, fs.existsSync) ? 'nvidia-smi' : null
  const media = createMedia({
    bus: sessionBus, send, log,
    raise: async (id, identity, desktopEntry) => (conn ? focusApp(conn, [desktopEntry, identity, id.split('.').pop() || ''], log) : false),
  })
  const audio = createAudio({ send, log, onChange: () => { if (device.watching) device.sendControls() } })
  const brightness = createBrightness({ bus: systemBus, log })
  const system = createSystem({ bus: systemBus, log, nvidiaSmi })
  const network = createNetwork({ bus: systemBus, send, log, onControlsChange: () => { if (device.watching) device.sendControls(true) } })
  const bluetooth = createBluetooth({ bus: systemBus, send, log, onControlsChange: () => { if (device.watching) device.sendControls(true) } })
  const device = createDevice({ send, log, brightness, audio, network, bluetooth, system, launch: (t) => launcher(t) })
  const queue = createQueue({
    paths, send, log,
    enabled: () => moduleOn('queue') && moduleOn('claude'),
    autoSend: () => settings.autoQueueOn(currentNotch()),
    clipboard: { readText: () => clipboard.readText(), writeText: (t) => clipboard.writeText(t) },
    focus: async (project, origin) => (conn ? focusProject(conn, project, { origin, log, anyVsCode: true }) : false),
    keyboardOff: async () => { if (notch) await notch.setKeyboard(false) },
  })
  const usage = createUsage({ paths, send, log, root: ROOT, nodeExe })
  const agents = createAgents({ paths, send, log })
  /** @type {NodeJS.Timeout | null} */
  let accessoriesTimer = null
  /** @type {Record<string, boolean>} último estado aplicado de cada módulo */
  const applied = {}

  /** node para os scripts do notch/claude: o do PATH, ou o próprio Electron como node (ELECTRON_RUN_AS_NODE) */
  function nodeExe() {
    for (const dir of String(process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
      const p = path.join(dir, 'node')
      if (fs.existsSync(p)) return p
    }
    return process.execPath
  }

  /** @param {string} id */
  function moduleOn(id) {
    return settings.moduleEnabled(currentNotch(), id)
  }

  async function sendAccessories() {
    try { send(await system.accessories()) } catch (e) { log(`Acessórios: ${e}`) }
  }

  /** Liga ou desliga um módulo (idempotente) @param {string} id @param {boolean} on */
  function setModule(id, on) {
    switch (id) {
      case 'media':
        if (on) media.start(); else if (media.running) media.stop()
        break
      case 'accessories':
        if (on) {
          if (!accessoriesTimer) accessoriesTimer = setInterval(sendAccessories, ACCESSORIES_MS)
          sendAccessories()
        } else {
          if (accessoriesTimer) { clearInterval(accessoriesTimer); accessoriesTimer = null }
          bluetooth.stop()
          send({ type: 'battery', devices: [] })
        }
        break
      case 'agents':
        if (on) { if (!agents.running) agents.start(); else agents.update(true) } else { agents.stop(); send({ type: 'agents', sessions: [] }) }
        break
      case 'usage':
        if (on) { if (!usage.running) usage.start(); else usage.handle({ type: 'usageStatus' }) } else { usage.stop(); send({ type: 'usage', sources: [] }) }
        break
      case 'queue':
        if (on) { queue.start(); queue.sendQueue() } else queue.stop()
        break
    }
  }

  /** Põe cada módulo no estado dos Ajustes; só mexe no que mudou (force: a interface recarregou e precisa de tudo de novo) @param {boolean} [force] */
  function syncModules(force = false) {
    if (!uiReady) return
    for (const id of ['media', 'accessories', 'agents', 'usage', 'queue']) {
      const on = moduleOn(id) && (id !== 'queue' || moduleOn('claude'))
      if (!force && applied[id] === on) continue
      applied[id] = on
      try { setModule(id, on) } catch (e) { log(`Módulo ${id}: ${e}`) }
    }
    device.setMini(settings.closedSystemOn(currentNotch()))
  }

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
    syncModules()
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
    const owner = MODULE_MESSAGES[msg.type]
    if (owner && (!moduleOn(owner) || (owner === 'queue' && !moduleOn('claude')))) return
    switch (msg.type) {
      case 'ready':
        uiReady = true
        send({ type: 'hello', version: VERSION, webview: process.versions.chrome, dpi: screen.getPrimaryDisplay().scaleFactor })
        send(buildCapabilities({ version: VERSION, hasNvidiaSmi: findOnPath('nvidia-smi', process.env.PATH, fs.existsSync) }))
        sendNotchSettings()
        send(placementMessage())
        send({ type: 'screens', screens: [{ key: 'primary', name: screen.getPrimaryDisplay().label || 'Tela principal', current: true, scale: Math.round(screen.getPrimaryDisplay().scaleFactor * 100) }], next: null })
        claude.refresh(true)
        media.reset()
        syncModules(true)
        break
      case 'bounds':
        if (notch) notch.setBounds(msg)
        break
      case 'ping': send({ type: 'pong', id: msg.id }); break
      case 'stats': send({ type: 'stats', ...memoryStats() }); break
      case 'panel':
        if (notch) notch.setPanelOpen(Boolean(msg.open))
        media.setPanelOpen(Boolean(msg.open))
        break
      // Mídia (MPRIS)
      case 'media': await media.action(msg.id, msg.action); break
      case 'mediaFocus': await media.focus(msg.id); break
      // Aba Note
      case 'deviceWatch': case 'brightness': case 'volume': case 'mute': case 'radio': case 'launch':
        await device.handle(msg)
        break
      case 'audioWatch': audio.setWatch(Boolean(msg.on)); break
      case 'audioDefault': case 'audioApp': case 'micMute': case 'soundTest':
        await audio.handle(msg)
        break
      case 'netWatch': network.setWatch(Boolean(msg.on)); break
      case 'wifiScan': case 'wifiJoin': case 'wifiForget': case 'wifiConnect':
        await network.handle(msg)
        break
      case 'btWatch': case 'btLink': await bluetooth.handle(msg); break
      case 'battery': await sendAccessories(); break
      // Claude completo
      case 'queue': case 'queueAdd': case 'queuePaste': case 'queueTarget': case 'queueRemove': case 'queueUp': case 'queueUse':
        await queue.handle(msg)
        break
      case 'usageStatus': case 'usageInstall': usage.handle(msg); break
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
    launcher = createLauncher({ wm: wm.kind, log })
    log(`Som: ${audio.tool || 'sem pactl/wpctl'}; brilho: ${brightness.device || 'sem backlight'}; GPU: ${nvidiaSmi ? 'nvidia-smi' : 'sem nvidia-smi'}`)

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
    for (const stop of [() => media.stop(), () => device.stop(), () => audio.stop(), () => network.stop(), () => bluetooth.stop(), () => queue.stop(), () => usage.stop(), () => agents.stop()]) {
      try { stop() } catch (e) { log(`encerrar: ${e}`) }
    }
    if (accessoriesTimer) clearInterval(accessoriesTimer)
    sessionBus.close()
    systemBus.close()
    try { fs.rmSync(paths.pid, { force: true }) } catch {}
    if (conn) conn.close()
    log('notch-linux encerrado')
  })
  for (const sig of /** @type {const} */ (['SIGINT', 'SIGTERM'])) process.on(sig, () => app.quit())
}
