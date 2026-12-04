import type { Mood } from './moods'
import { DEFAULT_NEKO } from './neko-style'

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
  /** chip com o uso da IA (% das janelas de 5 h e da semana) */
  usage: boolean
  /** chip com os subagentes do Claude */
  agents: boolean
}

/** Níveis (%) em que o notch avisa o uso da IA */
export type UsageLevel = 50 | 75 | 90 | 95
export const USAGE_LEVELS: UsageLevel[] = [50, 75, 90, 95]

export interface UsageAlertSettings {
  on: boolean
  levels: UsageLevel[]
}

/** Um humor do Neko: ligado, cor própria (null = a do humor) e brilho próprio (null = segue o geral) */
export interface NekoMoodSettings {
  on: boolean
  color: string | null
  glow: boolean | null
}

export interface NekoSettings {
  /** brilho em volta do notch (geral) */
  glow: boolean
  moods: Record<Mood, NekoMoodSettings>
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
  /** avisos do uso da IA (50/75/90/95%) */
  usageAlerts: UsageAlertSettings
  /** cores, brilho e humores do Neko */
  neko: NekoSettings
}

export type FocusMinutes = 25 | 50

export const DEFAULT_SETTINGS: NotchSettings = {
  size: 'M',
  display: 'fixed',
  closed: { mascot: true, time: true, seconds: true, media: true, limit: true, system: false, queue: true, fps: true, usage: true, agents: true },
  sound: true,
  focusMinutes: 25,
  hideTaskbar: false,
  desktopClick: false,
  meetingAlerts: true,
  autoQueue: true,
  usageAlerts: { on: true, levels: [50, 75, 90, 95] },
  neko: DEFAULT_NEKO,
}

/** Ajustes como o host pode mandar: um host ou preview antigo manda sem as chaves novas */
export interface RawNotchSettings extends Partial<Omit<NotchSettings, 'closed' | 'usageAlerts' | 'neko'>> {
  closed?: Partial<ClosedItems>
  usageAlerts?: Partial<UsageAlertSettings>
  neko?: { glow?: boolean; moods?: Partial<Record<Mood, Partial<NekoMoodSettings>>> }
}

// Junta o que o host mandou com os padrões (o que faltar fica no padrão)
export function normalizeSettings(raw: RawNotchSettings): NotchSettings {
  const d = DEFAULT_SETTINGS
  const rawLevels = raw.usageAlerts?.levels
  const levels = Array.isArray(rawLevels) ? USAGE_LEVELS.filter((l) => rawLevels.includes(l)) : d.usageAlerts.levels
  const moods = { ...d.neko.moods }
  for (const id of Object.keys(moods) as Mood[]) moods[id] = { ...moods[id], ...raw.neko?.moods?.[id] }
  moods.idle = { ...moods.idle, on: true } // "De boa" é o humor base: nunca desliga
  return {
    size: raw.size ?? d.size,
    display: raw.display ?? d.display,
    closed: { ...d.closed, ...raw.closed },
    sound: raw.sound ?? d.sound,
    focusMinutes: raw.focusMinutes ?? d.focusMinutes,
    hideTaskbar: Boolean(raw.hideTaskbar),
    desktopClick: Boolean(raw.desktopClick),
    meetingAlerts: raw.meetingAlerts !== false,
    autoQueue: raw.autoQueue ?? true,
    usageAlerts: { on: raw.usageAlerts?.on !== false, levels },
    neko: { glow: raw.neko?.glow !== false, moods },
  }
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
