// Aviso dos Ajustes › Modo no Linux: outro dock aberto e o que o gerenciador de janelas não deixa fazer (mensagem `linuxDesktop` do host)
import type { LayoutMode } from './settings'

/** Docks que o host reconhece (a mesma lista de linux/panels.js) e o nome na tela */
const DOCK_NAMES = { plank: 'Plank', 'cairo-dock': 'Cairo-Dock', docky: 'Docky', 'latte-dock': 'Latte Dock' } as const
export type OtherDock = keyof typeof DOCK_NAMES
export type DesktopLimit = 'dock' | 'reserve'

export interface LinuxDesktop {
  /** gerenciador de janelas; '' = o host não sabe */
  name: string
  /** outro dock aberto agora */
  otherDock: OtherDock | null
  /** `dock` = não informa as janelas abertas · `reserve` = não reserva espaço */
  limits: DesktopLimit[]
}

export const NO_LINUX_DESKTOP: LinuxDesktop = { name: '', otherDock: null, limits: [] }

const isOtherDock = (value: unknown): value is OtherDock => typeof value === 'string' && Object.hasOwn(DOCK_NAMES, value)

/** Mensagem do host: dock ou limite desconhecido é ignorado */
export function normalizeLinuxDesktop(raw: { name?: unknown; otherDock?: unknown; limits?: unknown }): LinuxDesktop {
  const limits: unknown[] = Array.isArray(raw.limits) ? raw.limits : []
  return {
    name: typeof raw.name === 'string' ? raw.name : '',
    otherDock: isOtherDock(raw.otherDock) ? raw.otherDock : null,
    limits: (['dock', 'reserve'] as const).filter((l) => limits.includes(l)),
  }
}

/** Avisos da página Modo, na ordem da tela. Só com o dock do notch na tela (Dock ou "Os dois"): no Modo Notch não há dois docks nem reserva */
export function linuxDesktopNotes(desktop: LinuxDesktop, layout: LayoutMode): string[] {
  if (layout === 'notch') return []
  const notes: string[] = []
  if (desktop.otherDock) notes.push(`O ${DOCK_NAMES[desktop.otherDock]} também está aberto. Feche-o e tire-o dos aplicativos de início para não ficarem dois docks.`)
  if (desktop.limits.includes('reserve')) notes.push('Este gerenciador de janelas não deixa reservar espaço.')
  return notes
}
