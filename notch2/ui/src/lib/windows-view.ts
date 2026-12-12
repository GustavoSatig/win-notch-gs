// Visão de tarefas do notch (Win+Tab): lista de janelas, filtro, páginas e seleção. Tudo puro (testes em tools/testes/janelas.test.mjs).

/** Uma janela da lista `windowsView` do host */
export interface WindowItem {
  id: string
  /** só para a tela (o host nunca grava em log) */
  title: string
  /** nome do app (descrição do .exe; no app da Store, o título) */
  app: string
  /** chave 'app:*' do ícone (chega por 'image') ou null */
  icon: string | null
  minimized: boolean
  /** "Tela 2" com mais de uma tela; null com uma só */
  screen: string | null
}

/** Ação sobre uma janela: traz à frente, minimiza ou pede para fechar */
export type WindowAction = 'focus' | 'minimize' | 'close'

/** Colunas e linhas da grade: a janela do notch tem 900×420 DIPs, então cabem 4×2 = 8 por página */
export const WINDOWS_COLS = 4
export const WINDOWS_ROWS = 2
export const WINDOWS_PAGE = WINDOWS_COLS * WINDOWS_ROWS

/** Por que a visão não abre (o host só manda isto com available = false) */
export type WindowsViewReason = 'anticheat' | 'game' | 'fullscreen'

/** Tecla de navegação da grade */
export type GridKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'PageUp' | 'PageDown' | 'Home' | 'End'

/** Minúsculas e sem acento: "Câmera" casa com "camera" */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Janelas que casam com a busca (título ou app, sem acento; todas as palavras); a ordem da lista é mantida */
export function filterWindows(items: readonly WindowItem[], query: string): WindowItem[] {
  const words = foldText(query).split(/\s+/).filter(Boolean)
  if (!words.length) return [...items]
  return items.filter((item) => {
    const hay = foldText(`${item.title} ${item.app}`)
    return words.every((word) => hay.includes(word))
  })
}

/** Quantas páginas a lista tem (sempre pelo menos 1) */
export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / WINDOWS_PAGE))
}

/** Página (0, 1, ...) em que o índice está */
export function pageOf(index: number): number {
  return Math.max(0, Math.floor(index / WINDOWS_PAGE))
}

/** Janelas da página */
export function pageItems<T>(items: readonly T[], page: number): T[] {
  return items.slice(page * WINDOWS_PAGE, (page + 1) * WINDOWS_PAGE)
}

/**
 * Seleção depois de uma tecla de navegação. Setas andam de um em um (esquerda e direita) ou uma linha (cima e baixo) sem passar das pontas;
 * PageUp/PageDown vão para a mesma posição da página anterior ou seguinte (a última, se a página nova é mais curta); Home e End vão às pontas
 */
export function moveSelection(index: number, total: number, key: GridKey): number {
  if (total <= 0) return 0
  const last = total - 1
  const clamp = (value: number) => Math.min(last, Math.max(0, value))
  switch (key) {
    case 'ArrowLeft':
      return clamp(index - 1)
    case 'ArrowRight':
      return clamp(index + 1)
    case 'ArrowUp':
      return index - WINDOWS_COLS < 0 ? index : index - WINDOWS_COLS
    case 'ArrowDown':
      return index + WINDOWS_COLS > last ? index : index + WINDOWS_COLS
    case 'PageUp':
      return index - WINDOWS_PAGE < 0 ? index : index - WINDOWS_PAGE
    case 'PageDown':
      if (pageOf(index) >= pageCount(total) - 1) return index // já na última página
      return clamp(index + WINDOWS_PAGE)
    case 'Home':
      return 0
    case 'End':
      return last
  }
}

/** Seleção depois de fechar a janela de `index` (a lista já sem ela tem `total` itens): fica no mesmo lugar ou, se era a última, vai para a anterior */
export function selectionAfterClose(index: number, total: number): number {
  return total <= 0 ? 0 : Math.min(index, total - 1)
}

/** Mantém a seleção dentro da lista (a lista muda enquanto a visão está aberta) */
export function clampSelection(index: number, total: number): number {
  return total <= 0 ? 0 : Math.min(Math.max(0, index), total - 1)
}

/** Texto de uma visão que não abre */
export function unavailableText(reason: WindowsViewReason | undefined): string {
  if (reason === 'anticheat') return 'Anti-cheat aberto: a visão de tarefas do Windows cuida disto.'
  if (reason === 'game') return 'Modo Jogo ligado: a visão de tarefas fica com o Windows.'
  if (reason === 'fullscreen') return 'App em tela cheia: a visão de tarefas fica com o Windows.'
  return 'A visão de tarefas do notch não está disponível aqui.'
}
