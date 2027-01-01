import type { DockEdge } from './dock'
import type { Mood } from './moods'
import type { AccessorySlot } from './neko-skin'
import { DEFAULT_NEKO } from './neko-style'
import { DEFAULT_STYLE, normalizeStyle } from './style'
import { normalizeShortcuts, type Shortcut } from './shortcuts'
import { DEFAULT_CONTROL_LAYOUT, normalizeControlLayout, type ControlLayout } from './control-layout'
import { normalizeButtonApps, type ButtonApps } from './button-apps'
import { DEFAULT_MIC, normalizeMic, type MicSettings } from './mic'
import { BREAK_RANGE, FOCUS_RANGE, minutesOr } from './focus-cycle'
import { DEFAULT_LOOK, normalizeLook, type LookSettings } from './look'
import { DEFAULT_SURFACE_ITEMS, normalizeSurfaceItems, type SurfaceItems } from './surface-items'

// Ajustes do notch (seção "notch" do config.json, traduzida pelo host)
export type NotchSize = 'P' | 'M' | 'G'
/** notch: no topo (ou ilha flutuante); dock: barra na base da tela, centralizada */
export type Layout = 'notch' | 'dock'
export const LAYOUTS: Layout[] = ['notch', 'dock']
/** Modo escolhido: uma das superfícies ou as duas ao mesmo tempo (`both`, notch e dock em duas janelas; só com a capacidade dockWindow). As variantes e a barra do Windows continuam por superfície (Layout) */
export type LayoutMode = Layout | 'both'
/** Em repouso no Modo Notch: neko = só o Neko pendurado; strip = a faixa com Neko, chips e hora */
export type NotchVariant = 'neko' | 'strip'
/** Em repouso no Modo Dock: neko = só o Neko sentado; full = o dock inteiro */
export type DockVariant = 'neko' | 'full'
export interface LayoutVariants {
  notch: NotchVariant
  dock: DockVariant
}
/** Um valor por modo (ex.: esconder a barra do Windows: cada modo lembra a sua escolha) */
export type PerLayout<T> = Record<Layout, T>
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
  /** chip com a bateria, só fora da tomada (no dock só com os ícones de status desligados) */
  battery: boolean
}

/** Níveis (%) em que o notch avisa o uso da IA */
export type UsageLevel = 50 | 75 | 90 | 95
export const USAGE_LEVELS: UsageLevel[] = [50, 75, 90, 95]

export interface UsageAlertSettings {
  on: boolean
  levels: UsageLevel[]
}

/** Chave da conta do Claude: 12 primeiros hex do SHA-256 do organizationUuid (nunca o UUID, e-mail ou nome da conta) */
export const ACCOUNT_KEY = /^[0-9a-f]{12}$/
/** Nome que o Gustavo dá a uma conta: até 24 caracteres; no máximo 8 contas com nome */
export const USAGE_ACCOUNT_LABEL_MAX = 24
export const USAGE_ACCOUNTS_MAX = 8

/** Um humor do Neko: ligado, cor própria (null = a do humor) e brilho próprio (null = segue o geral) */
export interface NekoMoodSettings {
  on: boolean
  color: string | null
  glow: boolean | null
}

/** Gestos do Neko: nenhum, só nos eventos (terminou, pedido, limite) ou também de vez em quando */
export type NekoGestures = 'none' | 'events' | 'all'

export interface NekoSettings {
  /** brilho em volta do notch (geral) */
  glow: boolean
  moods: Record<Mood, NekoMoodSettings>
  /** bicho (id de lib/neko-skins.ts; desconhecido = Neko) */
  species: string
  /** enfeite por encaixe (id de lib/neko-accessories.ts ou null) */
  accessories: Record<AccessorySlot, string | null>
  gestures: NekoGestures
}

