// @ts-check
'use strict'
// Notch 2.0 no Linux (host Electron). Abre a mesma interface de notch2/ui/dist numa janela sem moldura no topo da tela principal
// e faz a ponte com o hook do Claude Code. Lançador: notch2/linux/notch.sh (força --ozone-platform=x11).
// Arquivos: window.js (janela e foco), claude.js (sessões e pedidos), settings.js (config.json), wm/* (X11, i3), preload.js (ponte).
// L2 (sistema): media.js (MPRIS), device.js (aba Note) com audio.js, brightness.js, system.js, network.js, bluetooth.js e launch.js;
// queue.js (Fila), usage.js (uso da IA), agents.js (subagentes); dbus.js (barramentos da sessão e do sistema);
// power.js (contagem de 10 s de Reiniciar, Desligar e Sair; Suspender, Hibernar e Bloquear vão direto pelo launch.js);
// install-info.js (pacote ou clone e o atualizar do Ajustes › Sobre; o instalador é instalar-linux.sh).
// L3: placement.js (lugar da janela, arrastar, ilha, telas; contas em drag.js e screens.js), dock.js (dock e aba Apps, com windows.js
// e apps.js), reserve.js (espaço na base no Modo Dock), panels.js (painéis de outros programas, fora do i3), fullscreen.js (some com tela cheia) e game.js (Modo Jogo simples).
// Os dois (notch e dock ao mesmo tempo): dock-window.js abre a segunda janela pelo window.open da página (window.js cria as duas).
// Contrato de mensagens: notch2/CONTRATOS.md e notch2/ui/src/contracts/messages.ts.

const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { app, BrowserWindow, clipboard, ipcMain, nativeImage, net, protocol, screen, session, shell } = require('electron')

const { notchPaths } = require('./paths')
const { createLog } = require('./log')
const settings = require('./settings')
const { buildCapabilities, desktopLimits, findOnPath } = require('./capabilities')
const { createPlacement } = require('./placement')
const { createClaude } = require('./claude')
const { createSound } = require('./sound')
const { focusProject, focusApp } = require('./focus')
const { zoomFor } = require('./geometry')
const { createBus, logindCan } = require('./dbus')
const { createMedia } = require('./media')
const { createAudio } = require('./audio')
const { createBrightness } = require('./brightness')
const { createSystem } = require('./system')
const { createNetwork } = require('./network')
const { createVpn } = require('./vpn')
const { createBluetooth } = require('./bluetooth')
const { createLauncher, launchTable, knownOptions } = require('./launch')
const { createPowerCountdown, hibernateAllowed } = require('./power')
const { createDevice } = require('./device')
const { createQueue } = require('./queue')
const { createUsage } = require('./usage')
const { summaryLine } = require('./diagnostico')
const { readInstall, createUpdater } = require('./install-info')
const { createAgents } = require('./agents')
const { createChat, findClaudeCli } = require('./chat')
const { createNekoSkins } = require('./neko-skins')
const { createGame } = require('./game')
const { createApps } = require('./apps')
const { createWindows } = require('./windows')
const { createDock, dockStatusFrom } = require('./dock')
const { createReserve, reserveDip } = require('./reserve')
const { createPanelWatch, desktopMessage, NO_PANELS } = require('./panels')
const { createFullscreenWatch } = require('./fullscreen')
const { createSleep } = require('./sono')
const { toPixels } = require('./screens')
const { createNotchWindow, windowOptions } = require('./window')
const { createDockWindow } = require('./dock-window')
const { XConnection } = require('./wm/x11')
const { detectWm, waitCompositor, supportedHints } = require('./wm/detect')
const i3ipc = require('./wm/i3-ipc')

const VERSION = require('./package.json').version
const DEV = process.argv.includes('--dev')
const DEV_URL = 'http://127.0.0.1:5173/'
const APP_URL = 'notch://app/'
const DIST = path.resolve(process.env.NOTCH_DIST || path.join(__dirname, '..', 'ui', 'dist'))

const paths = notchPaths()
const log = createLog(paths.log)
const ROOT = path.resolve(__dirname, '..', '..')
// Raiz estável (NOTCH_APP_DIR, que o notch.sh exporta): no pacote é a ligação "atual"; ROOT já é a pasta da versão (o Node resolve o link)
const APP_DIR = path.resolve(process.env.NOTCH_APP_DIR || ROOT)

