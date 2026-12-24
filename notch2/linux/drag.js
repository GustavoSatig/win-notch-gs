// @ts-check
'use strict'
// Posição do notch e arrasto (contas portadas do placement.ps1 do Windows; tudo em DIPs da tela do notch).
//   Modo Notch: o notch desliza no topo ou vira ilha flutuante (solto a SNAP_Y ou mais do topo). Perto da borda da tela a janela
//   para e o notch anda dentro dela (dx, px de CSS, que a interface usa para desenhar fora do centro).
//   Modo Dock: sempre no centro da base da tela (não arrasta).
//   Posição salva em fração da tela (0 a 1) por tela; perto do centro do topo volta a ser "centralizado" (sem posição salva).
// Arrasto: a interface manda dragStart; o host segue o cursor (timer só durante o arrasto) até o botão soltar ou chegar dragEnd.

const SNAP_Y = 60 // solto a menos disso do topo (DIPs) gruda no topo
const CENTER_SNAP = 24 // no topo, a menos disso do centro (DIPs) volta a ser "centralizado"
const EDGE_MARGIN = 90 // o centro do notch fica a pelo menos isso da borda (DIPs, antes do zoom)
const ISLAND_TOP = 30 // folga entre o notch e a borda da janela (px de CSS; GLOW_MARGIN da interface)
const PILL_H = 34 // altura do notch fechado (px de CSS); o cursor fica no meio dele ao arrastar
const DOCK_EDGE_GAP = 6 // modo dock: folga até a borda da tela (px de CSS)
const DOCK_PILL_H = 40 // modo dock: altura do notch fechado (px de CSS)
const DOCK_RESERVE_EXTRA = 4 // folga da faixa do dock em Os dois (a mesma da reserva, reserve.js)
const DRAG_MS = 16 // passo do arrasto
const DRAG_GRACE_MS = 300 // o botão pode ainda não aparecer apertado logo no começo

/**
 * @typedef {'notch' | 'dock'} Layout
 * @typedef {{ left: number, top: number, width: number, bottom: number }} Area tela do notch em DIPs; bottom = base útil
 * @typedef {{ top: number, bottom: number }} Edges painéis de outros programas na tela do notch (DIPs); no i3 sempre zero
 * @typedef {{ x: number, y: number, floating: boolean, up: boolean }} Place centro (x) e topo do notch (y), em DIPs
 * @typedef {{ x: number, y: number, floating: boolean }} SavedPlace fração da tela (0 a 1)
 */

/** @type {Edges} */
const NO_EDGES = { top: 0, bottom: 0 }

/** @param {Layout} layout */
function layoutMetrics(layout) {
  return layout === 'dock' ? { edgeGap: DOCK_EDGE_GAP, pillH: DOCK_PILL_H } : { edgeGap: ISLAND_TOP, pillH: PILL_H }
}

/**
 * Área da tela para o notch: topo e laterais da tela inteira (no i3 o notch fica por cima das barras), base = base útil.
 * Fora do i3 os painéis de outros programas saem da área: o notch começa abaixo do de cima e o dock para acima do de baixo.
 * A reserva do próprio dock não conta (senão ele subiria sozinho a cada reserva): devolve o que a área útil já perdeu por ela.
 * @param {{ bounds: { x: number, y: number, width: number, height: number }, workArea: { x: number, y: number, width: number, height: number } }} screen
 * @param {number} [reservedDip] o que o notch reservou na base (DIPs)
 * @param {Edges} [panels]
 * @returns {Area}
 */
function screenArea(screen, reservedDip = 0, panels = NO_EDGES) {
  const b = screen.bounds
  const w = screen.workArea
  const fullBottom = b.y + b.height
  const workBottom = Math.min(fullBottom, w.y + w.height)
  const giveBack = Math.min(Math.max(0, reservedDip), Math.max(0, fullBottom - workBottom))
  return { left: b.x, top: b.y + panels.top, width: b.width, bottom: Math.min(workBottom + giveBack, fullBottom - panels.bottom) }
}

/**
 * Os dois: a faixa (DIPs) que o dock ocupa na base da tela e que o notch solto embaixo não pode invadir.
 * @param {number} zoom
 */
function dockStripDip(zoom) {
  return Math.ceil((DOCK_PILL_H + DOCK_EDGE_GAP + DOCK_RESERVE_EXTRA) * zoom)
}

/**
 * Área do NOTCH em Os dois: a base é a de cima da faixa do dock (reservada ou não), sem devolver o que a reserva tirou.
 * @param {Parameters<typeof screenArea>[0]} screen @param {number} zoom @param {Edges} [panels] @returns {Area}
 */
function areaAboveDock(screen, zoom, panels = NO_EDGES) {
  const a = screenArea(screen, 0, panels)
  const fullBottom = screen.bounds.y + screen.bounds.height
  return { ...a, bottom: Math.max(a.top, Math.min(a.bottom, fullBottom - panels.bottom - dockStripDip(zoom))) }
}

/**
 * Põe o notch com o centro em cx e o topo em top: devolve o canto da janela, o lugar do notch e o dx.
 * @param {{ cx: number, top: number, floating: boolean, area: Area, win: { width: number, height: number }, zoom: number, layout: Layout, offsetY?: number }} o
 *   offsetY: deslocamento do config (`linux.offsetY`), só para o notch colado no topo
 */
