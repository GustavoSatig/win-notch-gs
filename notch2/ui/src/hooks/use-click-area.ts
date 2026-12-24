import { useCallback, useEffect, useRef } from 'react'
import type { DockStackCard } from '../components/dock-stack'
import { send } from '../lib/bridge'
import { boxOf, dockBounds, islandBounds, mergeRects, thinBounds, GLOW_MARGIN, type DockBase, type Rect } from '../lib/bounds'
import { SIZES, type Mode } from '../lib/notch-modes'
import { useWindowView } from './use-surface-window'

const HIDDEN_TIGHT_MS = 450 // depois da animação, a área clicável encolhe para só o mascote

/** Tamanho da janela (a principal, ou a do dock no modo "Os dois") */
export const view = (win: Window = window) => ({ w: win.innerWidth, h: win.innerHeight })

// Modo Notch: avisa o host qual retângulo da janela é do notch (fora dele os cliques atravessam). Cálculo em lib/bounds.ts
// thin: Modo fino em repouso, a área é só a linha e o brilho dela (thinBounds)
function reportBounds(w: number, h: number, dx: number, floating: boolean, up: boolean, edge: number, tight = false, thin = false) {
  send({ type: 'bounds', ...(thin ? thinBounds(w, h, dx, floating, up, edge, view()) : islandBounds(w, h, dx, floating, up, edge, tight, view())) })
}

// Modo Dock: base e cartão em retângulos separados (rects); x, y, w, h = o que contém os dois.
// `surface: 'dock'` (só na janela do dock de "Os dois") leva a área para a janela certa; sem ele vale a principal
function reportDockRects(rects: Rect[], surface?: 'dock') {
  send({ type: 'bounds', ...boxOf(rects), rects, ...(surface ? { surface } : null) })
}

interface Params {
  docked: boolean
  mode: Mode
  size: { w: number; h: number; r: number }
  /** centro horizontal do notch (deslocamento do meio da janela) */
  placeDx: number
  dx: number
  floating: boolean
  up: boolean
  gap: number
  /** tamanho P/M/G dos Ajustes (muda o zoom: a área é refeita) */
  sizeSetting: string
  dockEdge: 'top' | 'bottom'
  dockBaseKind: 'dock' | 'neko'
  closedW: number
  dockCard: DockStackCard | null
  /** 'dock' = a instância da janela do dock de "Os dois" (área em `surface: 'dock'`, medida na janela `win`); ausente = a janela principal */
  surface?: 'dock'
  win?: Window
  /** false = não faz nada (a janela do dock ainda não existe) */
  enabled?: boolean
  /** dock escondido (esconder sozinho): a área é só a faixa da borda */
  hidden?: boolean
  /** px a mais da área do dock para dentro da tela (ícones que crescem, só com o mouse nele) */
  pop?: number
}

// Área clicável da janela (fora dela o clique atravessa): avisa o host. Retorna:
//   settleDock = fim da animação do dock (a área vira a exata); settleIsland = o mesmo no Modo Notch
export function useClickArea({ docked, mode, size, placeDx, dx, floating, up, gap, sizeSetting, dockEdge, dockBaseKind, closedW, dockCard, surface, win = window, enabled = true, hidden = false, pop = 0 }: Params) {
  // O tamanho da janela do dock entra na conta e a refaz quando ele muda (a janela de "Os dois" pode ganhar o tamanho depois de aberta)
  const winView = useWindowView(win)
  // Modo Dock: retângulos do tamanho atual, os exatos do fim da animação e o último mandado
  const dockShape = useRef<{ rects: Rect[]; exact: Rect[]; sent: string }>({ rects: [], exact: [], sent: '' })
  const lastSize = useRef(SIZES.closed)

  useEffect(() => {
    if (surface) return // a janela do dock não é a que responde ao host (ready, wake) nem tem a área inicial do notch
    send({ type: 'ready', wakeAck: true }) // responde o wake do host depois do sono (use-wake.ts)
    reportBounds(SIZES.closed.w, SIZES.closed.h, 0, false, false, GLOW_MARGIN)
  }, [surface])

  // Modo Notch: cresce antes da animação; encolhe no fim (settleIsland).
  // Também é refeita quando o notch muda de lugar ou de tamanho (P/M/G: o host trocou o zoom)
  useEffect(() => {
    if (docked || surface) return // Modo Dock: retângulos separados (efeito abaixo)
    const prev = lastSize.current
    reportBounds(Math.max(prev.w, size.w), Math.max(prev.h, size.h), placeDx, floating, up, gap)
    lastSize.current = size
    // Mascote pendurado ou linha do Modo fino: só eles recebem o mouse (o resto do topo fica livre para clicar no que estiver embaixo)
    if (mode !== 'hidden' && mode !== 'thin') return
    const timer = window.setTimeout(() => reportBounds(size.w, size.h, placeDx, floating, up, gap, true, mode === 'thin'), HIDDEN_TIGHT_MS)
    return () => window.clearTimeout(timer)
  }, [size, placeDx, floating, up, gap, sizeSetting, mode, docked, surface])
  const settleIsland = useCallback(
    () => reportBounds(lastSize.current.w, lastSize.current.h, placeDx, floating, up, gap, mode === 'hidden' || mode === 'thin', mode === 'thin'),
    [placeDx, floating, up, gap, mode],
  )

  // Modo Dock: base (dock ou Neko sentado) e cartão em retângulos separados; ao lado de um menu estreito o clique atravessa.
  // Cresce antes da animação (união do tamanho anterior com o novo, peça por peça) e fica exata no fim
  // (fim da animação do DockStack ou HIDDEN_TIGHT_MS; Neko sentado sozinho: só ele recebe o mouse)
  const cardW = dockCard ? dockCard.w : 0
  const cardH = dockCard ? dockCard.h : 0
  const cardCx = dockCard ? dockCard.cx : null
  const hasCard = dockCard !== null
  const sendDockRects = useCallback((rects: Rect[]) => {
    const key = JSON.stringify(rects)
    if (!rects.length || key === dockShape.current.sent) return
    dockShape.current.sent = key
    reportDockRects(rects, surface)
  }, [surface])
  const settleDock = useCallback(() => sendDockRects(dockShape.current.exact), [sendDockRects])
  useEffect(() => {
    if (!docked || !enabled) {
      dockShape.current = { rects: [], exact: [], sent: '' }
      return
    }
    const base: DockBase = dockBaseKind === 'dock' ? { kind: 'dock', w: closedW } : { kind: 'neko' }
    const c = hasCard ? { w: cardW, h: cardH, cx: cardCx } : null
    const next = dockBounds({ base, card: c, dx, tight: false, view: winView, edge: dockEdge, hidden, pop }).rects
    dockShape.current.exact = dockBounds({ base, card: c, dx, tight: base.kind === 'neko' && !c, view: winView, edge: dockEdge, hidden, pop }).rects
    dockShape.current.sent = '' // muda de tamanho (P/M/G) também refaz: o host aplica o zoom novo
    sendDockRects(mergeRects(dockShape.current.rects, next))
    dockShape.current.rects = next
    const timer = window.setTimeout(settleDock, HIDDEN_TIGHT_MS)
    return () => window.clearTimeout(timer)
  }, [docked, enabled, winView, dockEdge, dockBaseKind, closedW, hasCard, cardW, cardH, cardCx, dx, sizeSetting, hidden, pop, sendDockRects, settleDock])

  return { settleDock, settleIsland }
}
