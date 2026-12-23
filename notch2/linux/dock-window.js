// @ts-check
'use strict'
// Modo "Os dois" no Linux: a segunda janela (a do dock). Um programa só, uma página só: a própria página abre a janela com
// window.open('', 'notch-dock', 'popup') e desenha o dock lá dentro por portal do React (ui/src/hooks/use-dock-window.ts).
// Fluxo (o mesmo do host do Windows, host/dock-window.ps1):
//   settings pedem "Os dois" -> dockWindow { state: 'ready' } -> a página chama window.open -> setWindowOpenHandler aceita SÓ o nome
//   'notch-dock' com endereço vazio e manda as opções da janela -> did-create-window entrega a BrowserWindow -> a página prepara o documento
//   e manda dockWindowOpened { ok } -> com ok a janela vai para a base e aparece; sem resposta em 5 s (ou ok = false) volta para Notch só na memória.
// A janela é criada pela mesma função da principal (window.js, name 'dock'): recorte, teclado e tela cheia por janela.
// Sem o X, sem janela nova ou sem a capacidade (`available` false) nada disso acontece: o Linux segue com um modo por vez.
// Quem usa: main.js. Mensagens: dockWindow (para a interface) · dockWindowOpened (da interface).

const DOCK_WINDOW_NAME = 'notch-dock' // nome que a interface dá à segunda janela no window.open
const OPEN_WAIT_MS = 5000 // tempo para a interface abrir a janela (dockWindowOpened); sem resposta, volta para Notch na memória
const LOST_RETRY_MAX = 3 // a janela do dock sumiu sozinha: pede de novo até isso (zera quando a interface abre)
const LOST_RETRY_MS = 300

/** window.open da página: só vale o nome 'notch-dock' com endereço vazio (ou about:blank). Função pura @param {string} name @param {string} url */
function isDockRequest(name, url) {
  return name === DOCK_WINDOW_NAME && (url === '' || url === 'about:blank')
}

/**
 * @typedef {ReturnType<typeof import('./window').createNotchWindow>} SurfaceWindow
 * @param {{ available: boolean, wanted: () => boolean, uiReady: () => boolean, fullscreen: () => boolean, send: (m: object) => void, log: (m: string) => void,
 *           windowOptions: (size: { width: number, height: number }, pos: { x: number, y: number }) => object,
 *           size: () => { width: number, height: number }, pos: () => { x: number, y: number },
 *           wrap: (child: import('electron').BrowserWindow) => SurfaceWindow,
 *           onConfirmed: () => void | Promise<void>, onFallback: (why: string) => void,
 *           setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout }} deps
 *   uiReady: a página já mandou `ready` (antes disso o aviso se perderia e o prazo de 5 s começaria cedo demais)
 *   available: o host sabe abrir a segunda janela (X + Electron; é a capacidade dockWindow); wanted: os ajustes pedem "Os dois" agora;
 *   fullscreen: tela cheia na tela do notch (a janela só aparece quando sair); wrap: cria a janela do notch.js em cima da BrowserWindow;
 *   onConfirmed: o dock está na tela (reposicionar, reservar); onFallback: voltar para Notch só na memória
 */