/** Dock (o notch como barra de tarefas no Modo Dock) */
export interface DockSettings {
  /** mostra também os apps abertos que não estão fixados */
  openApps: boolean
  /** Dock · Completo: reserva o espaço na base; desligado, o dock fica por cima dos apps */
  reserve: boolean
  /** Dock · Neko: o mesmo, com a altura do dock; padrão desligado */
  reserveNeko: boolean
  /** ícones de status (rede, som, bateria) */
  status: boolean
  /** data ao lado da hora */
  date: boolean
  /** miniaturas ao vivo das janelas na prévia do dock (só com a capacidade dockThumbs; fora do Modo Jogo) */
  thumbnails: boolean
  /** número de notificações pendentes de cada app no selo do ícone (só com a capacidade dockBadges; só o número, nunca o texto) */
  notifications: boolean
  /** apps com janela aberta vêm antes dos fechados na barra (padrão ligado); desligado, os fixados ficam parados na ordem do apps.json */
  openFirst: boolean
  /** ícones promovidos da bandeja do Windows à vista no dock, antes do "^" (só com a capacidade tray) */
  tray: boolean
  /** menu do próprio app e "Fechar" nos ícones da bandeja (só com a capacidade tray; o host liga e desliga o espião da bandeja com isto) */
  trayMenu: boolean
  /** abas do Opera GX ao lado da prévia do dock (só com a capacidade browserTabs; lê só os títulos, uma vez ao abrir a prévia). Global: não entra nos perfis nem no arquivo de levar ajustes. Padrão ligado */
  browserTabs: boolean
  /** borda da tela onde o dock fica: base (padrão) ou topo (só com a capacidade dockTop); o host reserva o espaço nessa borda */
  edge: DockEdge
  /** esconder sozinho (só no dock completo): o dock some depois que o mouse sai e volta na borda; sem reserva de espaço. Padrão desligado */
  autoHide: boolean
  /** ícones que crescem sob o mouse (só transform; desligado com movimento reduzido, ao arrastar e no Modo Jogo). Padrão desligado */
  magnify: boolean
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
  /** Win+B abre Apps › Bandeja */
  tray: boolean
  /** Win+1…9 abrem o app N do dock (só no Modo Dock, com a vaga à vista; só vale com a tecla ligada) */
  digits: boolean
  /** Win+Tab abre a visão de tarefas do notch (grade de janelas); só vale com a tecla ligada e a capacidade windowsView */
  tasks: boolean
  /**
   * Alt+Tab abre a faixa de janelas do notch (desligado por padrão). Vale mesmo com a tecla Win desligada (captura só do Alt+Tab) e com a capacidade windowsView.
   * Com anti-cheat, Modo Jogo ou tela cheia o Alt+Tab é sempre o do Windows (não depende de `pauseAnticheat`)
   */
  altTab: boolean
  /** pausa a captura com anti-cheat aberto */
  pauseAnticheat: boolean
}

export const WIN_KEY_FIELDS: (keyof WinKeySettings)[] = ['enabled', 'search', 'notices', 'quick', 'tray', 'digits', 'tasks', 'altTab', 'pauseAnticheat']

/** Celular: liga a ponte local (127.0.0.1:47630) que o Tailscale publica para o celular; desligado por padrão */
export interface PhoneSettings {
  enabled: boolean
  /** deixa o celular ver a tela do PC (um quadro por consulta, nada gravado); desligado por padrão e só vale com a ponte ligada */
  screen: boolean
  /** "Notch inteiro no celular": o celular abre o notch do PC (espelho); leva prompts, resumos e diffs das sessões do Claude ao celular; desligado por padrão */
  mirror: boolean
  /** deixa o celular controlar a tela vista (mouse e teclado); desligado por padrão e só vale com "ver a tela" ligado. O Esc e o mouse do PC cortam na hora */
  control: boolean
  /** deixa o celular virar touchpad e teclado do PC, sem ver a tela (até 10 min por sessão); desligado por padrão e só vale com a ponte ligada. Mexer no mouse do PC corta na hora */
  touchpad: boolean
  /** "Cada sessão da tela dura": 5, 15 ou 30 minutos (padrão 5). Vale para ver e para controlar a tela; 30 s antes do fim o celular oferece [Continuar] */
  screenMinutes: 5 | 15 | 30
}

