// Ajustes do notch (seção "notch" do notch-config.json, traduzida pelo host)
export type NotchSize = 'P' | 'M' | 'G'
export type NotchDisplay = 'fixed' | 'dynamic'

export interface ClosedItems {
  mascot: boolean
  time: boolean
  /** hora com segundos (só vale com a hora ligada) */
  seconds: boolean
  media: boolean
  limit: boolean
  /** chip com CPU e RAM */
  system: boolean
}

export interface NotchSettings {
  size: NotchSize
  /** fixed: sempre visível; dynamic: vira um tracinho quando não tem nada acontecendo (só no topo) */
  display: NotchDisplay
  closed: ClosedItems
}

export const DEFAULT_SETTINGS: NotchSettings = {
  size: 'M',
  display: 'fixed',
  closed: { mascot: true, time: true, seconds: true, media: true, limit: true, system: false },
}

/** CPU (%) e RAM (% usada) para o chip do notch fechado */
export interface MiniSystem {
  cpu: number
  ram: number
}

/** Onde o notch está: dx = deslocamento (px) do centro da janela; floating = ilha solta da borda de cima */
export interface Placement {
  dx: number
  floating: boolean
  dragging: boolean
  /** saiu do centro do topo (mostra "Voltar pro centro" no menu) */
  moved: boolean
}

export const DEFAULT_PLACEMENT: Placement = { dx: 0, floating: false, dragging: false, moved: false }
