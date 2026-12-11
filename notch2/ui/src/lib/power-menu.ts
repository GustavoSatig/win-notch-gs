// Minimenu do ⊞ do dock (botão direito): energia e atalhos do sistema. Funções puras (rodam no node --test)
import type { LaunchTarget } from './device'
import { MENU_HEADER_H, MENU_ROW_H } from './menu-confirm'

export type PowerPlatform = 'windows' | 'linux' | 'macos'
export type PowerIconName = 'lock' | 'moon' | 'restart' | 'power' | 'logout' | 'taskmgr' | 'devices' | 'terminal' | 'settings'
export type PowerItemId = Extract<LaunchTarget, 'lock' | 'sleep' | 'restart' | 'shutdown' | 'signout' | 'taskmgr' | 'devmgmt' | 'terminal' | 'settings'>

export interface PowerItem {
  id: PowerItemId
  label: string
  icon: PowerIconName
  section: 'power' | 'tools'
  /** pede um segundo clique (CONFIRM_MS) antes de executar */
  confirm: boolean
  /** em quais sistemas o item aparece */
  platforms: readonly PowerPlatform[]
}

export const POWER_ROW_H = MENU_ROW_H
export const POWER_PAD = 8
export const POWER_HEADER_H = MENU_HEADER_H
export const POWER_SEPARATOR_H = 9

const ALL: readonly PowerPlatform[] = ['windows', 'linux', 'macos']

export const POWER_ITEMS: readonly PowerItem[] = [
  { id: 'lock', label: 'Bloquear', icon: 'lock', section: 'power', confirm: false, platforms: ALL },
  { id: 'sleep', label: 'Suspender', icon: 'moon', section: 'power', confirm: true, platforms: ALL },
  { id: 'restart', label: 'Reiniciar', icon: 'restart', section: 'power', confirm: true, platforms: ALL },
  { id: 'shutdown', label: 'Desligar', icon: 'power', section: 'power', confirm: true, platforms: ALL },
  { id: 'signout', label: 'Sair', icon: 'logout', section: 'power', confirm: true, platforms: ALL },
  { id: 'taskmgr', label: 'Gerenciador de Tarefas', icon: 'taskmgr', section: 'tools', confirm: false, platforms: ALL },
  { id: 'devmgmt', label: 'Gerenciador de Dispositivos', icon: 'devices', section: 'tools', confirm: false, platforms: ['windows'] },
  { id: 'terminal', label: 'Terminal', icon: 'terminal', section: 'tools', confirm: false, platforms: ALL },
  { id: 'settings', label: 'Configurações', icon: 'settings', section: 'tools', confirm: false, platforms: ALL },
]

/** Os itens do sistema, na ordem do menu (Gerenciador de Dispositivos some fora do Windows) */
export function powerItems(platform: PowerPlatform): PowerItem[] {
  return POWER_ITEMS.filter((i) => i.platforms.includes(platform))
}

/** Altura do cartão (px de CSS): título, uma linha por item e o separador entre as duas seções */
export function powerMenuHeight(platform: PowerPlatform): number {
  return POWER_PAD * 2 + POWER_HEADER_H + powerItems(platform).length * POWER_ROW_H + POWER_SEPARATOR_H
}