/** API local: deixa outros programas (atalhos, KDE Connect, ponte do celular) pedirem ações ao notch por arquivo, sem porta de rede; desligada por padrão. Só existe com a capacidade api */
export interface ApiSettings {
  enabled: boolean
}

/** Módulos que dá para desligar por inteiro (ligado = o host lê e a interface mostra) */
export type ModuleId = 'claude' | 'claudeDesktop' | 'media' | 'agenda' | 'apps' | 'accessories' | 'docker' | 'agents' | 'usage' | 'queue' | 'chat' | 'work' | 'printer'
export const MODULE_IDS: ModuleId[] = ['claude', 'claudeDesktop', 'media', 'agenda', 'apps', 'accessories', 'docker', 'agents', 'usage', 'queue', 'chat', 'work', 'printer']
export type ModuleSettings = Record<ModuleId, boolean>

/** Pacotes de uso do note (Ajustes › Geral): desligado, o host dá como falsas as capacidades dele; os módulos salvos não mudam */
export type PackId = 'games' | 'work'
export type PackSettings = Record<PackId, boolean>
export const PACK_LABEL: Record<PackId, string> = { games: 'Jogos', work: 'Trabalho' }

/** Estilo (Ajustes › Estilo): força do brilho */
export type GlowStrength = 'soft' | 'medium' | 'strong'
/** Fundo, borda e brilho de uma superfície (notch ou dock); cores #RRGGBB */
export interface SurfaceStyle {
  /** color: cor de baixo; top: cor de cima (null = sólido); moodTint: tom do humor embaixo */
  background: { color: string; top: string | null; moodTint: boolean }
  border: { on: boolean; color: 'mood' | 'neutral' | string; width: 1 | 2 }
  glow: { on: boolean; color: 'mood' | string; strength: GlowStrength }
}
/** dockSameAsNotch: o dock usa o estilo do notch (o dock guarda o próprio para quando a chave desligar) */
export interface StyleSettings {
  dockSameAsNotch: boolean
  notch: SurfaceStyle
  dock: SurfaceStyle
  /** limite do Claude na linha de baixo da faixa e do dock */
  limitOnEdge: boolean
}

