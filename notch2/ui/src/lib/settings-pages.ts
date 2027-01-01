import { Bot, Cat, Dock, Gauge, Info, Keyboard, Layers, MonitorSmartphone, Paintbrush, Palette, PanelTop, Puzzle, Smartphone, SlidersHorizontal, Zap, type LucideIcon } from 'lucide-react'

// Páginas da coluna lateral dos Ajustes (na ordem em que aparecem)
export type SettingsPage = 'general' | 'items' | 'mode' | 'dock' | 'style' | 'profiles' | 'keys' | 'claude' | 'neko' | 'usage' | 'phone' | 'phoneRemote' | 'shortcuts' | 'modules' | 'about'

export interface SettingsPageInfo {
  id: SettingsPage
  label: string
  icon: LucideIcon
  /** página-mãe: esta vira aba dentro dela e não aparece na coluna */
  parent?: SettingsPage
  /** nome da aba da própria página-mãe (a primeira aba), quando ela tem abas */
  tabLabel?: string
}

export const SETTINGS_PAGES: SettingsPageInfo[] = [
  { id: 'general', label: 'Geral', icon: SlidersHorizontal, tabLabel: 'Geral' },
  { id: 'modules', label: 'Módulos', icon: Puzzle, parent: 'general' },
  { id: 'items', label: 'Aparência', icon: Palette, tabLabel: 'O que aparece' },
  { id: 'mode', label: 'Modo', icon: PanelTop, parent: 'items' },
  { id: 'style', label: 'Estilo', icon: Paintbrush, parent: 'items' },
  { id: 'profiles', label: 'Perfis', icon: Layers, parent: 'items' },
  { id: 'neko', label: 'Neko', icon: Cat },
  { id: 'dock', label: 'Dock', icon: Dock },
  { id: 'keys', label: 'Teclado', icon: Keyboard },
  { id: 'claude', label: 'Claude', icon: Bot, tabLabel: 'Integração' },
  { id: 'usage', label: 'Uso da IA', icon: Gauge, parent: 'claude' },
  { id: 'phone', label: 'Celular', icon: Smartphone, tabLabel: 'Conexão' },
  { id: 'phoneRemote', label: 'Tela', icon: MonitorSmartphone, parent: 'phone' },
  { id: 'shortcuts', label: 'Atalhos', icon: Zap, parent: 'phone' },
  { id: 'about', label: 'Sobre', icon: Info },
]

/** Páginas da coluna lateral: sem as que são aba de outra e sem as escondidas */
export const navPages = (hidden: SettingsPage[] = []): SettingsPageInfo[] => SETTINGS_PAGES.filter((p) => !p.parent && !hidden.includes(p.id))

/** Página da coluna que fica acesa para esta (a mãe, se for aba) */
export const navOwner = (page: SettingsPage): SettingsPage => SETTINGS_PAGES.find((p) => p.id === page)?.parent ?? page

/** Abas da página (a mãe e as filhas, na ordem, sem as escondidas); vazio se sobra uma só */
export function pageTabs(page: SettingsPage, hidden: SettingsPage[] = []): SettingsPageInfo[] {
  const owner = navOwner(page)
  const tabs = SETTINGS_PAGES.filter((p) => (p.id === owner || p.parent === owner) && !hidden.includes(p.id))
  return tabs.length > 1 ? tabs : []
}

/** As escondidas mais as filhas delas: página-mãe escondida leva as abas junto */
export const withHiddenChildren = (hidden: SettingsPage[]): SettingsPage[] =>
  SETTINGS_PAGES.filter((p) => hidden.includes(p.id) || (p.parent !== undefined && hidden.includes(p.parent))).map((p) => p.id)

// Identificador de cada ajuste: a linha dele na página leva data-setting="<id>" (a busca rola até ela).
// Ajuste novo = id novo aqui + entrada no índice da busca (lib/settings-index.ts)
export const SETTING_IDS = [
  // Geral
  'general.size',
  'general.openPanel',
  'general.packs',
  'general.focus',
  'general.meetings',
  'general.screenshots',
  'general.wheelVolume',
  'general.windowsFocus',
  // O que aparece (a tela dos itens do notch e do dock)
  'items.profile',
  'items.windows',
  'items.apps',
  'items.trayMenu',
  'items.bell',
  'items.desktop',
  // Modo
  'mode.layout',
  'mode.dockEdge',
  'mode.hideTaskbar',
  'mode.reserve',
  // Dock
  'dock.openApps',
  'dock.openFirst',
  'dock.thumbnails',
  'dock.browserTabs',
  'dock.notifications',
  'dock.notifApps',
  'dock.status',
  'dock.tray',
  'dock.trayMenu',
  'dock.date',
  'dock.autoHide',
  'dock.magnify',
  // Indicadores (hoje fichas da tela "O que aparece"; o Modo fino é da aba Modo)
  'closed.mascot',
  'closed.time',
  'closed.seconds',
  'closed.media',
  'closed.limit',
  'closed.system',
  'closed.battery',
  'closed.queue',
  'closed.fps',
  'closed.usage',
  'closed.agents',
  'closed.thin',
  // Estilo
  'style.theme',
  'style.same',
  'style.background',
  'style.border',
  'style.glow',
  'style.accent',
  'style.motion',
  'style.tabs',
  'style.glass',
  'style.limit',
  // Perfis
  'profiles.list',
  'profiles.new',
  'profiles.auto',
  'profiles.transfer',
  // Teclado
  'keys.enabled',
  'keys.search',
  'keys.notices',
  'keys.quick',
  'keys.tray',
  'keys.volume',
  'keys.mic',
  'keys.askKeys',
  'keys.tasks',
  'keys.altTab',
  'keys.digits',
  'keys.anticheat',
  'keys.state',
  // Claude
  'claude.integration',
  'claude.hooks',
  'claude.statusLine',
  'claude.terminal',
  'claude.sound',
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
  'usage.autoRefresh',
  'usage.alerts',
  'usage.levels',
  'usage.readings',
  'usage.accounts',
  // Celular
  'phone.enabled',
  'phone.status',
  'phone.pair',
  'phone.devices',
  'phone.tailscale',
  'phone.screen',
  'phone.mirror',
  'phone.control',
  'phone.screenMinutes',
  // Atalhos do celular
  'shortcuts.list',
  'phone.touchpad',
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
  'about.api',
  'about.version',
  'about.news',
  'about.update',
  'about.checkUpdate',
  'about.restart',
  'about.reload',
  'about.quit',
  'about.log',
  'about.data',
  'about.watchdog',
] as const

export type SettingId = (typeof SETTING_IDS)[number]
