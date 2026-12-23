// @ts-check
'use strict'
// Tela cheia: o notch some enquanto a janela ativa está em tela cheia NA TELA DO NOTCH, e volta quando ela sai.
//   - Janela ativa = _NET_ACTIVE_WINDOW do root (evento PropertyNotify, sem consulta periódica).
//   - Tela cheia = _NET_WM_STATE da ativa com _NET_WM_STATE_FULLSCREEN (o evento da própria janela avisa F11 sem trocar de janela).
//   - Maximizada NÃO é tela cheia (_NET_WM_STATE_MAXIMIZED_* não conta), a mesma regra do host do Windows.
//   - Tela: o centro da janela ativa dentro do retângulo da tela do notch (pixels do X).
// Quem usa: main.js (esconde e mostra a janela por window.js). Funções puras exportadas para os testes.

/**
 * @typedef {{ x: number, y: number, width: number, height: number }} Rect
 */

/** O centro da janela está dentro da tela? (janela sem geometria conta como "nesta tela", como no Windows) @param {Rect | null} win @param {Rect} display */
function coversDisplay(win, display) {
  if (!win) return true
  const cx = win.x + win.width / 2
  const cy = win.y + win.height / 2
  return cx >= display.x && cx < display.x + display.width && cy >= display.y && cy < display.y + display.height
}

/** O id (ou a lista de ids) das janelas do notch: em Os dois são duas @param {number | number[]} own */
const ownIds = (own) => (Array.isArray(own) ? own : [own])

/**
 * Decide se o notch some.
 * @param {{ active: number, own: number | number[], states: number[], fullscreenAtom: number, rect: Rect | null, display: Rect }} s
 */
function shouldHide({ active, own, states, fullscreenAtom, rect, display }) {
  if (!active || ownIds(own).includes(active)) return false
  if (!states.includes(fullscreenAtom)) return false
  return coversDisplay(rect, display)
}

/**
 * @param {{ conn: import('./wm/x11').XConnection, ownId: () => number | number[], display: () => Rect, onChange: (hidden: boolean) => void, log: (m: string) => void }} deps
 *   display: retângulo da tela do notch em pixels do X; onChange: chamado só quando muda
 */
function createFullscreenWatch({ conn, ownId, display, onChange, log }) {
  let hidden = false
  let active = 0
  /** @type {(() => void) | null} */ let stopActive = null
  /** @type {(() => void) | null} */ let stopRoot = null
  let activeAtom = 0
  let stateAtom = 0
  let fullscreenAtom = 0
  let pending = Promise.resolve()

  async function evaluate() {
    try {
      const states = active ? await conn.getCardinals(active, '_NET_WM_STATE') : []
      const isFs = states.includes(fullscreenAtom)
      const rect = isFs && active ? await conn.geometry(active) : null
      const hide = shouldHide({ active, own: ownId(), states, fullscreenAtom, rect, display: display() })
      if (hide === hidden) return
      hidden = hide
      log(`Tela cheia na tela do notch: ${hide ? 'sim' : 'não'}`)
      onChange(hide)
    } catch (e) { log(`Tela cheia: ${e instanceof Error ? e.message : e}`) }
  }

  /** Passa a observar a nova janela ativa (a nossa não conta: o notch ativo para digitar não muda nada) */
  async function retarget() {
    const [id] = await conn.getCardinals(conn.root, '_NET_ACTIVE_WINDOW')
    if (ownIds(ownId()).includes(id)) return
    if (id !== active) {
      if (stopActive) { stopActive(); stopActive = null }
      active = id || 0
      if (active) {
        stopActive = conn.watchWindow(active, (ev) => {
          if (ev.atom === stateAtom) queue(evaluate)
        })
      }
    }
    await evaluate()
  }

  /** Uma avaliação por vez (eventos em rajada não se atropelam) @param {() => Promise<void>} job */
  function queue(job) {
    pending = pending.then(job, job)
    return pending
  }

  async function start() {
    if (stopRoot) return
    activeAtom = await conn.atom('_NET_ACTIVE_WINDOW')
    stateAtom = await conn.atom('_NET_WM_STATE')
    fullscreenAtom = await conn.atom('_NET_WM_STATE_FULLSCREEN')
    stopRoot = conn.watchRoot((ev) => { if (ev.atom === activeAtom) queue(retarget) })
    await queue(retarget)
  }

  function stop() {
    if (stopRoot) { stopRoot(); stopRoot = null }
    if (stopActive) { stopActive(); stopActive = null }
    active = 0
    if (hidden) { hidden = false; onChange(false) }
  }

  /** A tela do notch mudou (outra tela, monitor novo): decide de novo */
  function refresh() { return queue(evaluate) }

  return { start, stop, refresh, get hidden() { return hidden } }
}

module.exports = { coversDisplay, shouldHide, createFullscreenWatch }
