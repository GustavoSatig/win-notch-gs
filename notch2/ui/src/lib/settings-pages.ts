import { Bot, Cat, Gauge, Info, Keyboard, Palette, PanelBottom, PanelTop, Puzzle, SlidersHorizontal, type LucideIcon } from 'lucide-react'

// Páginas da coluna lateral dos Ajustes (na ordem em que aparecem)
export type SettingsPage = 'general' | 'mode' | 'closed' | 'style' | 'keys' | 'claude' | 'neko' | 'usage' | 'modules' | 'about'

export const SETTINGS_PAGES: { id: SettingsPage; label: string; icon: LucideIcon }[] = [
  { id: 'general', label: 'Geral', icon: SlidersHorizontal },
  { id: 'mode', label: 'Modo', icon: PanelBottom },
  { id: 'closed', label: 'Faixa', icon: PanelTop },
  { id: 'style', label: 'Estilo', icon: Palette },
  { id: 'keys', label: 'Teclado', icon: Keyboard },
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
  'general.openPanel',
  'general.focus',
  'general.sound',
  'general.meetings',
  // Modo
  'mode.layout',
  'mode.dockEdge',
  'mode.hideTaskbar',
  'mode.reserve',
  'mode.openApps',
  'mode.openFirst',
  'mode.thumbnails',
  'mode.notifications',
  'mode.status',
  'mode.tray',
  'mode.date',
  // Faixa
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
  // Estilo
  'style.theme',
  'style.same',
  'style.background',
  'style.border',
  'style.glow',
  'style.limit',
  // Teclado
  'keys.enabled',
  'keys.search',
  'keys.notices',
  'keys.quick',
  'keys.tray',
  'keys.digits',
  'keys.anticheat',
  'keys.state',
  // Claude
  'claude.integration',
  'claude.hooks',
  'claude.statusLine',
  'claude.terminal',
  'claude.desktopClick',
  'claude.autoQueue',
  // Neko
  'neko.moods',
  'neko.color',
  'neko.reset',
  'neko.species',
  'neko.gestures',
  'neko.accessories',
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
  'modules.chat',
  'modules.work',
  'modules.printer',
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