function createDockWindow(deps) {
  const { log } = deps
  const setTimer = deps.setTimer || setTimeout
  const clearTimer = deps.clearTimer || clearTimeout
  /** @type {SurfaceWindow | null} */ let current = null
  /** @type {import('electron').BrowserWindow | null} */ let native = null
  let announced = false // o `ready` já foi mandado e a janela ainda não foi dispensada
  let confirmed = false // a página abriu a janela (dockWindowOpened ok) e ela está na tela
  let retries = 0
  let expectedClose = false
  /** @type {ReturnType<typeof setTimeout> | null} */ let openTimer = null
  /** @type {ReturnType<typeof setTimeout> | null} */ let retryTimer = null

  const active = () => deps.available && deps.wanted()

  function stopOpenTimer() {
    if (openTimer) { clearTimer(openTimer); openTimer = null }
  }

  function startOpenTimer() {
    stopOpenTimer()
    openTimer = setTimer(() => {
      openTimer = null
      if (active() && !confirmed) fallback(`a interface não abriu a janela do dock em ${OPEN_WAIT_MS / 1000} s`)
    }, OPEN_WAIT_MS)
  }

  /** Volta para Notch só na memória (o config.json não muda: da próxima vez o notch tenta de novo) @param {string} why */
  function fallback(why) {
    log(`Dock: ${why}; voltando para Notch só na memória`)
    destroyWindow()
    announced = false
    deps.send({ type: 'dockWindow', state: 'off' })
    deps.onFallback(why)
  }

  function destroyWindow() {
    stopOpenTimer()
    if (retryTimer) { clearTimer(retryTimer); retryTimer = null }
    const w = current
    const n = native
    current = null
    native = null
    confirmed = false
    if (!w && !n) return
    expectedClose = true
    try { if (w) w.destroy(); else if (n && !n.isDestroyed()) n.destroy() } catch (e) { log(`Dock (destruir): ${e}`) }
    expectedClose = false
    log('Dock: janela destruída')
  }

  /**
   * Põe a janela no estado dos ajustes: cria o pedido em "Os dois" (manda `ready`), destrói fora dele. `resend`: a página recarregou e pergunta de novo.
   * @param {{ resend?: boolean }} [o]
   */
  function sync({ resend = false } = {}) {
    if (active()) {
      if (!deps.uiReady()) return // a página ainda não carregou: o `ready` dela chama sync de novo
      if (!announced) {
        announced = true
        retries = 0
        deps.send({ type: 'dockWindow', state: 'ready' })
        startOpenTimer()
      } else if (resend) {
        deps.send({ type: 'dockWindow', state: 'ready' })
        if (!confirmed) startOpenTimer()
      }
    } else if (announced || current) {
      destroyWindow()
      announced = false
      deps.send({ type: 'dockWindow', state: 'off' })
    }
  }

  /**
   * setWindowOpenHandler da página principal: aceita só o pedido do dock, uma janela por vez.
   * @param {{ url: string, frameName: string }} details @returns {{ action: 'allow', overrideBrowserWindowOptions: object } | { action: 'deny' }}
   */
  function openHandler(details) {
    if (!(announced && active() && isDockRequest(String(details.frameName || ''), String(details.url || '')))) {
      log('Janela nova bloqueada')
      return { action: 'deny' }
    }
    if (current || native) destroyWindow() // a página pediu de novo (não achou a antiga): fica só a nova
    return { action: 'allow', overrideBrowserWindowOptions: deps.windowOptions(deps.size(), deps.pos()) }
  }

  /** did-create-window: a janela do window.open nasceu @param {import('electron').BrowserWindow} child */
  function adopt(child) {
    if (!announced || !active()) { try { child.destroy() } catch {} ; return }
    native = child
    current = deps.wrap(child)
    child.on('closed', () => {
      if (native !== child) return
      current = null
      native = null
      confirmed = false
      if (expectedClose || !announced) return
      log('Dock: a janela do dock foi fechada de fora')
      lost()
    })
    log('Dock: janela criada')
  }

  /** A janela sumiu sem o host pedir: avisa a página e pede de novo (até LOST_RETRY_MAX) */
  function lost() {
    stopOpenTimer()
    deps.send({ type: 'dockWindow', state: 'off' })
    retries++
    if (retries > LOST_RETRY_MAX || !active()) { fallback('a janela do dock caiu de novo'); return }
    retryTimer = setTimer(() => {
      retryTimer = null
      if (!active()) return
      deps.send({ type: 'dockWindow', state: 'ready' })
      startOpenTimer()
    }, LOST_RETRY_MS)
  }

  /** dockWindowOpened da interface: abriu (ok) ou não (a causa vai para o log da própria interface) @param {boolean} ok */
  async function opened(ok) {
    if (!announced || !active()) return
    stopOpenTimer()
    if (!ok) { fallback('a interface não conseguiu abrir a janela do dock'); return }
    const w = current
    if (!w) { fallback('a interface disse que abriu a janela do dock, mas ela não existe'); return }
    const first = !confirmed
    confirmed = true
    retries = 0
    // a página reescreveu o documento da janela: zoom e CSS opaco entram de novo
    w.applyPageStyle()
    if (first) {
      try {
        await deps.onConfirmed() // põe o dock no lugar antes de aparecer
        await w.show()
        if (deps.fullscreen()) await w.setHidden(true)
        log('Dock: janela do dock aberta')
      } catch (e) { log(`Dock (mostrar): ${e}`) }
    } else {
      await deps.onConfirmed()
    }
  }

  function stop() {
    destroyWindow()
    announced = false
  }

  return {
    sync, openHandler, adopt, opened, stop,
    /** a janela do dock, só depois de confirmada (antes disso ela existe mas não está na tela) */
    get window() { return confirmed ? current : null },
    /** a janela existe (confirmada ou não) */
    get any() { return current },
    get confirmed() { return confirmed },
    get announced() { return announced },
  }
}

module.exports = { createDockWindow, isDockRequest, DOCK_WINDOW_NAME, OPEN_WAIT_MS, LOST_RETRY_MAX }