export interface NotchSettings {
  size: NotchSize
  /** modo escolhido (o lugar de verdade vem do host em placement.layout; em `both` o placement é o do notch) */
  layout: LayoutMode
  /** o que aparece em repouso, por modo */
  variant: LayoutVariants
  /** Modo fino: em repouso, só uma linha de 6 px no topo (Modo Notch) ou o Neko sentado (Modo Dock); os avisos de baixa prioridade somem. Só manual, padrão desligado, vale para os dois modos e para as duas variantes */
  thin: boolean
  /** como o painel abre */
  openPanel: OpenPanelMode
  closed: ClosedItems
  /** som quando o Claude termina, pede algo ou o foco acaba */
  sound: boolean
  /** aviso do notch nas teclas de volume e mudo (no lugar do aviso do Windows); só existe com a capacidade keyOsd */
  keyOsd: boolean
  /** a roda do mouse em cima do notch muda o volume (Ajustes › Geral); só existe com a capacidade volumeStep, padrão ligado */
  wheelVolume: boolean
  /** atalho do mudo do microfone (Ajustes › Teclado); só existe com a capacidade micKey */
  mic: MicSettings
  /** Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega o cartão do Claude (Ajustes › Teclado); só existe com a capacidade askKeys, padrão ligado */
  askKeys: boolean
  /** um print novo vira cartão com Copiar caminho, Celular e Abrir (Ajustes › Geral); só existe com a capacidade screenshots, padrão ligado */
  screenshotCard: boolean
  /** duração do foco (5 a 120 min) e da pausa que vem depois (1 a 30 min) */
  focusMinutes: FocusMinutes
  focusBreak: number
  /** o que mais silencia o notch: `windowsFocus` = o Foco do Windows ligado (só leitura; no Linux não existe) */
  quiet: QuietSettings
  /** esconde a barra do Windows enquanto o notch está ligado (volta ao usar Fechar notch); cada modo lembra a sua escolha */
  hideTaskbar: PerLayout<boolean>
  /** pergunta do app Claude Desktop respondida no notch: clica na opção dentro do app (senão só abre o app) */
  desktopClick: boolean
  /** aviso 10 e 2 min antes dos eventos da agenda */
  meetingAlerts: boolean
  /** quando a sessão de destino termina, o notch pergunta se roda o próximo item dela da fila (hook Stop) */
  autoQueue: boolean
  /** avisos do uso da IA (50/75/90/95%) */
  usageAlerts: UsageAlertSettings
  /** nomes das contas do Claude (Ajustes › Uso da IA): chave da conta -> nome; vale só com 2 ou mais contas */
  usageAccounts: Record<string, string>
  /** o host pede o número do uso ao Claude Code deste PC sozinho (claude -p /usage, a cada 30 min; Ajustes › Claude › Uso da IA); padrão ligado */
  usageAutoRefresh: boolean
  /** cores, brilho e humores do Neko */
  neko: NekoSettings
  /** dock na base da tela (Modo Dock) */
  dock: DockSettings
  /** tecla Win */
  winKey: WinKeySettings
  /** módulos ligados */
  modules: ModuleSettings
  /** pacotes Jogos e Trabalho (os dois ligados por padrão) */
  packs: PackSettings
  /** ponte do celular */
  phone: PhoneSettings
  /** API local (comandos de fora) */
  api: ApiSettings
  /** atalhos do celular: sequências de ações que viram botões no celular (Ajustes › Atalhos) */
  shortcuts: Shortcut[]
  /** fundo, borda e brilho do notch e do dock */
  style: StyleSettings
  /** movimento, abas e cor de destaque (Ajustes › Aparência › Estilo) */
  look: LookSettings
  /** aba Controle: o que fica escondido e a ordem dos itens (lápis da aba); o padrão mostra tudo na ordem de sempre */
  control: ControlLayout
  /** app que Captura, Tarefas e Config. abrem no lugar do padrão do sistema (lápis da aba Controle); sem a chave abre o padrão */
  buttonApps: ButtonApps
  /** o que aparece em repouso no notch e no dock e em que ordem (lib/surface-items.ts); só guarda o que foge do padrão */
  surfaceItems: SurfaceItems
  /** não é ajuste: id do perfil ligado ('' sem perfis) que o host mandou; volta igual no notchConfigSave, para ele recusar o que era de outro perfil. Ausente = host sem perfis */
  profile?: string
}

/** Inteiro de 5 a 120 (o celular só escolhe 25 ou 50) */
export type FocusMinutes = number

export interface QuietSettings {
  windowsFocus: boolean
}

