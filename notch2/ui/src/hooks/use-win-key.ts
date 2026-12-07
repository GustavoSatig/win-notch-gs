import { useSyncExternalStore } from 'react'
import { onHostMessage } from '../lib/bridge'
import type { WinKeyReason, WinKeyState } from '../lib/winkey'

export interface WinKeyInfo {
  state: WinKeyState
  reason: WinKeyReason | null
}

// Estado da tecla Win que o host mandou (ele só manda quando muda e ao abrir a interface): fica guardado aqui para a página
// Teclado dos Ajustes mostrar na hora, mesmo aberta depois da mensagem
let current: WinKeyInfo = { state: 'off', reason: null }
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'winKeyState') return
  current = { state: message.state, reason: message.reason ?? null }
  listeners.forEach((listener) => listener())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Estado atual da tecla Win (desligada, capturando, pausada com o motivo, ou sem resposta da interface) */
export function useWinKey(): WinKeyInfo {
  return useSyncExternalStore(subscribe, () => current)
}
