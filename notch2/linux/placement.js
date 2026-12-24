// @ts-check
'use strict'
// Onde o notch está e a mensagem `placement` (formato da interface `Placement` de ui/src/lib/settings.ts).
//   Modo Notch: topo central da tela escolhida, ou o lugar salvo dela (deslizado no topo ou ilha flutuante), arrastando com o mouse.
//   Modo Dock: centro da base da tela (acima da reserva, se houver); não arrasta e não volta ao centro.
//   Os dois: o notch como no Modo Notch (mas nunca abaixo da faixa do dock) e o dock na segunda janela, parado no centro da base da MESMA tela
//            (acima da reserva, se houver); só o notch arrasta.
//   Painéis de outros programas (só fora do i3, panels.js): o notch começa logo abaixo do de cima e o dock para acima do de baixo.
//   Telas: a escolhida (`linux.screen`) ou a principal; "Outra tela" (screenMove) troca e grava. Posição por tela em `linux.places`.
//   Telas mudaram (monitor ligado/desligado, área útil mudou com a reserva): relê e põe a janela no lugar.
// Contas em drag.js e screens.js (puras). Quem usa: main.js.

const drag = require('./drag')
const screens = require('./screens')

/**
 * Mensagem `placement` (montada num lugar só: se o contrato mudar, muda aqui). Sem argumento: notch fixo no centro do topo.
 * @param {{ dx?: number, floating?: boolean, up?: boolean, dragging?: boolean, moved?: boolean, layout?: 'notch' | 'dock' }} [s]
 */
function placementMessage(s = {}) {
  const layout = s.layout === 'dock' ? 'dock' : 'notch'
  return {
    type: 'placement',
    dx: s.dx || 0,
    floating: Boolean(s.floating),
    up: Boolean(s.up),
    dragging: Boolean(s.dragging),
    moved: Boolean(s.moved),
    layout,
    edgeGap: drag.layoutMetrics(layout).edgeGap,
  }
}

/**
 * @param {{ screen: import('electron').Screen, window: () => ({ moveTo: (x: number, y: number) => Promise<void>, setStepped: (on: boolean) => void, size: { width: number, height: number }, zoom: number } | null),
 *           layout: () => 'notch' | 'dock', offsetY: number, reservedDip: () => number,
 *           panels?: () => drag.Edges,
 *           dockWindow?: () => ({ moveTo: (x: number, y: number) => Promise<void>, size: { width: number, height: number }, zoom: number } | null),
 *           load: () => { screen: string | null, places: Record<string, drag.SavedPlace> },
 *           save: (p: { screen: string | null, places: Record<string, drag.SavedPlace> }) => void,
 *           send: (m: object) => void, log: (m: string) => void, button: () => Promise<boolean | null>,
 *           onScreen?: (s: import('./screens').ScreenInfo) => void }} deps
 *   button: botão esquerdo apertado (X11 QueryPointer); null = não dá para saber. onScreen: a tela do notch mudou (tela cheia, reserva)
 *   panels: painéis de outros programas na tela do notch, em DIPs (ausente = nenhum)
 *   dockWindow: a janela do dock de "Os dois" (só depois de confirmada); null = não há segunda janela
 */
