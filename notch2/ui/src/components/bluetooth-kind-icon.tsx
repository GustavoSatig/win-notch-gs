import type { ReactNode } from 'react'
import { Bluetooth, Gamepad2, Headphones, Keyboard, Mouse, Smartphone } from 'lucide-react'
import type { BluetoothKind } from '../lib/bluetooth'

// Ícone de cada tipo de aparelho Bluetooth (lista de pareados e lista de "Parear novo")
export const KIND_ICON: Record<BluetoothKind, ReactNode> = {
  mouse: <Mouse size={15} />,
  keyboard: <Keyboard size={15} />,
  headset: <Headphones size={15} />,
  controller: <Gamepad2 size={15} />,
  phone: <Smartphone size={15} />,
  other: <Bluetooth size={15} />,
}
