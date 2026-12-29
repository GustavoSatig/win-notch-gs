// Altura do painel aberto por tela (a largura segue a de SIZES.open). Sempre limitada pela janela, para a mola não ser cortada.
import type { Tab } from './panel-tabs'

export type PanelPane = Tab | 'settings' | 'notices' | 'calendar' | 'agents' | 'windows' | 'media' | 'notes' | 'tasks'
/** top: notch encostado no topo | island: notch solto da borda | dock: Modo Dock */
export type PanelPlace = 'top' | 'island' | 'dock'

/** Margem que o brilho ocupa embaixo (e o respiro de 8 px da ilha solta) */
const TOP_MARGIN = 30
const ISLAND_MARGIN = 8
const DOCK_MARGIN = 55
/** A altura única de quem cresce para cima: as abas não fogem do mouse */
const TALL = 350

/** Fila e Avisos com poucos itens ficam baixos */
const FEW_ITEMS = 2

/** Altura que a tela quer, sem o teto da janela */
function wanted(pane: PanelPane, items: number): number {
  switch (pane) {
    case 'device':
    case 'apps':
    case 'chat':
    case 'settings':
    case 'calendar':
    case 'windows':
    case 'notes':
    case 'tasks':
      return TALL
    case 'queue':
    case 'notices':
      return items <= FEW_ITEMS ? 236 : 310
    default:
      return 310 // Agora, Trabalho, Agentes e Música
  }
}

/** Teto da altura: o que sobra da janela depois da margem do brilho (e, na ilha, do afastamento da borda) */
export function panelCeiling(i: { place: PanelPlace; gap: number; view: { w: number; h: number } }): number {
  if (i.place === 'top') return i.view.h - TOP_MARGIN
  if (i.place === 'island') return i.view.h - i.gap - ISLAND_MARGIN
  return i.view.h - DOCK_MARGIN
}

/**
 * Altura do painel. Dock embaixo e ilha que abre para cima (growsUp) usam uma altura só (a maior, com o teto): o painel cresce para cima
 * e as abas fugiriam do mouse se a altura mudasse de tela para tela. Só o Controle que abre para baixo encolhe até o conteúdo (`content`)
 */
export function panelHeight(i: { pane: PanelPane; items: number; place: PanelPlace; growsUp: boolean; gap: number; view: { w: number; h: number }; content?: number | null }): number {
  // Controle que abre para baixo: a altura do que está à mostra (`content`, de controlPanelHeight); null/ausente = altura cheia (edição, tela interna, folha aberta)
  const want = i.growsUp ? TALL : i.pane === 'device' && i.content != null ? Math.min(TALL, i.content) : wanted(i.pane, i.items)
  return Math.min(want, panelCeiling(i))
}

/** Qual tela o painel mostra, na mesma ordem em que o PanelView decide: janelas, avisos, ajustes, abas de conteúdo, agenda, agentes, música, notas, tarefas, Agora */
export function currentPane(i: { windows: boolean; notices: boolean; settings: boolean; tab: Tab; calendar: boolean; agents: boolean; media: boolean; notes: boolean; tasks: boolean }): PanelPane {
  if (i.windows) return 'windows'
  if (i.notices) return 'notices'
  if (i.settings) return 'settings'
  if (i.tab === 'chat' || i.tab === 'work' || i.tab === 'queue' || i.tab === 'apps' || i.tab === 'device') return i.tab
  if (i.calendar) return 'calendar'
  if (i.agents) return 'agents'
  if (i.media) return 'media'
  if (i.notes) return 'notes'
  if (i.tasks) return 'tasks'
  return 'now'
}
