import { useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { MicKeyReason, MicKeyState } from '../lib/mic'

// Mudo do microfone do sistema (mic.ps1): o último estado que o host mandou e o estado do atalho. Ficam guardados aqui (fora do React)
// para o chip, o launcher e os Ajustes mostrarem na hora, mesmo abertos depois da mensagem.
export interface MicInfo {
  /** true = mudo, false = ligado; null = ainda não lido, ou o Windows não tem microfone */
  muted: boolean | null
}
export interface MicKeyInfo {
  state: MicKeyState
  reason: MicKeyReason | null
}

let mic: MicInfo = { muted: null }
let key: MicKeyInfo = { state: 'off', reason: null }
const micListeners = new Set<() => void>()
const keyListeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type === 'micState') {
    mic = { muted: typeof message.muted === 'boolean' ? message.muted : null }
    micListeners.forEach((listener) => listener())
  } else if (message.type === 'micKey') {
    key = { state: message.state, reason: message.reason ?? null }
    keyListeners.forEach((listener) => listener())
  }
})

const subscribeMic = (listener: () => void) => {
  micListeners.add(listener)
  return () => micListeners.delete(listener)
}
const subscribeKey = (listener: () => void) => {
  keyListeners.add(listener)
  return () => keyListeners.delete(listener)
}

/** Mudo do microfone agora (a última leitura do host) */
export function useMic(): MicInfo {
  return useSyncExternalStore(subscribeMic, () => mic)
}

/** Estado do atalho do mudo (desligado, ativo, pausado com o motivo, ou combinação já usada por outro programa) */
export function useMicKey(): MicKeyInfo {
  return useSyncExternalStore(subscribeKey, () => key)
}

/** Inverte o mudo do microfone (o host lê, inverte, relê e conta o estado de verdade em micState) */
export const toggleMic = () => send({ type: 'micToggle' })
