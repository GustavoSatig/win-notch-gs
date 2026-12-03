// Bateria dos acessórios sem fio (mouse, fone, controle) lida pelo host

export type AccessoryKind = 'mouse' | 'keyboard' | 'headset' | 'controller'

export interface Accessory {
  id: string
  name: string
  kind: AccessoryKind
  /** 0-100; null = carregando sem nível conhecido */
  level: number | null
  charging: boolean
  /** false = só "conectado" (mouse USB genérico, sem leitura de bateria) */
  hasBattery: boolean
}

export const LOW_BATTERY = 15 // abaixo disso: aviso no notch (uma vez) e número em vermelho
export const LOW_RESET = 20 // o aviso volta a valer depois que passar disso (ou carregar)

const ORDER: AccessoryKind[] = ['mouse', 'keyboard', 'headset', 'controller']
export const sortAccessories = (list: Accessory[]) => [...list].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.name.localeCompare(b.name))

export const KIND_LABEL: Record<AccessoryKind, string> = { mouse: 'Mouse', keyboard: 'Teclado', headset: 'Fone', controller: 'Controle' }

export const isLow = (a: Accessory) => !a.charging && a.level !== null && a.level < LOW_BATTERY

export const batteryColor = (a: Accessory) => (a.charging ? '#34D399' : a.level === null ? 'rgba(255,255,255,0.4)' : a.level < LOW_BATTERY ? '#F87171' : a.level < 30 ? '#FBBF24' : '#34D399')