export const DEFAULT_SETTINGS: NotchSettings = {
  size: 'M',
  layout: 'notch',
  variant: { notch: 'strip', dock: 'full' },
  thin: false,
  openPanel: 'hover',
  closed: { mascot: true, time: true, seconds: true, media: true, limit: true, system: false, queue: true, fps: true, usage: true, agents: true, battery: true },
  sound: true,
  keyOsd: true,
  wheelVolume: true,
  mic: DEFAULT_MIC,
  askKeys: true,
  screenshotCard: true,
  focusMinutes: FOCUS_RANGE.standard,
  focusBreak: BREAK_RANGE.standard,
  quiet: { windowsFocus: true },
  hideTaskbar: { notch: false, dock: true },
  desktopClick: false,
  meetingAlerts: true,
  autoQueue: true,
  usageAlerts: { on: true, levels: [50, 75, 90, 95] },
  usageAccounts: {},
  usageAutoRefresh: true,
  neko: DEFAULT_NEKO,
  dock: { openApps: true, reserve: true, reserveNeko: false, status: true, date: true, thumbnails: true, notifications: true, openFirst: true, tray: false, trayMenu: true, edge: 'bottom', autoHide: false, magnify: false, browserTabs: true },
  winKey: { enabled: false, search: true, notices: true, quick: true, tray: true, digits: true, tasks: true, altTab: false, pauseAnticheat: true },
  modules: { claude: true, claudeDesktop: true, media: true, agenda: true, apps: true, accessories: true, docker: true, agents: true, usage: true, queue: true, chat: true, work: true, printer: true },
  packs: { games: true, work: true },
  phone: { enabled: false, screen: false, mirror: false, control: false, touchpad: false, screenMinutes: 5 },
  api: { enabled: false },
  shortcuts: [],
  style: DEFAULT_STYLE,
  look: DEFAULT_LOOK,
  control: DEFAULT_CONTROL_LAYOUT,
  buttonApps: {},
  surfaceItems: DEFAULT_SURFACE_ITEMS,
}

/** Ajustes como o host pode mandar: um host ou preview antigo manda sem as chaves novas (ou com display e hideTaskbar booleano, de antes dos modos) */
export interface RawNotchSettings extends Partial<Omit<NotchSettings, 'closed' | 'usageAlerts' | 'neko' | 'dock' | 'winKey' | 'modules' | 'packs' | 'phone' | 'api' | 'shortcuts' | 'variant' | 'hideTaskbar' | 'control' | 'buttonApps' | 'surfaceItems' | 'mic' | 'look' | 'quiet'>> {
  /** de antes dos modos: dynamic = Neko em repouso nos dois modos */
  display?: 'fixed' | 'dynamic'
  variant?: Partial<LayoutVariants>
  hideTaskbar?: boolean | Partial<PerLayout<boolean>>
  closed?: Partial<ClosedItems>
  dock?: Partial<DockSettings>
  winKey?: Partial<WinKeySettings>
  modules?: Partial<ModuleSettings>
  /** sem a chave (host antigo): os dois pacotes ligados */
  packs?: Partial<PackSettings>
  phone?: Partial<PhoneSettings>
  api?: Partial<ApiSettings>
  shortcuts?: unknown
  control?: unknown
  buttonApps?: unknown
  surfaceItems?: unknown
  /** sem a chave (host antigo): movimento automático, abas em ícone, destaque branco */
  look?: unknown
  /** sem a chave (host antigo): atalho padrão */
  mic?: { hotkey?: unknown }
  usageAlerts?: Partial<UsageAlertSettings>
  /** sem a chave (host antigo): segue o Foco do Windows */
  quiet?: Partial<QuietSettings>
  neko?: { glow?: boolean; moods?: Partial<Record<Mood, Partial<NekoMoodSettings>>>; species?: unknown; accessories?: unknown; gestures?: unknown }
}

/** Nomes das contas como o host manda: só chave válida com nome de texto (aparado, sem caracteres de controle, até 24); o resto some */
export function normalizeUsageAccounts(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  for (const key of Object.keys(raw).sort()) {
    if (Object.keys(out).length >= USAGE_ACCOUNTS_MAX) break
    const value = (raw as Record<string, unknown>)[key]
    if (!ACCOUNT_KEY.test(key) || typeof value !== 'string') continue
    // eslint-disable-next-line no-control-regex
    const label = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, USAGE_ACCOUNT_LABEL_MAX).trim()
    if (label) out[key] = label
  }
  return out
}

