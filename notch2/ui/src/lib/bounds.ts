// Área clicável da janela do notch (mensagem bounds): fora dela os cliques atravessam para a janela de baixo.
// Funções puras em px de CSS (view = tamanho da janela): rodam também no node --test (tools/testes/bounds.test.mjs)
import { DOCK_BASE_GAP, DOCK_CARD_GAP, DOCK_H, DOCK_SIDE_HIT, type DockEdge } from './dock'
import { wakeStrip } from './dock-autohide'

export const SHOULDER = 10 // curva invertida que "derrete" o notch na borda de cima da tela
export const GLOW_MARGIN = 30 // espaço do brilho em volta: entra na área clicável da janela (na ilha, também em cima)

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface View {
  w: number
  h: number
}

/** Centro do notch na janela: meio + dx (host), sem deixar um notch largo sair pela lateral */
export function notchCenter(dx: number, w: number, view: View) {
  const half = w / 2 + SHOULDER
  return Math.min(Math.max(view.w / 2 + dx, half), view.w - half)
}

/**
 * Modo Notch: um retângulo só (ilha abrindo para cima: o notch fica no pé da janela; tight: só o notch, sem a margem do brilho;
 * edge: folga entre o notch e a borda da janela do lado da tela, 30 normalmente e 6 no modo dock)
 */
export function islandBounds(w: number, h: number, dx: number, floating: boolean, up: boolean, edge: number, tight: boolean, view: View): Rect {
  const fullW = tight ? w : w + 2 * (SHOULDER + GLOW_MARGIN)
  const fullH = tight ? h : h + (floating ? GLOW_MARGIN + edge : GLOW_MARGIN)
  // tight: só o notch, no lugar dele (com a folga da borda quando está flutuando, como no modo dock)
  const tightOffset = tight && floating ? edge : 0
  return {
    x: Math.round(notchCenter(dx, w, view) - fullW / 2),
    y: up ? Math.round(view.h - fullH - tightOffset) : tightOffset,
    w: Math.round(fullW),
    h: Math.round(fullH),
  }
}

/** Modo fino: a margem do brilho em volta da linha, dos lados e do lado de dentro da tela (o lado da borda não tem) */
export const THIN_GLOW = 6

/**
 * Modo fino (Modo Notch): a área clicável é a linha mais a margem do brilho dela, nada mais (o resto do topo fica livre para clicar no que está embaixo).
 * A margem de baixo (de cima, na ilha da metade de baixo da tela) é do elemento da interface também (padding do invólucro), então o mouse nela conta como estar na linha.
 * edge: folga entre a linha e a borda da janela do lado da tela (a mesma de islandBounds)
 */
export function thinBounds(w: number, h: number, dx: number, floating: boolean, up: boolean, edge: number, view: View): Rect {
  const fullW = w + 2 * THIN_GLOW
  const fullH = h + THIN_GLOW
  // topo da linha na janela: ilha de baixo = no pé da janela; ilha de cima = a folga da borda; encostada = 0
  const boxTop = up ? view.h - edge - h : floating ? edge : 0
  return {
    x: Math.round(notchCenter(dx, w, view) - fullW / 2),
    y: Math.max(0, Math.round(up ? boxTop - THIN_GLOW : boxTop)),
    w: Math.round(fullW),
    h: Math.round(fullH),
  }
}

/** Base do Modo Dock: o dock (largura do conteúdo) ou o Neko sentado (30 x 24) */
export type DockBase = { kind: 'dock'; w: number } | { kind: 'neko' }
/** Cartão em cima do dock: tamanho e, nos menus de app e do "^", o centro do ícone (px da janela) */
export interface DockCard {
  w: number
  h: number
  cx?: number | null
}

export const NEKO_SEAT = { w: 30, h: 24 }
/** Neko pendurado (dock no topo): o mesmo tamanho do Neko do Modo Notch */
export const NEKO_HANG = { w: 30, h: 22 }

/** Retângulo cortado à janela (null se não sobra nada) */
function clip(r: Rect, view: View): Rect | null {
  const x = Math.max(0, Math.round(r.x))
  const y = Math.max(0, Math.round(r.y))
  const right = Math.min(view.w, Math.round(r.x + r.w))
  const bottom = Math.min(view.h, Math.round(r.y + r.h))
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null
}

/** Retângulo que contém todos */
export function boxOf(rects: Rect[]): Rect {
  if (!rects.length) return { x: 0, y: 0, w: 1, h: 1 }
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  const right = Math.max(...rects.map((r) => r.x + r.w))
  const bottom = Math.max(...rects.map((r) => r.y + r.h))
  return { x, y, w: right - x, h: bottom - y }
}

