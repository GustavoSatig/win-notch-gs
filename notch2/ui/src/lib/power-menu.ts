// Minimenu do ⊞ do dock (botão direito): energia e atalhos do sistema. Funções puras (rodam no node --test)
import type { LaunchTarget } from './device'

export type PowerPlatform = 'windows' | 'linux' | 'macos'
export type PowerIconName = 'lock' | 'moon' | 'restart' | 'power' | 'logout' | 'taskmgr' | 'devices' | 'terminal' | 'settings'
export type PowerItemId = Extract<LaunchTarget, 'lock' | 'sleep' | 'restart' | 'shutdown' | 'signout' | 'taskmgr' | 'devmgmt' | 'terminal' | 'settings'>

export interface PowerItem {
  id: PowerItemId
  label: string
  icon: PowerIconName
  section: 'power' | 'tools'
  /** pede um segundo clique (4 s) antes de executar */
  confirm: boolean
  /** em quais sistemas o item aparece */
  platforms: readonly PowerPlatform[]
}

/** Quanto tempo o item fica "armado" depois do primeiro clique */
export const POWER_ARM_MS = 4000
export const POWER_ROW_H = 28
export const POWER_PAD = 8
export const POWER_HEADER_H = 26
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

export interface PowerMenuState {
  /** item esperando o segundo clique, e quando foi armado (ms) */
  armed: { id: PowerItemId; at: number } | null
}

export const POWER_MENU_IDLE: PowerMenuState = { armed: null }

/** O item ainda está armado agora? (passou de POWER_ARM_MS = não) */
export function armedId(state: PowerMenuState, now: number): PowerItemId | null {
  return state.armed && now - state.armed.at <= POWER_ARM_MS ? state.armed.id : null
}

/** Texto do item: armado vira "Reiniciar? Clique de novo" */
export function powerLabel(item: PowerItem, armed: boolean): string {
  return armed ? `${item.label}? Clique de novo` : item.label
}

/**
 * Clique num item. Sem confirmação: executa. Com confirmação: o 1º clique arma (4 s), o 2º no mesmo item executa;
 * clicar noutro item arma o outro (o primeiro desarma). `run` é o que o host deve fazer, ou ausente.
 */
export function pressPowerItem(state: PowerMenuState, id: PowerItemId, now: number, platform: PowerPlatform = 'windows'): { state: PowerMenuState; run?: PowerItemId } {
  const item = powerItems(platform).find((i) => i.id === id)
  if (!item) return { state }
  if (!item.confirm) return { state: POWER_MENU_IDLE, run: id }
  if (armedId(state, now) === id) return { state: POWER_MENU_IDLE, run: id }
  return { state: { armed: { id, at: now } } }
}

/** Sair do item, Esc ou passar o prazo: desarma */
export function cancelPower(): PowerMenuState {
  return POWER_MENU_IDLE
}
