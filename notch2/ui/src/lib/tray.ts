import { DOCK_MIN_SLOTS, DOCK_SLOT_W } from './dock'
import { MENU_HEADER_H, MENU_ROW_H } from './menu-confirm'
import { drivesSectionHeight } from './system-icons'

// Bandeja do Windows no notch: tipos das mensagens do host (tray.ps1) e das ações da interface

/** O que o clique no item faz: 'window' traz a janela do app; 'launch' abre o app; 'url' abre um endereço; 'note' leva à aba Note; 'click' manda o clique do próprio ícone ao app (como no Windows); 'none' não faz nada */
export type TrayOpen = 'window' | 'launch' | 'url' | 'note' | 'click' | 'none'

/** Como anda o "Fechar" de um item (o host manda trayCloseState): closing = pediu e espera; closed = saiu; stuck = não fechou em 5 s; refused = o host recusou; denied = só com admin */
export type TrayCloseState = 'closing' | 'closed' | 'stuck' | 'refused' | 'denied'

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
  /** o ícone é "promovido" no Windows (à vista na barra, fora do "^"): o dock mostra esses */
  promoted: boolean
  /** o notch tem os dados ao vivo do ícone: o botão direito abre o menu do próprio app */
  menu: boolean
  /** o app pode ser fechado por aqui (não é do notch, do Windows nem anti-cheat) */
  close: boolean
}

// ---------- Medidas e textos da lista (interface) ----------

/** Colunas da grade de ícones */
export const TRAY_COLUMNS = 5
/** Altura de cada célula e espaço entre elas (px de CSS) */
export const TRAY_CELL_H = 50
export const TRAY_GAP = 4
/** Minimenu do botão direito num ícone: largura e altura de cada linha (px de CSS) */
export const TRAY_MINIMENU_W = 180
export const TRAY_MINIMENU_ROW_H = MENU_ROW_H
/** No máximo 3 linhas (Menu do app, Abrir, Fechar; ou "Não fechou. Forçar?", Forçar, Cancelar) */
export const TRAY_MINIMENU_MAX_ROWS = 3
/** Altura do minimenu com `rows` linhas (mais o respiro de cima e de baixo) */
export const trayMiniMenuHeight = (rows: number) => rows * TRAY_MINIMENU_ROW_H + 8

/** Menu do "^": teto de altura e partes fixas (padding, cabeçalho e o espaço entre ele e a grade) */
export const TRAY_MENU_MAX_H = 240
const TRAY_MENU_FIXED_H = 16 + MENU_HEADER_H + 4
/** Altura do corpo do menu quando a lista está vazia ou ainda carregando */
const TRAY_MENU_EMPTY_H = 44
/** Com ícones, o corpo nunca é menor que o minimenu: ele abre dentro do menu, sem passar da borda */
const TRAY_MENU_MIN_BODY_H = trayMiniMenuHeight(TRAY_MINIMENU_MAX_ROWS)

/** Ícones da bandeja à vista no dock, antes do "^": no máximo 6, cada um num botão de 24 px (ícone de 16 px) */
export const DOCK_TRAY_MAX = 6
export const DOCK_TRAY_W = 24

/** Dica do item: "Steam · Sincronizando" (sem repetir quando a dica é o próprio nome) */
export function trayTitle(item: TrayItem): string {
  return item.tooltip && item.tooltip !== item.name ? `${item.name} · ${item.tooltip}` : item.name
}

/** Altura do menu do "^" (px de CSS) pela quantidade de ícones; null = ainda lendo. `drives` = unidades removíveis: a seção delas fica no topo da lista (só quando há ícones; sem ícones o menu mostra só o aviso) */
export function trayMenuHeight(count: number | null, drives = 0): number {
  const rows = count ? Math.ceil(count / TRAY_COLUMNS) : 0
  const body = rows ? Math.max(TRAY_MENU_MIN_BODY_H, drivesSectionHeight(drives) + rows * TRAY_CELL_H + (rows - 1) * TRAY_GAP) : TRAY_MENU_EMPTY_H
  return Math.min(TRAY_MENU_MAX_H, TRAY_MENU_FIXED_H + body)
}

// ---------- Minimenu do ícone (botão direito) ----------

/** O que cada linha do minimenu faz: menu = menu nativo do app; open = traz o app; close = pede para fechar; kill = força; cancel = volta; windows = bandeja do Windows; info = só texto */
export type TrayRowKind = 'menu' | 'open' | 'close' | 'kill' | 'cancel' | 'windows' | 'info'

export interface TrayMenuRow {
  kind: TrayRowKind
  label: string
  title?: string
}

export const TRAY_CLOSE_HINT = 'Pede ao app para fechar, como no X da janela. Para Docker e VPN, prefira Sair no menu do app'
export const TRAY_WINDOWS_HINT = 'Abre a bandeja do Windows (Win+B), onde fica o menu do ícone'

/** As linhas do minimenu de um item, pelo estado do "Fechar" dele (sem estado: o normal). "Menu do app" só com dados ao vivo; "Menu do Windows" só sem eles */
export function trayMenuRows(item: TrayItem, state?: TrayCloseState): TrayMenuRow[] {
  if (state === 'closing') return [{ kind: 'info', label: 'Fechando…' }]
  if (state === 'stuck') return [{ kind: 'info', label: 'Não fechou. Forçar?' }, { kind: 'kill', label: 'Forçar' }, { kind: 'cancel', label: 'Cancelar' }]
  if (state === 'denied') return [{ kind: 'info', label: 'Precisa de admin' }, { kind: 'cancel', label: 'Voltar' }]
  if (state === 'refused') return [{ kind: 'info', label: 'Não dá para fechar' }, { kind: 'cancel', label: 'Voltar' }]
  const rows: TrayMenuRow[] = []
  if (item.menu) rows.push({ kind: 'menu', label: 'Menu do app', title: 'Abre o menu do próprio app, junto do mouse' })
  if (item.open !== 'none') rows.push({ kind: 'open', label: 'Abrir' })
  if (item.close) rows.push({ kind: 'close', label: 'Fechar', title: TRAY_CLOSE_HINT })
  if (!item.menu) rows.push({ kind: 'windows', label: 'Menu do Windows', title: TRAY_WINDOWS_HINT })
  return rows
}

// ---------- Ícones da bandeja à vista no dock ----------

/** Quantos ícones da bandeja cabem no dock (0 a 6): o que sobra da largura máxima depois do resto do dock (sem eles) e das vagas mínimas de app */
export function dockTrayFit(maxWidth: number, baseWidth: number, appCount: number): number {
  const room = maxWidth - baseWidth - Math.min(Math.max(0, appCount), DOCK_MIN_SLOTS) * DOCK_SLOT_W
  return Math.max(0, Math.min(DOCK_TRAY_MAX, Math.floor(room / DOCK_TRAY_W)))
}

/** Os ícones à vista no dock: só os promovidos, na ordem da lista, até `room`; sem lista ainda, nenhum */
export function dockTrayItems(items: readonly TrayItem[] | null | undefined, room: number): TrayItem[] {
  if (!items || room <= 0) return []
  return items.filter((item) => item.promoted).slice(0, Math.min(room, DOCK_TRAY_MAX))
}
