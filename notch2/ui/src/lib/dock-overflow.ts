// Dock · "…": quando os apps não cabem na barra, os que sobram vão para um cartão aberto pelo "…" (no lugar da rolagem).
// Funções puras: rodam também no node --test (tools/testes/dock-esperto.test.mjs). Regras: docs/planos/notch-e-dock-juntos.md §8
import { DOCK_BASE_GAP, DOCK_CARD_GAP, DOCK_H, DOCK_SLOT_W, dockFlashing, type DockApp } from './dock'

/** Altura de uma linha de vagas no cartão (a vaga do app, h-9) e a folga em volta (p-2) */
export const OVERFLOW_ROW_H = 36
const OVERFLOW_PAD = 16
/** Vagas por linha no cartão, no máximo */
export const OVERFLOW_MAX_COLS = 8
/** Margem de baixo do cartão (o brilho) e laterais que a janela guarda */
const OVERFLOW_GLOW = 30
const OVERFLOW_SIDE = 60

export interface DockOverflow {
  /** os apps que ficam na barra, na ordem da lista */
  bar: DockApp[]
  /** os que ficam no cartão, na ordem da lista (vazio = sem "…") */
  hidden: DockApp[]
}

/** O app pede lugar na barra: está em primeiro plano ou piscando (atenção) */
const urgent = (app: DockApp, foreground: string | null) => app.key === foreground || dockFlashing(app)

/**
 * Divide a lista entre a barra e o cartão do "…". `slots` = as vagas à vista (dockSlots), contando a do "…".
 * Cabendo tudo, nada vai para o cartão. Senão o "…" ocupa uma vaga e a barra leva `slots - 1` apps: o app em foco e os que piscam
 * entram primeiro (o foco antes dos que piscam), o resto segue a ordem da lista. A barra e o cartão mantêm a ordem da lista
 */
export function dockOverflow(list: readonly DockApp[], slots: number, foreground: string | null): DockOverflow {
  const room = Math.max(1, Math.floor(slots))
  if (list.length <= room) return { bar: [...list], hidden: [] }
  const rank = (app: DockApp) => (app.key === foreground ? 0 : dockFlashing(app) ? 1 : 2)
  const take = list
    .map((app, index) => ({ app, index }))
    .sort((a, b) => rank(a.app) - rank(b.app) || a.index - b.index)
    .slice(0, room - 1)
  const keep = new Set(take.map((t) => t.app.key))
  return { bar: list.filter((a) => keep.has(a.key)), hidden: list.filter((a) => !keep.has(a.key)) }
}

/** Há algum app escondido que pede atenção? (só acontece quando há mais urgentes que vagas na barra) */
export const hiddenUrgent = (hidden: readonly DockApp[], foreground: string | null) => hidden.some((a) => urgent(a, foreground))

/** Largura do cartão e altura máxima que a janela deixa (em cima do dock, com a margem do brilho) */
function fit(view: { w: number; h: number }) {
  const cols = Math.max(1, Math.min(OVERFLOW_MAX_COLS, Math.floor((view.w - OVERFLOW_SIDE - OVERFLOW_PAD) / DOCK_SLOT_W)))
  const maxH = view.h - DOCK_BASE_GAP - DOCK_H - DOCK_CARD_GAP - OVERFLOW_GLOW
  return { cols, maxH }
}

/** Colunas do cartão com `count` apps: até 8, menos se houver poucos (o cartão não fica mais largo que o necessário) */
export function dockOverflowCols(count: number, view: { w: number; h: number }): number {
  return Math.max(1, Math.min(Math.max(1, count), fit(view).cols))
}

/** Tamanho do cartão em px de CSS: as vagas em grade; passando da altura que cabe, o cartão rola por dentro */
export function dockOverflowSize(count: number, view: { w: number; h: number }): { w: number; h: number } {
  const cols = dockOverflowCols(count, view)
  const rows = Math.max(1, Math.ceil(count / cols))
  const { maxH } = fit(view)
  return { w: OVERFLOW_PAD + cols * DOCK_SLOT_W, h: Math.min(OVERFLOW_PAD + rows * OVERFLOW_ROW_H, Math.max(OVERFLOW_PAD + OVERFLOW_ROW_H, maxH)) }
}
