// Arrastar as fichas da tela "O que aparece": só a geometria (onde soltar). Funções puras, testadas em tools/testes/itens-tela.test.mjs.
// Quem muda os ajustes ao soltar é lib/item-edit.ts (applyDrop)
import type { ItemId } from './surface-items'
import type { Row } from './item-edit'

/** px que o ponteiro anda antes de a ficha virar arrasto (menos que isso é clique) */
export const ITEM_DRAG_THRESHOLD = 5
/** folga (px) em volta de uma linha em que soltar ainda vale para ela */
export const ROW_SLACK = 8

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** A caixa de uma linha e a das fichas dentro dela, na ordem em que aparecem */
export interface RowGeometry {
  row: Row
  box: Box
  chips: { id: ItemId; box: Box }[]
}

export const farEnough = (dx: number, dy: number): boolean => Math.hypot(dx, dy) >= ITEM_DRAG_THRESHOLD

const contains = (box: Box, x: number, y: number, slack = 0): boolean => x >= box.x - slack && x <= box.x + box.w + slack && y >= box.y - slack && y <= box.y + box.h + slack

/** Onde cair a ficha solta em (x, y): a linha sob o ponteiro e a ficha que passa a vir depois dela (null = no fim). Fora de todas as linhas: null */
export function dropAt(rows: readonly RowGeometry[], dragged: ItemId, x: number, y: number): { row: Row; before: ItemId | null } | null {
  // a linha cuja caixa contém o ponteiro; com a folga, a mais próxima na vertical
  let hit = rows.find((r) => contains(r.box, x, y))
  if (!hit) {
    const near = rows.filter((r) => contains(r.box, x, y, ROW_SLACK))
    hit = near.sort((a, b) => Math.abs(a.box.y + a.box.h / 2 - y) - Math.abs(b.box.y + b.box.h / 2 - y))[0]
  }
  if (!hit) return null
  // as fichas podem quebrar em mais de uma linha de texto: vem antes da primeira ficha que está numa linha de baixo ou à direita do ponteiro
  for (const chip of hit.chips) {
    if (chip.id === dragged) continue
    const { box } = chip
    if (y < box.y) return { row: hit.row, before: chip.id }
    if (y <= box.y + box.h && x < box.x + box.w / 2) return { row: hit.row, before: chip.id }
  }
  return { row: hit.row, before: null }
}
