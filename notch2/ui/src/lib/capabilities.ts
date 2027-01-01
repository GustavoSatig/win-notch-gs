// O que o host sabe fazer na máquina onde roda. Chave ausente vale true: um host antigo continua funcionando

export type Capability =
  | 'avell'
  | 'gpu'
  | 'docker'
  | 'bluetooth'
  | 'btPair'
  | 'fps'
  | 'claudeDesktop'
  | 'taskbar'
  | 'dock'
  | 'appBar'
  | 'dockTop'
  | 'dockThumbs'
  | 'windowsView'
  | 'dockBadges'
  | 'notifList'
  | 'dockJump'
  | 'browserTabs'
  | 'startup'
  | 'background'
  | 'gameMode'
  | 'quickSettings'
  | 'wifiJoin'
  | 'perMonitorDpi'
  | 'fileSearch'
  | 'winKey'
  | 'keyOsd'
  | 'micKey'
  | 'askKeys'
  | 'volumeStep'
  | 'screenshots'
  | 'tray'
  | 'trayMenu'
  | 'drives'
  | 'privacyUse'
  | 'appActions'
  | 'transparency'
  | 'aiChat'
  | 'work'
  | 'printer'
  | 'phone'
  | 'tailscale'
  | 'vpn'
  | 'api'
  | 'shortcuts'
  | 'powerCountdown'
  | 'hibernate'
  | 'dockWindow'
  | 'wallpaper'
  | 'profiles'
  | 'profilesAuto'
  | 'settingsTransfer'
  | 'notes'
  | 'tasks'
  | 'virtualDesktops'

export type CapabilityMap = Partial<Record<Capability, boolean>>

export interface Capabilities {
  platform: 'windows' | 'linux' | 'macos'
  shell: 'wpf-webview2' | 'electron' | 'tauri'
  hostVersion: string
  caps: CapabilityMap
}

/** Antes do host mandar (ou host antigo): Windows com tudo disponível */
export const DEFAULT_CAPABILITIES: Capabilities = { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: {} }

/** Exceções: aqui a chave ausente vale false (host antigo e Linux não têm perfis nem levam os ajustes para outro PC). Em `can`, e não numa função à parte, para a busca dos Ajustes e os comandos seguirem a mesma regra */
const ONLY_IF_SAID: readonly Capability[] = ['profiles', 'profilesAuto', 'settingsTransfer', 'notes', 'tasks', 'virtualDesktops', 'browserTabs', 'appActions']

export function can(capabilities: Capabilities, capability: Capability): boolean {
  return ONLY_IF_SAID.includes(capability) ? capabilities.caps[capability] === true : capabilities.caps[capability] !== false
}

/**
 * Os atalhos do cartão do Claude (Ctrl+Alt+Enter e Ctrl+Alt+Backspace) só existem quando o host diz que sabe registrá-los: chave ausente vale false
 * (host antigo e Linux não sabem), ao contrário das outras capacidades
 */
export function canAskKeys(capabilities: Capabilities): boolean {
  return capabilities.caps.askKeys === true
}

/**
 * A roda do mouse no volume só vale quando o host diz que sabe somar passos ao volume (volumeStep): chave ausente vale false
 * (host antigo e Linux não sabem), ao contrário das outras capacidades
 */
export function canVolumeStep(capabilities: Capabilities): boolean {
  return capabilities.caps.volumeStep === true
}

/**
 * O print vira cartão só quando o host diz que vigia a pasta de prints (screenshots): chave ausente vale false
 * (host antigo e Linux não sabem), ao contrário das outras capacidades
 */
export function canScreenshots(capabilities: Capabilities): boolean {
  return capabilities.caps.screenshots === true
}

/**
 * Hibernar só aparece quando o host diz que o PC hiberna: aqui a chave ausente vale false (host antigo não sabe hibernar),
 * ao contrário das outras capacidades
 */
export function canHibernate(capabilities: Capabilities): boolean {
  return capabilities.caps.hibernate === true
}

/**
 * "Os dois" (notch e dock em janelas separadas) só aparece quando o host diz que sabe abrir a segunda janela: chave ausente vale false
 * (host antigo e Linux não sabem), ao contrário das outras capacidades
 */
export function canDockWindow(capabilities: Capabilities): boolean {
  return capabilities.caps.dockWindow === true
}

/**
 * O vidro fosco (papel de parede por baixo do fundo) só aparece quando o host diz que sabe ler o papel de parede da tela: chave ausente vale false
 * (host antigo e Linux não sabem), ao contrário das outras capacidades
 */
export function canWallpaper(capabilities: Capabilities): boolean {
  return capabilities.caps.wallpaper === true
}