// Aparência do Neko (bicho, enfeites, gestos): o que não for válido vira o padrão
const NEKO_ID = /^[a-z0-9-]{1,32}$/
function normalizeNekoLook(raw: unknown): Pick<NekoSettings, 'species' | 'accessories' | 'gestures'> {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const id = (v: unknown) => (typeof v === 'string' && NEKO_ID.test(v) ? v : null)
  const acc = typeof r.accessories === 'object' && r.accessories !== null ? (r.accessories as Record<string, unknown>) : {}
  return {
    species: id(r.species) ?? 'neko',
    accessories: { head: id(acc.head), face: id(acc.face), neck: id(acc.neck) },
    gestures: r.gestures === 'none' || r.gestures === 'events' ? r.gestures : 'all',
  }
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
    openApps: raw.dock?.openApps ?? d.dock.openApps,
    reserve: raw.dock?.reserve ?? d.dock.reserve,
    reserveNeko: typeof raw.dock?.reserveNeko === 'boolean' ? raw.dock.reserveNeko : d.dock.reserveNeko,
    status: raw.dock?.status ?? d.dock.status,
    date: raw.dock?.date ?? d.dock.date,
    thumbnails: typeof raw.dock?.thumbnails === 'boolean' ? raw.dock.thumbnails : d.dock.thumbnails,
    notifications: typeof raw.dock?.notifications === 'boolean' ? raw.dock.notifications : d.dock.notifications,
    openFirst: typeof raw.dock?.openFirst === 'boolean' ? raw.dock.openFirst : d.dock.openFirst,
    tray: typeof raw.dock?.tray === 'boolean' ? raw.dock.tray : d.dock.tray,
    trayMenu: typeof raw.dock?.trayMenu === 'boolean' ? raw.dock.trayMenu : d.dock.trayMenu,
    edge: raw.dock?.edge === 'top' ? 'top' : 'bottom',
    autoHide: raw.dock?.autoHide === true,
    magnify: raw.dock?.magnify === true,
    browserTabs: typeof raw.dock?.browserTabs === 'boolean' ? raw.dock.browserTabs : d.dock.browserTabs,
  }
  // Variante: sem ela, o display antigo (dynamic = Neko nos dois modos)
  const legacyNeko = raw.display === 'dynamic'
  const variant: LayoutVariants = {
    notch: raw.variant?.notch === 'neko' || raw.variant?.notch === 'strip' ? raw.variant.notch : legacyNeko ? 'neko' : d.variant.notch,
    dock: raw.variant?.dock === 'neko' || raw.variant?.dock === 'full' ? raw.variant.dock : legacyNeko ? 'neko' : d.variant.dock,
  }
  // Barra do Windows por modo; booleano (host antigo) vale para os dois
  const rawHide = raw.hideTaskbar
  const hideTaskbar: PerLayout<boolean> =
    typeof rawHide === 'boolean'
      ? { notch: rawHide, dock: rawHide }
      : {
          notch: typeof rawHide?.notch === 'boolean' ? rawHide.notch : d.hideTaskbar.notch,
          dock: typeof rawHide?.dock === 'boolean' ? rawHide.dock : d.hideTaskbar.dock,
        }
  // Tecla Win: o que não for booleano vira o padrão
  const winKey = { ...d.winKey }
  for (const field of WIN_KEY_FIELDS) {
    const value = raw.winKey?.[field]
    if (typeof value === 'boolean') winKey[field] = value
  }
  return {
    size: raw.size ?? d.size,
    layout: raw.layout === 'dock' || raw.layout === 'both' ? raw.layout : 'notch',
    variant,
    thin: raw.thin === true,
    openPanel: raw.openPanel === 'click' ? 'click' : 'hover',
    closed: { ...d.closed, ...raw.closed },
    sound: raw.sound ?? d.sound,
    keyOsd: raw.keyOsd !== false,
    wheelVolume: raw.wheelVolume !== false,
    mic: normalizeMic(raw.mic),
    askKeys: raw.askKeys !== false,
    screenshotCard: raw.screenshotCard !== false,
    focusMinutes: minutesOr(raw.focusMinutes, FOCUS_RANGE),
    focusBreak: minutesOr(raw.focusBreak, BREAK_RANGE),
    quiet: { windowsFocus: raw.quiet?.windowsFocus !== false },
    hideTaskbar,
    desktopClick: Boolean(raw.desktopClick),
    meetingAlerts: raw.meetingAlerts !== false,
    autoQueue: raw.autoQueue ?? true,
    usageAlerts: { on: raw.usageAlerts?.on !== false, levels },
    usageAccounts: normalizeUsageAccounts(raw.usageAccounts),
    usageAutoRefresh: raw.usageAutoRefresh !== false,
    neko: { glow: raw.neko?.glow !== false, moods, ...normalizeNekoLook(raw.neko) },
    dock,
    winKey,
    modules,
    packs: { games: raw.packs?.games !== false, work: raw.packs?.work !== false },
    phone: { enabled: raw.phone?.enabled === true, screen: raw.phone?.screen === true, mirror: raw.phone?.mirror === true, control: raw.phone?.control === true, touchpad: raw.phone?.touchpad === true, screenMinutes: raw.phone?.screenMinutes === 15 || raw.phone?.screenMinutes === 30 ? raw.phone.screenMinutes : 5 },
    api: { enabled: raw.api?.enabled === true },
    shortcuts: normalizeShortcuts(raw.shortcuts),
    style: normalizeStyle(raw.style),
    look: normalizeLook(raw.look),
    control: normalizeControlLayout(raw.control),
    buttonApps: normalizeButtonApps(raw.buttonApps),
    surfaceItems: normalizeSurfaceItems(raw.surfaceItems),
    ...(typeof raw.profile === 'string' ? { profile: raw.profile } : null),
  }
}

