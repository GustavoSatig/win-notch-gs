// Menu "Desligar e mais" (⏻ do menu rápido) e menu suspenso do ⏻ do cabeçalho: energia, atalhos do sistema e o próprio notch.
// Funções puras (rodam no node --test)
import type { UiMessage } from '../contracts/messages'
import { can, canHibernate, type Capabilities } from './capabilities'
import type { LaunchTarget } from './device'
import { MENU_HEADER_H, MENU_ROW_H } from './menu-confirm'
import type { PowerAskAction } from './remote-power'

export type PowerPlatform = 'windows' | 'linux' | 'macos'
export type PowerIconName = 'lock' | 'moon' | 'snowflake' | 'restart' | 'power' | 'logout' | 'taskmgr' | 'devices' | 'terminal' | 'settings' | 'notch' | 'close'
export type PowerItemId = Extract<LaunchTarget, 'lock' | 'sleep' | 'hibernate' | 'restart' | 'shutdown' | 'signout' | 'taskmgr' | 'devmgmt' | 'terminal' | 'settings'> | 'notchRestart' | 'notchQuit'
/** Os itens que viram `launch` no host (todos menos os dois do próprio notch) */
export type PowerLaunchId = Exclude<PowerItemId, 'notchRestart' | 'notchQuit'>
export type PowerSection = 'power' | 'tools' | 'notch'
/** now = roda no primeiro clique | countdown = o host faz a contagem de 10 s (cartão com Agora e Cancelar) | twice = pede um segundo clique em 4 s */
export type PowerRun = 'now' | 'countdown' | 'twice'

export interface PowerItem {
  id: PowerItemId
  label: string
  icon: PowerIconName
  section: PowerSection
  run: PowerRun
  /** só aparece com a capacidade `hibernate` */
  needs?: 'hibernate'
  /** em quais sistemas o item aparece */
  platforms: readonly PowerPlatform[]
}

/** O que o menu faz com um item: manda `launch`, pede a contagem ao host, fecha o notch ou reinicia o notch */
export type PowerItemAction = { launch: PowerLaunchId } | { ask: PowerAskAction } | { quit: true } | { reopen: true }

export const POWER_ROW_H = MENU_ROW_H
export const POWER_PAD = 8
export const POWER_HEADER_H = MENU_HEADER_H
export const POWER_SEPARATOR_H = 9
/** As seções que não são Energia (atalhos e notch) ficam numa grade de duas colunas: o cartão inteiro cabe na janela G com o dock */
export const POWER_GRID_COLS = 2
export const POWER_SECTIONS: readonly PowerSection[] = ['power', 'tools', 'notch']

const ALL: readonly PowerPlatform[] = ['windows', 'linux', 'macos']

// Rótulos de base; as reticências dos itens de contagem e "Sair da sessão" no Linux saem em powerItems
export const POWER_ITEMS: readonly PowerItem[] = [
  { id: 'lock', label: 'Bloquear', icon: 'lock', section: 'power', run: 'now', platforms: ALL },
  { id: 'sleep', label: 'Suspender', icon: 'moon', section: 'power', run: 'now', platforms: ALL },
  { id: 'hibernate', label: 'Hibernar', icon: 'snowflake', section: 'power', run: 'now', needs: 'hibernate', platforms: ALL },
  { id: 'restart', label: 'Reiniciar', icon: 'restart', section: 'power', run: 'countdown', platforms: ALL },
  { id: 'shutdown', label: 'Desligar', icon: 'power', section: 'power', run: 'countdown', platforms: ALL },
  { id: 'signout', label: 'Sair da conta', icon: 'logout', section: 'power', run: 'countdown', platforms: ALL },
  { id: 'taskmgr', label: 'Tarefas', icon: 'taskmgr', section: 'tools', run: 'now', platforms: ALL },
  { id: 'devmgmt', label: 'Dispositivos', icon: 'devices', section: 'tools', run: 'now', platforms: ['windows'] },
  { id: 'terminal', label: 'Terminal', icon: 'terminal', section: 'tools', run: 'now', platforms: ALL },
  { id: 'settings', label: 'Configurações', icon: 'settings', section: 'tools', run: 'now', platforms: ALL },
  { id: 'notchRestart', label: 'Reiniciar o notch', icon: 'notch', section: 'notch', run: 'now', platforms: ALL },
  { id: 'notchQuit', label: 'Fechar o notch', icon: 'close', section: 'notch', run: 'twice', platforms: ALL },
]

