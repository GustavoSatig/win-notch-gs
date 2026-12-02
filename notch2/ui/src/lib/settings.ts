// Ajustes do notch (seção "notch" do notch-config.json, traduzida pelo host)
export type NotchSize = 'P' | 'M' | 'G'
export type NotchDisplay = 'fixed' | 'dynamic'

export interface ClosedItems {
  mascot: boolean
  time: boolean
  media: boolean
  limit: boolean
  /** chip com CPU e RAM */
  system: boolean
}

export interface NotchSettings {
  size: NotchSize
  /** fixed: sempre visível; dynamic: vira um tracinho quando não tem nada acontecendo */
  display: NotchDisplay
  closed: ClosedItems
}

export const DEFAULT_SETTINGS: NotchSettings = {
  size: 'M',
  display: 'fixed',
  closed: { mascot: true, time: true, media: true, limit: true, system: false },
}

// Largura (px) do notch fechado: base com mascote + hora, menos o que estiver desligado, mais os chips que aparecem
const CLOSED_BASE_W = 148
const CLOSED_MIN_W = 96
export function closedWidth(items: ClosedItems, show: { mascot: boolean; media: boolean; limitLabel: string; system: boolean }) {
  let w = CLOSED_BASE_W - (show.mascot ? 0 : 24) - (items.time ? 0 : 40)
  if (show.media) w += 28
  if (show.limitLabel) w += Math.round(34 + show.limitLabel.length * 6.6)
  if (show.system) w += 80
  return Math.max(CLOSED_MIN_W, w)
}

/** CPU (%) e RAM (% usada) para o chip do notch fechado */
export interface MiniSystem {
  cpu: number
  ram: number
}
