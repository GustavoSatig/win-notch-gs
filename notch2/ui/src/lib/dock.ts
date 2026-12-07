// Dock: o notch fechado como barra de tarefas. Tipos das mensagens do host (dock.ps1) e das ações da interface

/** Uma janela aberta de um app do dock (mais recente primeiro dentro do app) */
export interface DockWindow {
  id: string
  title: string
  minimized: boolean
  /** pedindo atenção (piscando na barra) */
  flashing: boolean
}

/** Um app do dock: fixado, aberto ou os dois; as janelas do mesmo app ficam agrupadas */
export interface DockApp {
  /** 'aumid:<AUMID>' ou 'exe:<caminho do .exe em minúsculas>' */
  key: string
  name: string
  /** chave 'app:<parsing>' (o mesmo esquema do Send-AppIcons); o ícone chega por 'image' e fica em lib/app-icons */
  icon: string | null
  pinned: boolean
  /** id do app fixado em apps.json (para desafixar); null se não está fixado */
  pinId: string | null
  /** dá para abrir outra instância (o app tem entrada no Menu Iniciar) */
  launchable: boolean
  windows: DockWindow[]
}

/** Estado do sistema nos ícones de status do dock */
export interface DockStatus {
  net: 'wifi' | 'cable' | 'none'
  /** 0 a 100; null = sem leitura */
  volume: number | null
  muted: boolean
  /** 0 a 100; null = sem bateria */
  battery: number | null
  charging: boolean
}

export type DockWindowAction = 'focus' | 'minimize' | 'close'

// ---------- Medidas e textos do dock (interface) ----------

/** Largura máxima do dock em px de CSS (a janela do host tem 900) */
export const DOCK_MAX_W = 800
/** Vaga de um app: ícone de 22 px com folga */
export const DOCK_SLOT_W = 32
/** Mínimo de vagas, mesmo com o resto do dock largo */
export const DOCK_MIN_SLOTS = 4
/** Aviso ao lado do Neko: até 260 px, nunca menos que 110 */
export const DOCK_NOTICE_MAX_W = 260
export const DOCK_NOTICE_MIN_W = 110
/** Altura e raio do dock (a base do Modo Dock) */
export const DOCK_H = 40
export const DOCK_R = 18
/** Folga entre o dock e a borda de baixo da tela */
export const DOCK_BASE_GAP = 6
/** Vão entre o dock e o cartão em cima dele (aviso, menu ou painel) */
export const DOCK_CARD_GAP = 8
/** Área clicável a mais em cada lateral do dock */
export const DOCK_SIDE_HIT = 12
/** Teto do cartão de pergunta no Modo Dock (a janela tem 420 de altura; no Modo Notch o teto é 360) */
export const DOCK_QUESTION_MAX_H = 320
/** Menu do botão direito num app */
export const DOCK_MENU_W = 320
export const DOCK_MENU_MAX_H = 240
export const DOCK_MENU_MAX_WINDOWS = 4

/** Quantas vagas ficam à vista: o que sobra da largura máxima depois do resto do dock (chrome); os demais rolam para os lados */
export function dockSlots(count: number, chromeWidth: number): { shown: number } {
  const fit = Math.floor((DOCK_MAX_W - chromeWidth) / DOCK_SLOT_W)
  return { shown: Math.min(count, Math.max(DOCK_MIN_SLOTS, fit)) }
}

/** Como o app aparece na barra: sem janela, em foco, aberto ou só minimizado */
export type DockIndicator = 'none' | 'focus' | 'open' | 'minimized'

export function dockIndicator(app: DockApp, foreground: string | null): DockIndicator {
  if (!app.windows.length) return 'none'
  if (foreground === app.key) return 'focus'
  return app.windows.every((w) => w.minimized) ? 'minimized' : 'open'
}

export const dockFlashing = (app: DockApp) => app.windows.some((w) => w.flashing)

/** Dica ao passar o mouse: "Nome · 2 janelas" */
export function dockAppTitle(app: DockApp): string {
  const n = app.windows.length
  return n ? `${app.name} · ${n} ${n === 1 ? 'janela' : 'janelas'}` : app.name
}

/** Altura do menu de um app (em px de CSS): título, janelas (até 4), chips de ação */
export function dockMenuHeight(app: DockApp): number {
  const rows = Math.min(app.windows.length, DOCK_MENU_MAX_WINDOWS)
  const extra = app.windows.length > DOCK_MENU_MAX_WINDOWS ? 16 : 0
  const chipRows = app.windows.length ? 2 : 1
  const sections = 2 + (rows ? 1 : 0) + (extra ? 1 : 0)
  return Math.min(DOCK_MENU_MAX_H, 16 + 30 + rows * 28 + extra + chipRows * 30 + (chipRows - 1) * 4 + (sections - 1) * 4)
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** "qui 04/12" */
export function dockDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${WEEKDAYS[d.getDay()]} ${p(d.getDate())}/${p(d.getMonth() + 1)}`
}

/** Dica dos ícones de status */
export function dockStatusTitle(s: DockStatus): string {
  const net = s.net === 'wifi' ? 'Wi-Fi' : s.net === 'cable' ? 'Cabo' : 'Sem rede'
  const vol = s.volume === null ? '' : s.muted ? ' · som mudo' : ` · som ${s.volume}%`
  const bat = s.battery === null ? '' : ` · bateria ${s.battery}%${s.charging ? ' (carregando)' : ''}`
  return `${net}${vol}${bat}\nClique para abrir a aba Note`
}
