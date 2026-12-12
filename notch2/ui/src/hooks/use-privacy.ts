import { useEffect, useSyncExternalStore } from 'react'
import { onHostMessage } from '../lib/bridge'
import { requestSystemIcons } from '../lib/system-icons-ask'
import type { PrivacyUse } from '../lib/system-icons'
import { useCan } from './use-capabilities'

// Microfone e câmera em uso: quem está usando agora (o host lê do registro do Windows e manda só quando muda)
export interface PrivacyState {
  mic: PrivacyUse[]
  cam: PrivacyUse[]
}

const NONE: PrivacyState = { mic: [], cam: [] }
let state: PrivacyState = NONE
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'privacy') return
  state = { mic: Array.isArray(message.mic) ? message.mic : [], cam: Array.isArray(message.cam) ? message.cam : [] }
  listeners.forEach((l) => l())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Quem usa o microfone e a câmera agora; vazio sem a capacidade privacyUse */
export function usePrivacy(): PrivacyState {
  const enabled = useCan('privacyUse')
  const snapshot = useSyncExternalStore(subscribe, () => state)
  useEffect(() => {
    if (enabled) requestSystemIcons()
  }, [enabled])
  return enabled ? snapshot : NONE
}
