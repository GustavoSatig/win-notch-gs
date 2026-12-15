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
  | 'startup'
  | 'background'
  | 'gameMode'
  | 'quickSettings'
  | 'wifiJoin'
  | 'perMonitorDpi'
  | 'fileSearch'
  | 'winKey'
  | 'keyOsd'
  | 'tray'
  | 'trayMenu'
  | 'drives'
  | 'privacyUse'
  | 'transparency'
  | 'aiChat'
  | 'work'
  | 'printer'
  | 'phone'
  | 'tailscale'
  | 'vpn'
  | 'api'
  | 'shortcuts'

export type CapabilityMap = Partial<Record<Capability, boolean>>

export interface Capabilities {
  platform: 'windows' | 'linux' | 'macos'
  shell: 'wpf-webview2' | 'electron' | 'tauri'
  hostVersion: string
  caps: CapabilityMap
}

/** Antes do host mandar (ou host antigo): Windows com tudo disponível */
export const DEFAULT_CAPABILITIES: Capabilities = { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: {} }

export function can(capabilities: Capabilities, capability: Capability): boolean {
  return capabilities.caps[capability] !== false
}