/** Centro do cartão: o do ícone nos menus (ou o da janela), preso para o cartão caber na janela */
export function cardCenter(card: DockCard, view: View) {
  const half = card.w / 2
  const want = card.cx ?? view.w / 2
  return Math.min(Math.max(want, half), view.w - half)
}

/** Topo do cartão: 8 px acima do dock (o dock fica a 6 px da borda de baixo); no topo, 8 px abaixo do dock colado na borda */
export const cardTop = (card: DockCard, view: View, edge: DockEdge = 'bottom') => (edge === 'top' ? DOCK_H + DOCK_CARD_GAP : view.h - DOCK_BASE_GAP - DOCK_H - DOCK_CARD_GAP - card.h)

/**
 * Modo Dock: base e cartão em retângulos separados (o clique ao lado de um menu estreito atravessa).
 * Base dock: 0 px em cima, 12 nas laterais, 6 embaixo (até a borda da janela). Neko sentado em tight: só ele.
 * Cartão: margem do brilho (30) em cima e dos lados; embaixo desce até encostar no dock (sem vão entre os dois).
 * edge 'top': tudo espelhado. Dock colado na borda de cima (y 0, sem folga), Neko pendurado (30 x 22) e o cartão abre
 * abaixo, encostado na base (vão de 8 px dentro da caixa dele) com a margem do brilho embaixo e dos lados.
 * hidden (dock escondido, sem cartão): a base é só a faixa da borda (AUTOHIDE_STRIP_H). pop: px a mais da base para dentro da tela
 * (ícones que crescem, só com o mouse no dock). Sem os dois, o cálculo é o de sempre.
 */
export function dockBounds({ base, card, dx, tight, view, edge = 'bottom', hidden = false, pop = 0 }: { base: DockBase; card: DockCard | null; dx: number; tight: boolean; view: View; edge?: DockEdge; hidden?: boolean; pop?: number }): { box: Rect; rects: Rect[] } {
  const rects: Rect[] = []
  const top = edge === 'top'
  let b: Rect
  if (base.kind === 'dock') {
    const cx = notchCenter(dx, base.w, view)
    b = { x: cx - base.w / 2 - DOCK_SIDE_HIT, y: top ? 0 : view.h - DOCK_BASE_GAP - DOCK_H, w: base.w + 2 * DOCK_SIDE_HIT, h: top ? DOCK_H : DOCK_H + DOCK_BASE_GAP }
    if (hidden && !card) {
      // Esconder sozinho: sobra só a faixa da borda, da largura do dock (o resto da região deixa o clique passar)
      b = wakeStrip(b, view, edge)
    } else if (pop > 0) {
      // Ícones que crescem: a região ganha `pop` px para dentro da tela (embaixo, para cima; no topo, para baixo)
      b = top ? { ...b, h: b.h + pop } : { ...b, y: b.y - pop, h: b.h + pop }
    }
  } else if (top) {
    // Neko pendurado: tight = só ele; durante a animação, com a margem do brilho
    b = islandBounds(NEKO_HANG.w, NEKO_HANG.h, dx, false, false, 0, tight, view)
  } else {
    // Neko sentado: tight = só ele (como hoje); durante a animação, com a margem do brilho
    b = islandBounds(NEKO_SEAT.w, NEKO_SEAT.h, dx, true, true, DOCK_BASE_GAP, tight, view)
  }
  const bc = clip(b, view)
  if (bc) rects.push(bc)
  if (card) {
    const ccx = cardCenter(card, view)
    const cardY = cardTop(card, view, edge)
    const rect: Rect = top
      ? { x: ccx - card.w / 2 - GLOW_MARGIN, y: cardY - DOCK_CARD_GAP, w: card.w + 2 * GLOW_MARGIN, h: DOCK_CARD_GAP + card.h + GLOW_MARGIN }
      : { x: ccx - card.w / 2 - GLOW_MARGIN, y: cardY - GLOW_MARGIN, w: card.w + 2 * GLOW_MARGIN, h: card.h + GLOW_MARGIN + DOCK_CARD_GAP }
    const cc = clip(rect, view)
    if (cc) rects.push(cc)
  }
  return { box: boxOf(rects), rects }
}

/** União por peça (base com base, cartão com cartão): a região cresce antes da animação e só encolhe no fim */
export function mergeRects(a: Rect[], b: Rect[]): Rect[] {
  const out: Rect[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const parts = [a[i], b[i]].filter((r): r is Rect => Boolean(r))
    out.push(boxOf(parts))
  }
  return out
}
