// Telas (monitores) que o host enxerga: o notch fica numa delas e o menu do botão direito manda para a próxima

export interface ScreenInfo {
  /** chave estável do monitor (o host salva a posição por ela) */
  key: string
  name: string
  /** é a tela onde o notch está */
  current: boolean
  /** escala da tela em % (100, 125, 150...) */
  scale: number
}

export interface ScreensState {
  screens: ScreenInfo[]
  /** chave da próxima tela (o item do menu manda para ela); null com uma tela só */
  next: string | null
}

export const DEFAULT_SCREENS: ScreensState = { screens: [], next: null }

/** Texto do item do menu: "Outra tela" com duas telas, "Próxima tela" com três ou mais */
export function screenMenuLabel(state: ScreensState) {
  return state.screens.length > 2 ? 'Próxima tela' : 'Outra tela'
}

/** Dica do item: para onde o notch vai */
export function screenMenuTitle(state: ScreensState) {
  const next = state.screens.find((s) => s.key === state.next)
  return next ? `Mover o notch para: ${next.name} (${next.scale}%)` : 'Mover o notch para outra tela'
}
