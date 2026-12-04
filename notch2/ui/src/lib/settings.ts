// Ajustes do notch (seção "notch" do config.json, traduzida pelo host)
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
  /** quantos prompts tem na fila */
  queue: boolean
  /** FPS ao vivo no Modo Jogo (jogo em janela) */
  fps: boolean
}

export interface NotchSettings {
  size: NotchSize
  /** fixed: sempre visível; dynamic: vira um tracinho quando não tem nada acontecendo (só no topo) */
  display: NotchDisplay
  closed: ClosedItems
  /** som quando o Claude termina, pede algo ou o foco acaba */
  sound: boolean
  /** duração do timer de foco */
  focusMinutes: FocusMinutes
  /** esconde a barra do Windows enquanto o notch está aberto (fechou o notch, ela volta) */
  hideTaskbar: boolean
  /** pergunta do app Claude Desktop respondida no notch: clica na opção dentro do app (senão só abre o app) */
  desktopClick: boolean
  /** aviso 10 e 2 min antes dos eventos da agenda */
  meetingAlerts: boolean
  /** quando a sessão de destino termina, o notch pergunta se roda o próximo item dela da fila (hook Stop) */
  autoQueue: boolean
}

export type FocusMinutes = 25 | 50

export const DEFAULT_SETTINGS: NotchSettings = {
  size: 'M',
  display: 'fixed',
  closed: { mascot: true, time: true, seconds: true, media: true, limit: true, system: false, queue: true, fps: true },
  sound: true,
  focusMinutes: 25,
  hideTaskbar: false,
  desktopClick: false,
  meetingAlerts: true,
  autoQueue: true,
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
  /** ilha na metade de baixo da tela: o painel abre para cima */
  up: boolean
  dragging: boolean
  /** saiu do centro do topo (mostra "Voltar pro centro" no menu) */
  moved: boolean
  /** na posição "barra" (ilha no meio da base da tela; esconde "Colocar como barra" no menu) */
  bar: boolean
}

export const DEFAULT_PLACEMENT: Placement = { dx: 0, floating: false, up: false, dragging: false, moved: false, bar: false }

/** Resumo de uma partida em tela cheia (mandado pelo host ao sair) */
export interface GameSummary {
  app: string
  seconds: number
  avg: number
  /** FPS do 1% de quadros mais lentos */
  low: number
  gpuMax: number | null
}