// Mensagem da interface -> módulo dono dela (ids de lib/settings.ts). Com o módulo desligado o host ignora a mensagem, como no Windows
/** @type {Record<string, string>} */
const MODULE_MESSAGES = {
  media: 'media', mediaFocus: 'media',
  battery: 'accessories', btWatch: 'accessories', btLink: 'accessories',
  queue: 'queue', queueAdd: 'queue', queuePaste: 'queue', queueTarget: 'queue', queueRemove: 'queue', queueUp: 'queue', queueUse: 'queue',
  usageStatus: 'usage', usageInstall: 'usage',
  appsWatch: 'apps', appLaunch: 'apps', windowFocus: 'apps', appPin: 'apps',
  chat: 'chat', chatSend: 'chat', chatCancel: 'chat', chatNew: 'chat', chatOpen: 'chat', chatDelete: 'chat', chatCopy: 'chat',
}
const ACCESSORIES_MS = 2 * 60 * 1000 // bateria dos acessórios (aviso de bateria fraca no notch fechado)
const DISPLAY_MS = 300 // telas mudaram: espera a rajada de avisos acabar
const RESERVE_PLACE_MS = 800 // depois de reservar, espera a área útil mudar antes de reposicionar o notch
const QUIT_RELEASE_MS = 1500 // ao fechar, espera no máximo isso para devolver o espaço reservado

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
  /** "Os dois": a segunda janela (dock-window.js); criada no whenReady */
  /** @type {ReturnType<typeof createDockWindow> | null} */
  let dockWin = null
  /** dá para abrir a segunda janela (X e não desligada em linux.dockWindow ou NOTCH_DOCKWINDOW=0): é a capacidade dockWindow */
  let dockWindowAvailable = false
  /** o dock de "Os dois" não abriu: volta para Notch só na memória (o config.json guarda a escolha); o próximo salvar dos Ajustes zera */
  let dockFellBack = false
  /** o que este gerenciador de janelas deixa fazer (desktopLimits); preenchido depois que ele é detectado */
  let limits = { dock: true, appBar: true, dockWindow: true }
  /** o WM não aceitou a reserva (conferida pelo reserve.js): a opção some dos Ajustes */
  let reserveRefused = false
  /** nome do gerenciador de janelas (null = sem X ou sem nome) @type {string | null} */
  let wmName = null
  /** último `linuxDesktop` mandado, para não repetir */
  let desktopSent = ''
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
  /** Programas conhecidos de Config., Tarefas e Captura que existem no PATH (lista fixa do launch.js), mandados junto com cada notchConfig; lidos uma vez no ready */
  let knownLaunch = {}
  /** logind `CanHibernate` = yes (lido uma vez, no começo; capacidade `hibernate`) */
  let canHibernate = false
  /** @type {Promise<void> | null} */
  let canHibernateRead = null
  /** Lê o CanHibernate uma vez (2 s no máximo); erro ou "challenge" = não hibernar */
  function readCanHibernate() {
    if (!canHibernateRead) {
      canHibernateRead = logindCan(systemBus, 'CanHibernate')
        .then((v) => { canHibernate = hibernateAllowed(v); log(`Energia: hibernar ${canHibernate ? 'disponível' : `indisponível (logind: ${v === null ? 'sem resposta' : v})`}`) })
        .catch((e) => { canHibernate = false; log(`Energia: CanHibernate falhou: ${e instanceof Error ? e.message : e}`) })
    }
    return canHibernateRead
  }
  /** Atalhos (launch): hibernar só passa com a capacidade, senão a interface antiga ou um pedido torto hibernaria sem poder */
  function launchGuarded(/** @type {unknown} */ target) {
    if (String(target) === 'hibernate' && !canHibernate) { log('Abrir hibernate: recusado (o logind não permite hibernar)'); return false }
    return launcher(target)
  }
  const nvidiaSmi = findOnPath('nvidia-smi', process.env.PATH, fs.existsSync) ? 'nvidia-smi' : null
  const media = createMedia({
    bus: sessionBus, send, log,
    raise: async (id, identity, desktopEntry) => (conn ? focusApp(conn, [desktopEntry, identity, id.split('.').pop() || ''], log) : false),
  })
  const audio = createAudio({ send, log, onChange: () => { if (device.watching) device.sendControls() } })
  const brightness = createBrightness({ bus: systemBus, log })
  const system = createSystem({ bus: systemBus, log, nvidiaSmi })
  const network = createNetwork({ bus: systemBus, send, log, onControlsChange: () => { if (device.watching) device.sendControls(true) } })
  const vpn = createVpn({ bus: systemBus, send, log })
  const bluetooth = createBluetooth({ bus: systemBus, send, log, onControlsChange: () => { if (device.watching) device.sendControls(true) } })
  const game = createGame({ flag: paths.gameFlag, send, log, onChange: (on) => { updateSleep(); if (device.watching) device.sendControls(); if (on) vpn.sendGameNotice().catch(() => {}) } })
  const device = createDevice({ send, log, brightness, audio, network, bluetooth, system, launch: (t) => launchGuarded(t), gameOn: () => game.isOn() })
  const power = createPowerCountdown({ send, launch: (t) => launchGuarded(t), log, uiReady: () => uiReady, fullscreen: () => Boolean(fullscreen && fullscreen.hidden) })
  const queue = createQueue({
    paths, send, log,
    enabled: () => moduleOn('queue') && moduleOn('claude'),
    autoSend: () => settings.autoQueueOn(currentNotch()),
    clipboard: { readText: () => clipboard.readText(), writeText: (t) => clipboard.writeText(t) },
    focus: async (project, origin) => (conn ? focusProject(conn, project, { origin, log, anyVsCode: true }) : false),
    keyboardOff: () => keyboardOffAll(),
  })
  const usage = createUsage({ paths, send, log, root: ROOT, nodeExe })
  const nekoSkins = createNekoSkins({ paths, send, log, openPath: (p) => shell.openPath(p) })
  const agents = createAgents({ paths, send, log })
  const chat = createChat({ paths, send, log, options: { copy: (t) => clipboard.writeText(t) } })
  /** @type {NodeJS.Timeout | null} */
  let accessoriesTimer = null
  /** módulo de acessórios ligado nos Ajustes (vale mesmo com o timer parado pelo sono) */
  let accessoriesWanted = false
  /** nível de sono (sono.js): deep = tela cheia na tela do notch; light = Modo Jogo. NOTCH_SLEEP=0 desliga */
  const sleep = createSleep({
    disabled: process.env.NOTCH_SLEEP === '0',
    log,
    apply: (level) => {
      const deep = level === 'deep'
      device.setSleeping(deep)
      media.setSleeping(deep)
      if (dock) dock.setSleeping(deep)
      syncAccessories()
    },
  })
  /** Confere tela cheia e Modo Jogo e aplica o nível de sono (só age se mudou) */
  function updateSleep() {
    sleep.update({ hidden: Boolean(fullscreen && fullscreen.hidden), gameOn: game.isOn() })
  }
  /** Timer da bateria dos acessórios: só com o módulo ligado e fora do sono (light e deep) */
  function syncAccessories() {
    const run = accessoriesWanted && sleep.level === 'awake'
    if (run && !accessoriesTimer) {
      accessoriesTimer = setInterval(sendAccessories, ACCESSORIES_MS)
      sendAccessories()
    } else if (!run && accessoriesTimer) {
      clearInterval(accessoriesTimer)
      accessoriesTimer = null
    }
  }
  /** @type {Record<string, boolean>} último estado aplicado de cada módulo */
  const applied = {}

  // ---------- L3: lugar, dock, reserva, tela cheia (criados depois da janela, no whenReady) ----------
  /** @type {ReturnType<typeof createPlacement> | null} */ let placement = null
  /** @type {ReturnType<typeof createDock> | null} */ let dock = null
  /** @type {ReturnType<typeof createReserve> | null} */ let reserve = null
  /** só fora do i3 @type {ReturnType<typeof createPanelWatch> | null} */ let panelWatch = null
  /** @type {ReturnType<typeof createFullscreenWatch> | null} */ let fullscreen = null
  /** @type {NodeJS.Timeout | null} */ let displayTimer = null
  /** @type {NodeJS.Timeout | null} */ let reservePlaceTimer = null
  let released = false

  /** Escala do X11 (uma só para todas as telas): pixel do X = DIP × escala */
  const xScale = () => screen.getPrimaryDisplay().scaleFactor || 1

  /** Retângulo da tela do notch em pixels do X */
  function notchScreenPixels() {
    const s = placement && placement.screen
    return s ? toPixels(s.bounds, xScale()) : toPixels(screen.getPrimaryDisplay().bounds, xScale())
  }

  /** Painéis de outros programas na tela do notch, em pixels do X (no i3, nenhum: lá o notch fica por cima da barra) */
  const panels = () => (panelWatch ? panelWatch.panels : NO_PANELS)

  /** Um painel apareceu, sumiu ou mudou de tamanho: o notch e a reserva acompanham (arrastando, o soltar já reposiciona) */
  async function onPanelsChanged() {
    sendLinuxDesktop()
    try {
      if (placement && !placement.dragging) await placement.restore()
      await syncReserve()
    } catch (e) { log(`Painéis: ${e}`) }
  }

  /** Reserva na base conforme os ajustes (só mexe no sistema se mudou); mudou: reposiciona depois que a área útil acompanhar */
  async function syncReserve() {
    if (!reserve || !notch || released) return
    const px = limits.appBar ? Math.round(reserveDip(currentNotch(), notch.zoom) * xScale()) : 0
    let root = conn ? await conn.geometry(conn.root) : null
    if (!root) {
      const all = screen.getAllDisplays().map((d) => toPixels(d.bounds, xScale()))
      root = { x: 0, y: 0, width: Math.max(...all.map((r) => r.x + r.width)), height: Math.max(...all.map((r) => r.y + r.height)) }
    }
    if (await reserve.apply(px, notchScreenPixels(), root, panels().bottom)) {
      if (reservePlaceTimer) clearTimeout(reservePlaceTimer)
      reservePlaceTimer = setTimeout(() => { reservePlaceTimer = null; if (placement) placement.restore().catch((e) => log(`Posição: ${e}`)) }, RESERVE_PLACE_MS)
    }
  }

  /** Telas mudaram (monitor ligado ou desligado, área útil): põe o notch no lugar, refaz a reserva e a tela cheia */
  function onDisplaysChanged() {
    if (displayTimer) clearTimeout(displayTimer)
    displayTimer = setTimeout(async () => {
      displayTimer = null
      try {
        if (placement) await placement.restore()
        if (panelWatch) await panelWatch.refresh() // os painéis da tela nova; mudou = reposiciona de novo
        await syncReserve()
        if (fullscreen) await fullscreen.refresh()
      } catch (e) { log(`Telas: ${e}`) }
    }, DISPLAY_MS)
  }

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
          const running = Boolean(accessoriesTimer)
          accessoriesWanted = true
          syncAccessories() // liga o timer e já lê; se já estava ligado, lê de novo aqui
          if (running) sendAccessories()
        } else {
          accessoriesWanted = false
          syncAccessories()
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
      case 'chat':
        if (!on) chat.stop('module') // a interface esconde a aba; a resposta em andamento para
        break
    }
  }

  /** Põe cada módulo no estado dos Ajustes; só mexe no que mudou (force: a interface recarregou e precisa de tudo de novo) @param {boolean} [force] */
  function syncModules(force = false) {
    if (!uiReady) return
    for (const id of ['media', 'accessories', 'agents', 'usage', 'queue', 'chat']) {
      const on = moduleOn(id) && (id !== 'queue' || moduleOn('claude'))
      if (!force && applied[id] === on) continue
      applied[id] = on
      try { setModule(id, on) } catch (e) { log(`Módulo ${id}: ${e}`) }
    }
    device.setMini(settings.closedSystemOn(currentNotch()))
  }

  /** Ajustes gravados; o que este desktop não faz vira Notch só na memória: "Os dois" sem a segunda janela (ou ela não abriu) e o Modo Dock sem a lista de janelas */
  function currentNotch() {
    const n = settings.notchSettings(config)
    if (!limits.dock && settings.layoutOf(n) === 'dock') return { ...n, layout: 'notch' }
    return settings.bothOf(n) && (!dockWindowAvailable || dockFellBack) ? { ...n, layout: 'notch' } : n
  }

  /** Ids (X) das nossas janelas: a do notch e, em Os dois, a do dock */
  function ownIds() {
    const ids = notch ? [notch.xid] : []
    if (dockWin && dockWin.any) ids.push(dockWin.any.xid)
    return ids
  }

  /** A janela da superfície da mensagem: sem `surface` é o notch; 'dock' é a do dock (null enquanto ela não está na tela) @param {unknown} surface */
  function surfaceWindow(surface) {
    if (surface === 'dock') return dockWin ? dockWin.window : null
    return notch
  }

  /** Desliga o modo teclado das duas janelas */
  async function keyboardOffAll(/** @type {{ restore?: boolean }} */ opts = {}) {
    if (notch) await notch.setKeyboard(false, opts)
    const d = dockWin && dockWin.any
    if (d) await d.setKeyboard(false, opts)
  }

  function sendCapabilities() {
    send(buildCapabilities({
      version: VERSION, hasNvidiaSmi: findOnPath('nvidia-smi', process.env.PATH, fs.existsSync), hasClaude: Boolean(findClaudeCli()), canHibernate,
      dockWindow: dockWindowAvailable, dock: limits.dock, appBar: limits.appBar && !reserveRefused,
    }))
  }

  /** Outro dock aberto e limites do desktop (aviso dos Ajustes › Modo): só se mudou, ou sempre com force (a página recarregou) */
  function sendLinuxDesktop(force = false) {
    if (!uiReady) return
    const message = desktopMessage({ name: wmName, docks: panels().docks, limits: { dock: limits.dock, appBar: limits.appBar && !reserveRefused } })
    const key = JSON.stringify(message)
    if (!force && key === desktopSent) return
    desktopSent = key
    send(message)
  }

  function sendNotchSettings() {
    send({ type: 'notchConfig', ...currentNotch() })
    send({ type: 'launchOptions', options: knownLaunch })
  }

  /** O que muda no host quando os ajustes mudam: tamanho (zoom), modo (notch/dock), reserva, dock e módulo Claude (batimento) */
  async function applySettings() {
    const n = currentNotch()
    claude.setEnabled(settings.moduleEnabled(n, 'claude'))
    syncModules()
    if (dockWin) dockWin.sync()
    if (notch) await notch.setZoom(settings.zoomOf(n))
    const dw = dockWin && dockWin.any
    if (dw) await dw.setZoom(settings.zoomOf(n))
    if (placement) await placement.restore()
    await syncReserve()
    if (dock && dock.dockOn) { await dock.update(true); dock.sendStatus(true) }
  }

  function memoryStats() {
    const metrics = app.getAppMetrics()
    const mb = (/** @type {number} */ kb) => Math.round(kb / 1024)
    const host = metrics.filter((m) => m.type === 'Browser').reduce((s, m) => s + m.memory.workingSetSize, 0)
    const web = metrics.filter((m) => m.type !== 'Browser').reduce((s, m) => s + m.memory.workingSetSize, 0)
    return { hostMb: mb(host), webviewMb: mb(web) }
  }

  // Pacote ou clone (pacote.json na raiz) e as ações de atualizar do Sobre (install-info.js); no clone elas são ignoradas
  const updater = createUpdater({ install: readInstall(APP_DIR), appDir: APP_DIR, dataDir: paths.data, log, onChange: () => send(aboutInfo()) })

  function aboutInfo() {
    let builtAt = null
    try { builtAt = fs.statSync(path.join(DIST, 'index.html')).mtime.toISOString() } catch {}
    return { type: 'about', version: VERSION, webview: process.versions.chrome, builtAt, root: path.resolve(__dirname, '..', '..'), dataDir: paths.data, ...updater.fields() }
  }

  /** Roteador das mensagens da interface. Tipo desconhecido é ignorado, com uma linha no log por tipo. @param {any} msg */
  async function onUiMessage(msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return
    const owner = MODULE_MESSAGES[msg.type]
    if (owner && (!moduleOn(owner) || (owner === 'queue' && !moduleOn('claude')))) return
    switch (msg.type) {
      case 'ready':
        await readCanHibernate() // já lido no início; espera no máximo o que faltar dos 2 s
        uiReady = true
        send({ type: 'hello', version: VERSION, webview: process.versions.chrome, dpi: screen.getPrimaryDisplay().scaleFactor })
        sendCapabilities()
        sendLinuxDesktop(true)
        sendNotchSettings()
        if (placement) placement.resend()
        if (dockWin) dockWin.sync({ resend: true }) // a página recarregou: reencontra (ou reabre) a janela do dock
        if (dock) dock.reset()
        vpn.reset()
        game.check(true)
        claude.refresh(true)
        media.reset()
        power.resend()
        syncModules(true)
        nekoSkins.start()
        break
      case 'bounds': {
        const w = surfaceWindow(msg.surface)
        if (w) w.setBounds(msg)
        break
      }
      case 'dockWindowOpened': if (dockWin) await dockWin.opened(Boolean(msg.ok)); break
      case 'ping': send({ type: 'pong', id: msg.id }); break
      case 'stats': send({ type: 'stats', ...memoryStats() }); break
      case 'panel': {
        const w = surfaceWindow(msg.surface)
        if (w) w.setPanelOpen(Boolean(msg.open))
        media.setPanelOpen(Boolean(msg.open))
        break
      }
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
      case 'vpnWatch': case 'vpnConnect': case 'vpnDisconnect': case 'vpnCancel': await vpn.handle(msg); break
      case 'btWatch': case 'btLink': await bluetooth.handle(msg); break
      case 'battery': await sendAccessories(); break
      // Claude completo
      case 'queue': case 'queueAdd': case 'queuePaste': case 'queueTarget': case 'queueRemove': case 'queueUp': case 'queueUse':
        await queue.handle(msg)
        break
      case 'usageStatus': case 'usageInstall': usage.handle(msg); break
      // Chat de IA (claude -p)
      case 'chat': case 'chatSend': case 'chatCancel': case 'chatNew': case 'chatOpen': case 'chatDelete': case 'chatCopy':
        await chat.handle(msg)
        break
      case 'nekoSkins': case 'nekoSkinsFolder': nekoSkins.handle(msg); break
      case 'keyboard': {
        const w = surfaceWindow(msg.surface)
        if (!w) break
        // uma janela por vez com o teclado: ligar numa desliga a outra (sem devolver o foco, que já está indo para a nova)
        if (msg.on) { const other = msg.surface === 'dock' ? notch : dockWin && dockWin.any; if (other && other.keyboardOn) await other.setKeyboard(false, { restore: false }) }
        await w.setKeyboard(Boolean(msg.on))
        break
      }
      // L3: lugar, telas, dock, aba Apps, Modo Jogo
      case 'dragStart': if (placement) placement.startDrag(); break
      case 'dragEnd': if (placement) placement.endDrag(); break
      case 'resetPlace': if (placement) await placement.reset(); break
      case 'screenMove':
        if (placement) await placement.moveToScreen(typeof msg.key === 'string' ? msg.key : undefined)
        await syncReserve()
        if (fullscreen) await fullscreen.refresh()
        break
      case 'dockWatch': case 'dockClick': case 'dockLaunch': case 'dockWindow': case 'dockPin': case 'dockPinMove':
      case 'appsWatch': case 'appIcons': case 'appLaunch': case 'windowFocus': case 'appPin':
        if (dock) await dock.handle(msg)
        break
      case 'gameMode': case 'gameConfig': case 'gameConfigSave': game.handle(msg); break
      case 'permission':
        claude.answer(msg.id, msg.decision, msg.answers, msg.message, msg.free, msg.always)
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
          dockFellBack = false // salvou pelos Ajustes: vale o modo que a interface mandou
          await applySettings()
        }
        sendNotchSettings()
        break
      case 'maintenance':
        if (msg.action === 'about') { send(aboutInfo()); updater.autoCheck() }
        else if (msg.action === 'checkUpdate') updater.check()
        else if (msg.action === 'installUpdate') updater.installUpdate()
        else if (msg.action === 'update' || msg.action === 'pullUpdate') { if (updater.fields().install.kind === 'package') log(`maintenance ${msg.action} recusado: a instalação é por pacote (atualize pelo Sobre)`) }
        else if (msg.action === 'restart') { app.relaunch(); app.exit(0) }
        else if (msg.action === 'openLog') shell.openPath(paths.log)
        else if (msg.action === 'openData') shell.openPath(paths.data)
        break
      // Energia pelo notch: contagem de 10 s (power.js)
      case 'powerAsk': power.ask(msg.action); break
      case 'powerNow': power.now(); break
      case 'remotePowerCancel': power.cancel(); break
      case 'quit': app.quit(); break
      case 'wakeAck': break // o Linux não manda `wake` (sono.js); a resposta, se vier, não faz nada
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
    let wm = /** @type {{ kind: import('./wm/detect').WmKind, name: string | null }} */ ({ kind: 'other', name: null })
    let compositor = false
    let i3Socket = null
    try {
      conn = await XConnection.open()
      wm = await detectWm(conn, { timeoutMs: 10000 })
      compositor = await waitCompositor(conn, wm.kind)
      if (wm.kind === 'i3') i3Socket = await i3ipc.socketPath({ rootProperty: () => /** @type {XConnection} */ (conn).getText(/** @type {XConnection} */ (conn).root, 'I3_SOCKET_PATH') })
    } catch (e) {
      log(`X11: ${e instanceof Error ? e.message : e} (sem X o foco e o recorte da janela não funcionam)`)
    }
    wmName = wm.name
    log(`WM: ${wm.name || 'nenhum'} (${wm.kind}); compositor: ${compositor ? 'sim' : 'não'}; i3 ipc: ${i3Socket || '-'}`)
    // A lista de dicas só importa em WM desconhecido
    const hints = conn && wm.kind === 'other' ? await supportedHints(conn).catch(() => null) : null
    limits = desktopLimits({ kind: wm.kind, hints, conn: Boolean(conn) })
    if (!limits.dock || !limits.appBar) log(`Limites do desktop: dock ${limits.dock ? 'sim' : 'não'}, reserva ${limits.appBar ? 'sim' : 'não'}`)
    // Uma só lista de .desktop: o launcher (app escolhido de cada botão) e o dock usam a mesma
    const apps = createApps({ log })
    launcher = createLauncher({
      wm: wm.kind, log,
      // App que o Gustavo escolheu para Config., Tarefas ou Captura (config.json › notch › buttonApps); a interface manda, o launcher confere na hora
      getChoice: (target) => {
        const all = currentNotch().buttonApps
        const one = all && typeof all === 'object' && !Array.isArray(all) ? all[target] : null
        return one && typeof one === 'object' ? one : null
      },
      appExists: (id) => { apps.refresh(); return apps.get(id) !== null },
      launchApp: (id) => apps.launch(id),
      onResult: (msg) => send(msg),
    })
    knownLaunch = knownOptions(launchTable(wm.kind), process.env.PATH, fs.existsSync)
    readCanHibernate() // em segundo plano; o ready espera o resultado
    log(`Som: ${audio.tool || 'sem pactl/wpctl'}; brilho: ${brightness.device || 'sem backlight'}; GPU: ${nvidiaSmi ? 'nvidia-smi' : 'sem nvidia-smi'}`)
    log(summaryLine())

    let opaqueCss = ''
    try { opaqueCss = fs.readFileSync(path.join(__dirname, 'opaque.css'), 'utf8') } catch {}
    const linux = settings.linuxSettings(config)
    // "Os dois" só com o X (recorte, sticky e foco por janela) e se não foi desligado (linux.dockWindow = false no config, ou NOTCH_DOCKWINDOW=0)
    dockWindowAvailable = limits.dock && limits.dockWindow && settings.dockWindowEnabled(config) && process.env.NOTCH_DOCKWINDOW !== '0'
    log(`Os dois (segunda janela): ${dockWindowAvailable ? 'disponível' : 'desligado'}`)
    const preload = path.join(__dirname, 'preload.js')
    notch = createNotchWindow({
      BrowserWindow, screen, conn, wm, compositor, log,
      url: DEV ? DEV_URL : APP_URL,
      preload,
      opaqueCss,
      zoom: zoomFor(currentNotch().size),
      offsetY: linux.offsetY,
      i3Socket,
      isOurs: (id) => ownIds().includes(id),
      onPointerOutside: () => send({ type: 'pointer', inside: false }),
    })
    const win = notch.win
    const own = notch

    // L3: lugar da janela (topo, ilha, base), telas, dock e aba Apps, reserva na base, tela cheia
    placement = createPlacement({
      screen, log, send,
      window: () => own,
      layout: () => settings.layoutOf(currentNotch()),
      dockWindow: () => (dockWin ? dockWin.window : null),
      offsetY: linux.offsetY,
      reservedDip: () => (reserve ? reserve.px / xScale() : 0),
      panels: () => ({ top: panels().top / xScale(), bottom: panels().bottom / xScale() }),
      load: () => settings.linuxPlace(settings.readConfig(paths.config)),
      save: (p) => settings.saveLinuxPlace(paths.config, p),
      button: async () => { const p = conn ? await conn.pointer() : null; return p ? p.button1 : null },
      onScreen: () => { if (fullscreen) fullscreen.refresh(); if (panelWatch) panelWatch.refresh() },
    })
    const windows = conn ? createWindows({ conn, ownId: ownIds, wm: wm.kind, log, onChange: () => { if (dock) dock.update() } }) : null
    dock = createDock({
      apps, windows, log, send,
      pinsFile: path.join(paths.data, 'apps.json'),
      toPng: (bgra, width, height) => { const img = nativeImage.createFromBitmap(bgra, { width, height }); return img.isEmpty() ? null : img.toPNG() },
      settings: currentNotch,
      foreground: async () => {
        if (!windows) return 0
        const a = await windows.active()
        return ownIds().includes(a) ? own.lastActive || 0 : a
      },
      keyboardOff: () => keyboardOffAll({ restore: false }),
      status: async () => dockStatusFrom(await network.controls().catch(() => null), await audio.controls().catch(() => null), await system.readBattery().catch(() => null), await vpn.activeCount().catch(() => 0)),
      canMinimize: wm.kind !== 'i3',
    })
    const ownReserve = reserve = createReserve({
      wm: wm.kind, conn, xid: () => own.xid, i3Socket, stateFile: path.join(paths.data, 'i3-gaps.json'), log,
      onCheck: (accepted) => { if (reserveRefused === accepted) { reserveRefused = !accepted; sendCapabilities(); sendLinuxDesktop() } },
    })
    await reserve.recover().catch((e) => log(`Reserva: ${e}`))
    if (conn) {
      fullscreen = createFullscreenWatch({
        conn, log,
        ownId: ownIds,
        display: notchScreenPixels,
        onChange: (hide) => {
          if (hide) { send({ type: 'pointer', inside: false }); if (dockWin && dockWin.window) send({ type: 'pointer', inside: false, surface: 'dock' }) } // recolhe o painel se estiver aberto
          power.onFullscreen(hide) // tela cheia cancela a contagem de energia
          updateSleep()
          own.setHidden(hide).catch((e) => log(`Tela cheia: ${e}`))
          const dw = dockWin && dockWin.window // as duas somem e voltam juntas
          if (dw) dw.setHidden(hide).catch((e) => log(`Tela cheia (dock): ${e}`))
        },
      })
    }
    for (const ev of /** @type {const} */ (['display-added', 'display-removed', 'display-metrics-changed'])) screen.on(/** @type {any} */ (ev), onDisplaysChanged)
    if (conn && wm.kind !== 'i3') {
      panelWatch = createPanelWatch({ conn, kind: wm.kind, own: ownIds, monitor: notchScreenPixels, ours: () => ownReserve.ours, onChange: () => { onPanelsChanged() }, log })
      await panelWatch.start().catch((e) => log(`Painéis: ${e}`)) // antes da nossa reserva: mede os painéis sem ela
    }
    await placement.restore()

    // Os dois: a segunda janela é a única que a página pode abrir (window.open('', 'notch-dock')); qualquer outra continua negada
    dockWin = createDockWindow({
      available: dockWindowAvailable,
      wanted: () => settings.bothOf(settings.notchSettings(config)) && !dockFellBack,
      uiReady: () => uiReady,
      fullscreen: () => Boolean(fullscreen && fullscreen.hidden),
      send, log,
      windowOptions: (size, pos) => windowOptions({ wm, compositor, preload }, size, pos, 'Notch 2.0 Dock'),
      size: () => own.size,
      pos: () => {
        const b = screen.getPrimaryDisplay().bounds
        return { x: b.x + Math.round((b.width - own.size.width) / 2), y: b.y + b.height - own.size.height }
      },
      wrap: (child) => {
        const w = createNotchWindow({
          BrowserWindow, screen, conn, wm, compositor, log,
          url: '', preload, opaqueCss, zoom: own.zoom, offsetY: 0, i3Socket,
          name: 'dock', existing: child,
          isOurs: (id) => ownIds().includes(id),
          onPointerOutside: () => send({ type: 'pointer', inside: false, surface: 'dock' }),
        })
        // a janela do dock nunca navega nem abre outras; se o renderer dela cair, ela é destruída e o dock-window.js pede de novo
        child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
        child.webContents.on('will-navigate', (event) => event.preventDefault())
        child.webContents.on('render-process-gone', (_e, details) => { log(`renderer do dock caiu (${details.reason})`); if (!child.isDestroyed()) child.destroy() })
        return w
      },
      onConfirmed: async () => {
        if (placement) await placement.restore() // o dock vai para a base da tela do notch e o notch fica acima da faixa dele
        syncReserve().catch((e) => log(`Reserva: ${e}`))
      },
      onFallback: () => {
        dockFellBack = true
        sendNotchSettings()
        applySettings().catch((e) => log(`Ajustes: ${e}`))
      },
    })
    const dockOwner = dockWin
    win.webContents.setWindowOpenHandler((details) => dockOwner.openHandler(details))
    win.webContents.on('did-create-window', (child) => dockOwner.adopt(child))
    win.webContents.on('will-navigate', (event, url) => { if (!(url.startsWith(APP_URL) || (DEV && url.startsWith(DEV_URL)))) event.preventDefault() })
    win.webContents.on('render-process-gone', (_e, details) => {
      log(`renderer caiu (${details.reason}): recarregando`)
      uiReady = false
      setTimeout(() => { if (!win.isDestroyed()) win.webContents.reload() }, 1000)
    })
    win.webContents.on('did-start-loading', () => { uiReady = false })
    win.webContents.once('did-finish-load', () => {
      own.show()
        .then(async () => {
          await syncReserve()
          if (fullscreen) await fullscreen.start()
        })
        .catch((e) => log(`mostrar janela: ${e}`))
    })
    ipcMain.on('notch:ui', (event, msg) => { if (fromOurPage(event)) onUiMessage(msg).catch((e) => log(`erro em ${msg && msg.type}: ${e}`)) })
    win.on('closed', () => { if (!quitting) app.quit() })

    claude.start()
    game.start()
    await applySettings()
    await win.loadURL(DEV ? DEV_URL : APP_URL)
  })

  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', (event) => {
    // Devolve o espaço reservado antes de sair (o gaps do i3 não volta sozinho); no máximo QUIT_RELEASE_MS
    if (!released && reserve && reserve.px > 0) {
      event.preventDefault()
      released = true
      const done = () => app.quit()
      Promise.race([reserve.release(), new Promise((r) => setTimeout(r, QUIT_RELEASE_MS))]).catch((e) => log(`Reserva: ${e}`)).finally(done)
      return
    }
    released = true
    quitting = true
    power.stop() // contagem de energia em andamento é cancelada ao fechar
    claude.stop()
    chat.stop('closed') // o claude -p em andamento é encerrado (a pergunta fica com "cancelada")
    if (displayTimer) clearTimeout(displayTimer)
    if (reservePlaceTimer) clearTimeout(reservePlaceTimer)
    for (const stop of [() => dockWin && dockWin.stop(), () => placement && placement.stop(), () => dock && dock.stop(), () => fullscreen && fullscreen.stop(), () => panelWatch && panelWatch.stop(), () => game.stop(), () => media.stop(), () => device.stop(), () => audio.stop(), () => network.stop(), () => vpn.stop(), () => bluetooth.stop(), () => queue.stop(), () => usage.stop(), () => agents.stop(), () => nekoSkins.stop()]) {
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
