// Tela "Bluetooth" da aba Note, como o host manda (só com a tela aberta)
import { LOW_BATTERY } from './accessories'

export type BluetoothKind = 'mouse' | 'keyboard' | 'headset' | 'controller' | 'phone' | 'other'

export interface BluetoothDevice {
  /** "bt:<mac>" */
  id: string
  name: string
  kind: BluetoothKind
  connected: boolean
  /** 0-100; null = desconectado ou não informa */
  level: number | null
  /** Bluetooth LE */
  le: boolean
  /** aparelho de som: conecta e desconecta pelo notch; os outros abrem as Configurações */
  canConnect: boolean
  /** pedido em andamento */
  busy: 'connect' | 'disconnect' | null
}

export interface BluetoothState {
  radio: { available: boolean; on: boolean }
  devices: BluetoothDevice[]
}

export const BT_KIND_LABEL: Record<BluetoothKind, string> = {
  mouse: 'Mouse',
  keyboard: 'Teclado',
  headset: 'Fone',
  controller: 'Controle',
  phone: 'Celular',
  other: 'Outro',
}

const ORDER: BluetoothKind[] = ['headset', 'mouse', 'keyboard', 'controller', 'phone', 'other']

// Conectados primeiro, depois pelo tipo e pelo nome
export const sortBluetooth = (list: BluetoothDevice[]) =>
  [...list].sort((a, b) => Number(b.connected) - Number(a.connected) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.name.localeCompare(b.name))

export const btBatteryColor = (level: number) => (level < LOW_BATTERY ? '#F87171' : level < 30 ? '#FBBF24' : '#34D399')
