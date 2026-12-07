// Bandeja do Windows no notch: tipos das mensagens do host (tray.ps1) e das ações da interface

/** O que o clique no item faz: 'window' traz a janela do app; 'launch' abre o app; 'url' abre um endereço; 'note' leva à aba Note; 'none' não faz nada */
export type TrayOpen = 'window' | 'launch' | 'url' | 'note' | 'none'

/** Um ícone da bandeja (ou do "mostrar ícones ocultos") */
export interface TrayItem {
  id: string
  name: string
  /** texto do balão do ícone; null se não tem */
  tooltip: string | null
  /** chave 'app:<parsing>' (o mesmo esquema do Send-AppIcons); o ícone chega por 'image' e fica em lib/app-icons */
  icon: string | null
  open: TrayOpen
  /** o app tem janela aberta para trazer à frente */
  hasWindow: boolean
}

// ---------- Medidas e textos da lista (interface) ----------

/** Colunas da grade de ícones */
export const TRAY_COLUMNS = 5
/** Altura de cada célula e espaço entre elas (px de CSS) */
export const TRAY_CELL_H = 50
export const TRAY_GAP = 4
/** Menu do "^": teto de altura e partes fixas (padding, cabeçalho, rodapé e espaços entre eles) */
export const TRAY_MENU_MAX_H = 240
const TRAY_MENU_FIXED_H = 16 + 30 + 28 + 2 * 4
/** Altura do corpo do menu quando a lista está vazia ou ainda carregando */
const TRAY_MENU_EMPTY_H = 44

/** Dica do item: "Steam · Sincronizando" (sem repetir quando a dica é o próprio nome) */
export function trayTitle(item: TrayItem): string {
  return item.tooltip && item.tooltip !== item.name ? `${item.name} · ${item.tooltip}` : item.name
}

/** Altura do menu do "^" (px de CSS) pela quantidade de ícones; null = ainda lendo */
export function trayMenuHeight(count: number | null): number {
  const rows = count ? Math.ceil(count / TRAY_COLUMNS) : 0
  const body = rows ? rows * TRAY_CELL_H + (rows - 1) * TRAY_GAP : TRAY_MENU_EMPTY_H
  return Math.min(TRAY_MENU_MAX_H, TRAY_MENU_FIXED_H + body)
}
