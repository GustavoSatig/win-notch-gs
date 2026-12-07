import type { Mood } from './moods'
import { DEFAULT_NEKO } from './neko-style'

// Ajustes do notch (seção "notch" do config.json, traduzida pelo host)
export type NotchSize = 'P' | 'M' | 'G'
export type NotchDisplay = 'fixed' | 'dynamic'
/** hover: o painel abre ao parar o mouse no notch; click: só ao clicar */
export type OpenPanelMode = 'hover' | 'click'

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

/** Dock (o notch como barra de tarefas); só vale na posição "barra" ou, com where = 'always', em qualquer posição */
export interface DockSettings {
  /** liga o dock: apps fixados e abertos no notch fechado */
  apps: boolean
  /** mostra também os apps abertos que não estão fixados */
  openApps: boolean
  /** reserva o espaço na base: janelas maximizadas param acima do dock */
  reserve: boolean
  /** ícones de status (rede, som, bateria) */
  status: boolean
  /** data ao lado da hora */
  date: boolean
  /** bar: só na posição barra; always: também no topo */
  where: 'bar' | 'always'
}

/** Tecla Win no notch: o host captura a tecla sozinha e abre partes do notch no lugar do Windows */
export interface WinKeySettings {
  /** liga a captura da tecla Win (desligada por padrão) */
  enabled: boolean
  /** Win+S abre a busca de apps */
  search: boolean
  /** Win+N abre os Avisos do notch */
  notices: boolean
  /** Win+A abre a aba Note (controles rápidos) */
  quick: boolean
  /** Win+B abre Apps › Segundo plano (bandeja) */
  tray: boolean
  /** pausa a captura com anti-cheat aberto */
  pauseAnticheat: boolean
}

export const WIN_KEY_FIELDS: (keyof WinKeySettings)[] = ['enabled', 'search', 'notices', 'quick', 'tray', 'pauseAnticheat']

/** Módulos que dá para desligar por inteiro (ligado = o host lê e a interface mostra) */
export type ModuleId = 'claude' | 'claudeDesktop' | 'media' | 'agenda' | 'apps' | 'accessories' | 'docker' | 'agents' | 'usage' | 'queue'
export const MODULE_IDS: ModuleId[] = ['claude', 'claudeDesktop', 'media', 'agenda', 'apps', 'accessories', 'docker', 'agents', 'usage', 'queue']
export type ModuleSettings = Record<ModuleId, boolean>

export interface NotchSettings {
  size: NotchSize
  /** fixed: sempre visível; dynamic: vira um tracinho quando não tem nada acontecendo (só no topo) */
  display: NotchDisplay
  /** como o painel abre */
  openPanel: OpenPanelMode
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
  /** dock na base da tela */
  dock: DockSettings
  /** tecla Win */
  winKey: WinKeySettings
  /** módulos ligados */
  modules: ModuleSettings
}

export type FocusMinutes = 25 | 50

export const DEFAULT_SETTINGS: NotchSettings = {
  size: 'M',
  display: 'fixed',
  openPanel: 'hover',
  closed: { mascot: true, time: true, seconds: true, media: true, limit: true, system: false, queue: true, fps: true, usage: true, agents: true },
  sound: true,
  focusMinutes: 25,
  hideTaskbar: false,
  desktopClick: false,
  meetingAlerts: true,
  autoQueue: true,
  usageAlerts: { on: true, levels: [50, 75, 90, 95] },
  neko: DEFAULT_NEKO,
  dock: { apps: false, openApps: true, reserve: true, status: true, date: true, where: 'bar' },
  winKey: { enabled: false, search: true, notices: true, quick: true, tray: true, pauseAnticheat: true },
  modules: { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true },
}

/** Ajustes como o host pode mandar: um host ou preview antigo manda sem as chaves novas */
export interface RawNotchSettings extends Partial<Omit<NotchSettings, 'closed' | 'usageAlerts' | 'neko' | 'dock' | 'winKey' | 'modules'>> {
  closed?: Partial<ClosedItems>
  dock?: Partial<DockSettings>
  winKey?: Partial<WinKeySettings>
  modules?: Partial<ModuleSettings>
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
  const modules = { ...d.modules }
  for (const id of MODULE_IDS) {
    const value = raw.modules?.[id]
    if (typeof value === 'boolean') modules[id] = value
  }
  const dock: DockSettings = {
    apps: raw.dock?.apps ?? d.dock.apps,
    openApps: raw.dock?.openApps ?? d.dock.openApps,
    reserve: raw.dock?.reserve ?? d.dock.reserve,
    status: raw.dock?.status ?? d.dock.status,
    date: raw.dock?.date ?? d.dock.date,
    where: raw.dock?.where === 'always' ? 'always' : 'bar',
  }
  // Tecla Win: o que não for booleano vira o padrão
  const winKey = { ...d.winKey }
  for (const field of WIN_KEY_FIELDS) {
    const value = raw.winKey?.[field]
    if (typeof value === 'boolean') winKey[field] = value
  }
  return {
    size: raw.size ?? d.size,
    display: raw.display ?? d.display,
    openPanel: raw.openPanel === 'click' ? 'click' : 'hover',
    closed: { ...d.closed, ...raw.closed },
    sound: raw.sound ?? d.sound,
    focusMinutes: raw.focusMinutes ?? d.focusMinutes,
    hideTaskbar: Boolean(raw.hideTaskbar),
    desktopClick: Boolean(raw.desktopClick),
    meetingAlerts: raw.meetingAlerts !== false,
    autoQueue: raw.autoQueue ?? true,
    usageAlerts: { on: raw.usageAlerts?.on !== false, levels },
    neko: { glow: raw.neko?.glow !== false, moods },
    dock,
    winKey,
    modules,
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
  /** distância (px de CSS) entre o notch e a borda da janela do lado da tela; ausente = GLOW_MARGIN (30). No modo dock o host manda 6 */
  edgeGap?: number
}

export const DEFAULT_PLACEMENT: Placement = { dx: 0, floating: false, up: false, dragging: false, moved: false, bar: false }

/** Modo dock: o notch fechado vira a barra (dock ligado e na posição barra, ou em qualquer posição com where = 'always'). O host usa a mesma regra (Test-DockMode) */
export function isDockMode(placement: Pick<Placement, 'bar'>, dock: DockSettings): boolean {
  return dock.apps && (placement.bar || dock.where === 'always')
}

/** Resumo de uma partida em tela cheia (mandado pelo host ao sair) */
export interface GameSummary {
  app: string
  seconds: number
  avg: number
  /** FPS do 1% de quadros mais lentos */
  low: number
  gpuMax: number | null
}