function placeWindow({ cx, top, floating, area, win, zoom, layout, offsetY = 0 }) {
  const { edgeGap, pillH } = layoutMetrics(layout)
  const gapPx = edgeGap * zoom
  const margin = EDGE_MARGIN * zoom
  const screenL = area.left
  const screenR = area.left + area.width
  const screenT = area.top
  const bottom = area.bottom
  const x = Math.max(screenL + margin, Math.min(screenR - margin, cx))
  const left = Math.max(screenL, Math.min(screenR - win.width, x - win.width / 2))
  let winTop = screenT + (floating ? 0 : offsetY)
  let up = false
  let y = screenT
  if (floating) {
    const pillPx = pillH * zoom
    up = top + pillPx / 2 > (screenT + bottom) / 2 // metade de baixo: o painel abre para cima (notch no pé da janela)
    if (up) {
      const t = Math.min(top, bottom - pillPx - gapPx)
      winTop = Math.max(screenT, t + pillPx + gapPx - win.height)
      y = winTop + win.height - pillPx - gapPx
    } else {
      winTop = Math.max(screenT, Math.min(bottom - win.height, top - gapPx))
      y = winTop + gapPx
    }
  }
  return {
    left: Math.round(left),
    top: Math.round(winTop),
    place: /** @type {Place} */ ({ x, y, floating, up }),
    dx: Math.round((x - (left + win.width / 2)) / zoom),
  }
}

/**
 * Para onde o notch vai ao abrir, trocar de modo ou de tela: dock = centro da base; posição salva; ou centro do topo.
 * @param {{ layout: Layout, area: Area, saved: SavedPlace | null }} o
 */
function restoreTarget({ layout, area, saved }) {
  const center = area.left + area.width / 2
  if (layout === 'dock') return { cx: center, top: area.bottom, floating: true }
  if (saved) return { cx: area.left + saved.x * area.width, top: area.top + saved.y * (area.bottom - area.top), floating: saved.floating }
  return { cx: center, top: area.top, floating: false }
}

/** Arrastando: o cursor (DIPs) fica no meio do notch fechado @param {{ x: number, y: number }} cursor @param {Area} area @param {number} zoom */
function dragTarget(cursor, area, zoom) {
  const top = cursor.y - (PILL_H / 2) * zoom
  return { cx: cursor.x, top, floating: top - area.top >= SNAP_Y }
}

/**
 * Soltou: perto do centro do topo volta a "centralizado" (null); senão a posição em fração da tela (4 casas).
 * @param {Place} place @param {Area} area @returns {SavedPlace | null}
 */
function savedFromPlace(place, area) {
  const center = area.left + area.width / 2
  if (!place.floating && Math.abs(place.x - center) < CENTER_SNAP) return null
  const r4 = (/** @type {number} */ v) => Math.round(v * 10000) / 10000
  const h = Math.max(1, area.bottom - area.top)
  return {
    x: r4(Math.min(1, Math.max(0, (place.x - area.left) / Math.max(1, area.width)))),
    y: r4(Math.min(1, Math.max(0, (place.y - area.top) / h))),
    floating: Boolean(place.floating),
  }
}

/** Posição salva válida (x e y de 0 a 1) ou null @param {unknown} p @returns {SavedPlace | null} */
function validSaved(p) {
  if (!p || typeof p !== 'object') return null
  const o = /** @type {Record<string, unknown>} */ (p)
  const ok = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
  return ok(o.x) && ok(o.y) ? { x: Number(o.x), y: Number(o.y), floating: o.floating === true } : null
}

/**
 * Timer do arrasto: chama onMove com o cursor a cada passo e onEnd quando o botão solta (ou stop()).
 * @param {{ cursor: () => Promise<{ x: number, y: number, button1: boolean | null }>, onMove: (p: { x: number, y: number }) => void,
 *           onEnd: () => void, log?: (m: string) => void, intervalMs?: number, now?: () => number }} deps
 *   cursor: posição em DIPs; button1 null = não dá para saber (sem X): só o dragEnd da interface termina
 */
function createDrag({ cursor, onMove, onEnd, log = () => {}, intervalMs = DRAG_MS, now = Date.now }) {
  /** @type {NodeJS.Timeout | null} */ let timer = null
  let busy = false
  let seenDown = false
  let startedAt = 0

  async function tick() {
    if (busy || !timer) return
    busy = true
    try {
      const c = await cursor()
      if (!timer) return
      if (c.button1 === true) seenDown = true
      if (c.button1 === false && (seenDown || now() - startedAt > DRAG_GRACE_MS)) { stop(); return }
      onMove({ x: c.x, y: c.y })
    } catch (e) { log(`Arrastar: ${e}`); stop() } finally { busy = false }
  }

  function start() {
    if (timer) return false
    seenDown = false
    startedAt = now()
    timer = setInterval(tick, intervalMs)
    return true
  }

  /** Termina o arrasto (botão solto, dragEnd ou erro); avisa uma vez */
  function stop() {
    if (!timer) return false
    clearInterval(timer)
    timer = null
    onEnd()
    return true
  }

  return { start, stop, get active() { return Boolean(timer) } }
}

module.exports = {
  SNAP_Y, CENTER_SNAP, EDGE_MARGIN, ISLAND_TOP, PILL_H, DOCK_EDGE_GAP, DOCK_PILL_H,
  layoutMetrics, screenArea, dockStripDip, areaAboveDock, placeWindow, restoreTarget, dragTarget, savedFromPlace, validSaved, createDrag,
}
