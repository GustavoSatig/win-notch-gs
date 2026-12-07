import { Bot, Cat, Gauge, Info, Keyboard, PanelBottom, PanelTop, Puzzle, SlidersHorizontal, type LucideIcon } from 'lucide-react'

// Páginas da coluna lateral dos Ajustes (na ordem em que aparecem)
export type SettingsPage = 'general' | 'bar' | 'keys' | 'closed' | 'claude' | 'neko' | 'usage' | 'modules' | 'about'

export const SETTINGS_PAGES: { id: SettingsPage; label: string; icon: LucideIcon }[] = [
  { id: 'general', label: 'Geral', icon: SlidersHorizontal },
  { id: 'bar', label: 'Barra', icon: PanelBottom },
  { id: 'keys', label: 'Teclado', icon: Keyboard },
  { id: 'closed', label: 'Fechado', icon: PanelTop },
  { id: 'claude', label: 'Claude', icon: Bot },
  { id: 'neko', label: 'Neko', icon: Cat },
  { id: 'usage', label: 'Uso da IA', icon: Gauge },
  { id: 'modules', label: 'Módulos', icon: Puzzle },
  { id: 'about', label: 'Sobre', icon: Info },
]

// Identificador de cada ajuste: a linha dele na página leva data-setting="<id>" (a busca rola até ela).
// Ajuste novo = id novo aqui + entrada no índice da busca (lib/settings-index.ts)
export const SETTING_IDS = [
  // Geral
  'general.size',
  'general.display',
  'general.openPanel',
  'general.focus',
  'general.sound',
  'general.meetings',
  // Barra
  'bar.use',
  'bar.hideTaskbar',
  'bar.openApps',
  'bar.reserve',
  'bar.status',
  'bar.date',
  'bar.where',
  'bar.back',
  // Teclado
  'keys.enabled',
  'keys.search',
  'keys.notices',
  'keys.quick',
  'keys.tray',
  'keys.anticheat',
  'keys.state',
  // Fechado
  'closed.mascot',
  'closed.time',
  'closed.seconds',
  'closed.media',
  'closed.limit',
  'closed.system',
  'closed.queue',
  'closed.fps',
  'closed.usage',
  'closed.agents',
  // Claude
  'claude.integration',
  'claude.hooks',
  'claude.statusLine',
  'claude.terminal',
  'claude.desktopClick',
  'claude.autoQueue',
  // Neko
  'neko.glow',
  'neko.moods',
  'neko.color',
  'neko.reset',
  // Uso da IA
  'usage.statusLine',
  'usage.showClosed',
  'usage.alerts',
  'usage.levels',
  'usage.readings',
  // Módulos
  'modules.claude',
  'modules.claudeDesktop',
  'modules.media',
  'modules.agenda',
  'modules.apps',
  'modules.accessories',
  'modules.docker',
  'modules.agents',
  'modules.usage',
  'modules.queue',
  // Sobre
  'about.version',
  'about.update',
  'about.pull',
  'about.restart',
  'about.reload',
  'about.quit',
  'about.log',
  'about.data',
  'about.watchdog',
] as const

export type SettingId = (typeof SETTING_IDS)[number]