function createPlacement(deps) {
  const { screen, log } = deps
  let stored = deps.load()
  /** @type {import('./screens').ScreenInfo[]} */ let list = []
  /** @type {import('./screens').ScreenInfo | null} */ let current = null
  let dragging = false
  /** @type {import('./drag').Place} */ let place = { x: 0, y: 0, floating: false, up: false }
  let dx = 0
  let sentPlacement = ''
  let sentScreens = ''

  function readScreens() {
    const primary = screen.getPrimaryDisplay()
    list = screens.screenList(/** @type {any} */ (screen.getAllDisplays()), primary ? primary.id : null)
    const want = dragging && current ? current.key : stored.screen
    const next = screens.pickScreen(list, want)
    const changed = !current || !next || current.key !== next.key
    current = next
    if (changed && current && deps.onScreen) deps.onScreen(current)
    sendScreens()
  }

  /** Há a segunda janela (dock) na tela? Então o notch não passa da faixa dela */
  function dockWin() {
    return deps.dockWindow ? deps.dockWindow() : null
  }

  const panels = () => (deps.panels ? deps.panels() : undefined)

  function area() {
    if (!current) readScreens()
    const s = /** @type {import('./screens').ScreenInfo} */ (current)
    const w = deps.window()
    return dockWin() && w ? drag.areaAboveDock(s, w.zoom, panels()) : drag.screenArea(s, deps.reservedDip(), panels())
  }

  /** Os dois: o dock fica parado no centro da base da tela do notch (quem arrasta é só o notch) */
  async function moveDock() {
    const d = dockWin()
    if (!d || !current) return
    const a = drag.screenArea(current, deps.reservedDip(), panels())
    const r = drag.placeWindow({ cx: a.left + a.width / 2, top: a.bottom, floating: true, area: a, win: d.size, zoom: d.zoom, layout: 'dock' })
    await d.moveTo(r.left, r.top)
  }

  /** @param {{ cx: number, top: number, floating: boolean }} t */
  async function moveTo(t) {
    const w = deps.window()
    if (!w || !current) return
    const layout = deps.layout()
    const r = drag.placeWindow({ ...t, area: area(), win: w.size, zoom: w.zoom, layout, offsetY: deps.offsetY })
    place = r.place
    dx = r.dx
    w.setStepped(layout === 'notch' && !r.place.floating)
    await w.moveTo(r.left, r.top)
    sendPlacement()
    await moveDock()
  }

  function savedHere() {
    return current ? drag.validSaved(stored.places[current.key]) : null
  }

  function message() {
    const layout = deps.layout()
    return placementMessage({ dx, floating: place.floating, up: place.up, dragging, moved: layout === 'notch' && Boolean(savedHere()), layout })
  }

  /** @param {boolean} [force] */
  function sendPlacement(force = false) {
    const m = message()
    const sig = JSON.stringify(m)
    if (!force && sig === sentPlacement) return
    sentPlacement = sig
    deps.send(m)
  }

  /** @param {boolean} [force] */
  function sendScreens(force = false) {
    if (!current) return
    const m = screens.screensMessage(list, current.key)
    const sig = JSON.stringify(m)
    if (!force && sig === sentScreens) return
    sentScreens = sig
    deps.send(m)
  }

  /** Volta para o lugar certo (abrir, trocar de modo, tamanho, tela, reserva). Relê as telas antes */
  async function restore() {
    readScreens()
    if (!current) return
    await moveTo(drag.restoreTarget({ layout: deps.layout(), area: area(), saved: savedHere() }))
  }

  function persist() {
    try { deps.save(stored) } catch (e) { log(`Posição: ${e}`) }
  }

  const dragger = drag.createDrag({
    cursor: async () => {
      const p = screen.getCursorScreenPoint()
      return { x: p.x, y: p.y, button1: await deps.button() }
    },
    onMove: (p) => {
      const s = screens.screenAt(list, p)
      if (s && current && s.key !== current.key) { current = s; if (deps.onScreen) deps.onScreen(s); sendScreens() }
      const w = deps.window()
      if (!w) return
      moveTo(drag.dragTarget(p, area(), w.zoom)).catch((e) => log(`Arrastar: ${e}`))
    },
    onEnd: () => { finishDrag().catch((e) => log(`Arrastar: ${e}`)) },
    log,
  })

  /** dragStart da interface (no Modo Dock não arrasta) */
  function startDrag() {
    if (dragging || deps.layout() === 'dock') return
    dragging = true
    sendPlacement()
    dragger.start()
  }

  /** dragEnd da interface (ou o botão soltou) */
  function endDrag() {
    if (!dragger.stop() && dragging) finishDrag().catch((e) => log(`Arrastar: ${e}`))
  }

  /** Soltou: perto do centro do topo volta a "centralizado"; grava a posição e a tela */
  async function finishDrag() {
    if (!dragging) return
    dragging = false
    if (current) {
      const saved = drag.savedFromPlace(place, area())
      const places = { ...stored.places }
      if (saved) places[current.key] = saved; else delete places[current.key]
      stored = { screen: current.key, places }
      persist()
    }
    await restore()
    sendPlacement(true)
  }

  /** Menu "Voltar pro centro" (no Modo Dock não faz nada) */
  async function reset() {
    if (deps.layout() === 'dock' || !current) return
    const places = { ...stored.places }
    delete places[current.key]
    stored = { screen: current.key, places }
    persist()
    await restore()
    sendPlacement(true)
  }

  /** Menu "Outra tela": a da chave ou a próxima @param {string} [key] */
  async function moveToScreen(key) {
    if (dragging) return
    readScreens()
    const target = screens.nextScreen(list, current ? current.key : null, key)
    if (!target) return
    stored = { ...stored, screen: target.key }
    persist()
    await restore()
    sendPlacement(true)
    log(`Notch movido para a tela ${target.name} (${target.key})`)
  }

  /** Para o arrasto sem gravar (fechar o notch) */
  function stop() {
    dragging = false
    dragger.stop()
  }

  /** A interface recarregou: manda tudo de novo */
  function resend() {
    sendPlacement(true)
    sendScreens(true)
  }

  return {
    restore, startDrag, endDrag, reset, moveToScreen, stop, resend, message,
    get screen() { return current },
    get dragging() { return dragging },
  }
}

module.exports = { placementMessage, createPlacement }