/** CPU (%) e RAM (% usada) para o chip do notch fechado */
export interface MiniSystem {
  cpu: number
  ram: number
}

/** Bateria para o chip do notch fechado (o host só manda em máquina com bateria) */
export interface MiniPower {
  /** carga, 0 a 100 */
  pct: number
  /** na tomada */
  plugged: boolean
  charging: boolean
}

/** Onde o notch está: dx = deslocamento (px) do centro da janela; floating = ilha solta da borda de cima */
export interface Placement {
  dx: number
  floating: boolean
  /** ilha na metade de baixo da tela: o painel abre para cima */
  up: boolean
  dragging: boolean
  /** saiu do centro do topo (mostra "Voltar pro centro" no menu); no Modo Dock sempre false */
  moved: boolean
  /** modo em que o host já pôs a janela (verdade do host: evita desenhar um dock no topo enquanto a janela ainda não mudou de lugar) */
  layout: Layout
  /** distância (px de CSS) entre o notch e a borda da janela do lado da tela; ausente = GLOW_MARGIN (30). No modo dock o host manda 6 */
  edgeGap?: number
  /** Modo Dock: borda da tela onde o host pôs o dock; ausente = base */
  edge?: DockEdge
}

export const DEFAULT_PLACEMENT: Placement = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch' }

/** Em repouso, só o Neko (pendurado no Notch, sentado no Dock)? */
export const nekoRest = (s: Pick<NotchSettings, 'variant'>, layout: Layout): boolean => s.variant[layout] === 'neko'

/** A variante "cheia" do modo (Faixa no Notch, Completo no Dock) */
export const fullVariant = (layout: Layout): NotchVariant | DockVariant => (layout === 'notch' ? 'strip' : 'full')

/** Chave de "Reservar espaço" da variante do Dock (cada variante lembra a sua) */
export const dockReserveKey = (v: DockVariant): 'reserve' | 'reserveNeko' => (v === 'neko' ? 'reserveNeko' : 'reserve')

/** Resumo de uma partida em tela cheia (mandado pelo host ao sair) */
export interface GameSummary {
  app: string
  seconds: number
  avg: number
  /** FPS do 1% de quadros mais lentos */
  low: number
  gpuMax: number | null
}
