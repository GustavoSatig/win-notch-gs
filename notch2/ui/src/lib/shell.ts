// Partes do notch que o host pode abrir sozinho (tecla Win e atalhos): o contrato da mensagem 'shellOpen'
import type { SettingsPage } from './settings-pages'

/** apps: busca de apps | notices: Avisos do notch | device: aba Controle | tray: Apps › Bandeja (ícones da bandeja) | windows: visão de tarefas do notch (Win+Tab) */
export type ShellPart = 'apps' | 'notices' | 'device' | 'tray' | 'windows'

/** Parte que o shellAck confirma: as de cima ou 'slot' (Win+1…9 abrem a vaga N do dock; só a interface do dock sabe qual app é) */
export type ShellAckPart = ShellPart | 'slot'

/**
 * Destino de um botão do notch: as partes do host e os destinos só da interface
 * (now: aba Agora | queue: aba Fila | agents: Agora com a tela dos Agentes aberta | media: Agora com a tela Música aberta | notes: Agora com a tela Notas aberta | tasks: Agora com a tela Hoje (tarefas) aberta | calendar: Agora com a Agenda aberta |
 * background: Controle › Segundo plano | printer: Controle › Impressora | settings: uma página dos Ajustes)
 */
export type PanelTarget = ShellPart | 'now' | 'queue' | 'agents' | 'media' | 'notes' | 'tasks' | 'calendar' | 'background' | 'printer' | { settings: SettingsPage }

/** Abas do painel */
export type PanelTab = 'now' | 'queue' | 'device' | 'apps'

/** O que o painel mostra para um destino (null = não mexe) */
export interface PanelView {
  tab: PanelTab | null
  /** central de Avisos por cima das abas */
  notices: boolean
  /** parte aberta na aba Apps */
  appsPane: 'windows' | 'tray' | null
  /** Agenda aberta na aba Agora */
  calendar: boolean
  /** tela dos Agentes aberta na aba Agora */
  agents: boolean
  /** tela Música aberta na aba Agora */
  media: boolean
  /** tela Notas aberta na aba Agora */
  notes: boolean
  /** tela Hoje (tarefas) aberta na aba Agora */
  tasks: boolean
  /** página dos Ajustes por cima das abas */
  settings: SettingsPage | null
  /** pedido para a aba Controle abrir o Segundo plano */
  background: boolean
  /** pedido para a aba Controle abrir a Impressora */
  printer: boolean
  /** visão de tarefas (grade de janelas) por cima das abas */
  windows: boolean
}

const NOTHING: PanelView = { tab: null, notices: false, appsPane: null, calendar: false, agents: false, media: false, notes: false, tasks: false, settings: null, background: false, printer: false, windows: false }

/** Traduz um destino no que o painel mostra; agenda = módulo Agenda ligado (sem ele, a hora leva a Ajustes › Módulos) */
export function panelView(target: PanelTarget, agenda: boolean): PanelView {
  if (typeof target === 'object') return { ...NOTHING, settings: target.settings }
  switch (target) {
    case 'notices':
      return { ...NOTHING, notices: true }
    case 'windows':
      return { ...NOTHING, windows: true }
    case 'apps':
      return { ...NOTHING, tab: 'apps', appsPane: 'windows' }
    case 'tray':
      return { ...NOTHING, tab: 'apps', appsPane: 'tray' }
    case 'calendar':
      return agenda ? { ...NOTHING, tab: 'now', calendar: true } : { ...NOTHING, settings: 'modules' }
    case 'agents':
      return { ...NOTHING, tab: 'now', agents: true }
    case 'media':
      return { ...NOTHING, tab: 'now', media: true }
    case 'notes':
      return { ...NOTHING, tab: 'now', notes: true }
    case 'tasks':
      return { ...NOTHING, tab: 'now', tasks: true }
    case 'background':
      return { ...NOTHING, tab: 'device', background: true }
    case 'printer':
      return { ...NOTHING, tab: 'device', printer: true }
    default:
      return { ...NOTHING, tab: target }
  }
}
