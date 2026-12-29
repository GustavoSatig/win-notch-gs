// Reabrir na última aba: o que o painel mostrava quando fechou e o que ele abre da próxima vez que abrir sem destino pedido (sem React)
import type { Tab } from './panel-tabs'
import { currentPane } from './panel-size'
import type { SettingsPage } from './settings-pages'

/** Até quanto tempo depois de fechar o painel reabre como estava; passou disso, abre na aba Agora */
export const LAST_PANE_MS = 5 * 60_000

/** Telas de leitura que voltam: Agenda, Agentes, Música, Notas, Hoje (tarefas) e os Ajustes (Avisos, visão de tarefas e telas internas da aba Controle não voltam) */
export type LastSheet = 'calendar' | 'agents' | 'media' | 'notes' | 'tasks' | 'settings' | null

export interface LastPane {
  tab: Tab
  sheet: LastSheet
  /** página dos Ajustes (só com sheet 'settings') */
  page: SettingsPage | null
  /** quando o painel fechou (ms, Date.now) */
  at: number
}

/** O que está na tela: o que o painel sabe no momento em que fecha */
export interface PaneView {
  windows: boolean
  notices: boolean
  settings: boolean
  calendar: boolean
  agents: boolean
  media: boolean
  notes: boolean
  tasks: boolean
  tab: Tab
  page: SettingsPage | null
}

/** A lembrança do que o painel mostrava (a tela que ficava por cima das abas conta só se for uma das que voltam) */
export function snapshotPane(view: PaneView, now: number): LastPane {
  const pane = currentPane(view)
  const sheet: LastSheet = pane === 'calendar' || pane === 'agents' || pane === 'media' || pane === 'notes' || pane === 'tasks' || pane === 'settings' ? pane : null
  return { tab: view.tab, sheet, page: sheet === 'settings' ? view.page : null, at: now }
}

/** O que abrir: a lembrança dentro do prazo, ou a aba Agora. Relógio que andou para trás (lembrança do futuro) = vencida */
export function paneToOpen(last: LastPane | null, now: number): { tab: Tab; sheet: LastSheet; page: SettingsPage | null } {
  const age = last ? now - last.at : -1
  if (!last || age < 0 || age > LAST_PANE_MS) return { tab: 'now', sheet: null, page: null }
  return { tab: last.tab, sheet: last.sheet, page: last.sheet === 'settings' ? last.page : null }
}