export interface PowerOptions {
  /** o host sabe hibernar (capacidade `hibernate`) */
  hibernate?: boolean
  /** o host faz a contagem de 10 s (capacidade `powerCountdown`); sem ela Reiniciar, Desligar e Sair voltam aos dois cliques */
  countdown?: boolean
  /** quais seções entram (padrão: todas) */
  sections?: readonly PowerSection[]
}

/** O que o host deste menu sabe fazer, a partir das capacidades: Hibernar só com a chave `hibernate`; a contagem vale quando a chave não é falsa */
export function powerOptions(capabilities: Capabilities, sections?: readonly PowerSection[]): PowerOptions {
  return { hibernate: canHibernate(capabilities), countdown: can(capabilities, 'powerCountdown'), sections }
}

/** Os itens do menu, na ordem: Hibernar só com a capacidade; sem `countdown` os itens de contagem viram `twice` (sem reticências); no Linux "Sair da sessão" */
export function powerItems(platform: PowerPlatform, opts: PowerOptions = {}): PowerItem[] {
  const { hibernate = false, countdown = true, sections = POWER_SECTIONS } = opts
  return POWER_ITEMS.filter((i) => i.platforms.includes(platform) && sections.includes(i.section) && (i.needs !== 'hibernate' || hibernate)).map((i) => {
    const label = i.id === 'signout' && platform === 'linux' ? 'Sair da sessão' : i.label
    if (i.run !== 'countdown') return { ...i, label }
    return countdown ? { ...i, label: `${label}…` } : { ...i, label, run: 'twice' }
  })
}

/** O que fazer com o item: contagem do host, launch direto, fechar ou reiniciar o notch */
export function powerItemAction(item: Pick<PowerItem, 'id' | 'run'>): PowerItemAction {
  if (item.id === 'notchQuit') return { quit: true }
  if (item.id === 'notchRestart') return { reopen: true }
  if (item.run === 'countdown' && (item.id === 'restart' || item.id === 'shutdown' || item.id === 'signout')) return { ask: item.id }
  return { launch: item.id as PowerLaunchId }
}

/** A mensagem que o notch manda ao host para o item */
export function powerItemMessage(item: Pick<PowerItem, 'id' | 'run'>): UiMessage {
  const action = powerItemAction(item)
  if ('ask' in action) return { type: 'powerAsk', action: action.ask }
  if ('quit' in action) return { type: 'quit' }
  if ('reopen' in action) return { type: 'maintenance', action: 'restart' }
  return { type: 'launch', target: action.launch }
}

export interface PowerHeight extends PowerOptions {
  /** o cartão tem o título "Desligar e mais" (o menu suspenso do cabeçalho não tem); padrão true */
  header?: boolean
}

/** Altura do menu (px de CSS): título, uma linha por item de Energia (uma coluna), um separador e as linhas da grade de duas colunas (atalhos e notch) */
export function powerMenuHeight(platform: PowerPlatform, opts: PowerHeight = {}): number {
  const { header = true, ...power } = opts
  const items = powerItems(platform, power)
  const column = items.filter((i) => i.section === 'power').length
  const grid = items.length - column
  return POWER_PAD * 2 + (header ? POWER_HEADER_H : 0) + column * POWER_ROW_H + (column > 0 && grid > 0 ? POWER_SEPARATOR_H : 0) + Math.ceil(grid / POWER_GRID_COLS) * POWER_ROW_H
}
