// Padrão dos menus do notch (energia, app do dock, bandeja): medidas e confirmação em dois cliques.
// Funções puras (rodam no node --test); o hook que usa isto é hooks/use-confirm.ts

/** Quanto tempo o item fica "armado" depois do primeiro clique */
export const CONFIRM_MS = 4000
/** Altura do cabeçalho e de cada linha dos menus (px de CSS) */
export const MENU_HEADER_H = 30
export const MENU_ROW_H = 28
/** Cor única de perigo (item armado ou que força algo) */
export const MENU_DANGER = 'bg-red-500/25 text-red-200'

export interface Armed {
  id: string
  /** quando foi armado (ms) */
  at: number
}

/** O item ainda está armado agora? (passou de CONFIRM_MS = não) */
export function armedAt(armed: Armed | null, now: number): string | null {
  return armed && now - armed.at <= CONFIRM_MS ? armed.id : null
}

/**
 * Clique num item. Sem confirmação: executa. Com confirmação: o 1º clique arma (4 s), o 2º no mesmo item executa;
 * clicar noutro item arma o outro (o primeiro desarma). `run` = o menu deve executar a ação agora.
 */
export function pressConfirm(armed: Armed | null, id: string, now: number, needsConfirm: boolean): { armed: Armed | null; run: boolean } {
  if (!needsConfirm) return { armed: null, run: true }
  if (armedAt(armed, now) === id) return { armed: null, run: true }
  return { armed: { id, at: now }, run: false }
}

/** Texto do item armado: "Reiniciar? Clique de novo" */
export function confirmLabel(label: string): string {
  return `${label}? Clique de novo`
}
