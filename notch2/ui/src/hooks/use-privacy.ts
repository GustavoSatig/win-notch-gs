import { useEffect, useSyncExternalStore } from 'react'
import { onHostMessage } from '../lib/bridge'
import { requestSystemIcons } from '../lib/system-icons-ask'
import type { PrivacyUse } from '../lib/system-icons'
import { callActive } from '../lib/in-call'
import { useCan } from './use-capabilities'

// Microfone e câmera em uso: quem está usando agora (o host lê do registro do Windows e manda só quando muda)
export interface PrivacyState {
  mic: PrivacyUse[]
  cam: PrivacyUse[]
}

const NONE: PrivacyState = { mic: [], cam: [] }
let state: PrivacyState = NONE
// O teste de microfone do próprio notch está aberto (o host abre o microfone, e ele aparece na lista de quem usa)
let ownMic = false
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'privacy') return
  state = { mic: Array.isArray(message.mic) ? message.mic : [], cam: Array.isArray(message.cam) ? message.cam : [] }
  listeners.forEach((l) => l())
})

onHostMessage((message) => {
  // ~12 mensagens por segundo durante o teste: só avisa quando liga ou desliga
  if (message.type !== 'micTest' || message.on === ownMic) return
  ownMic = message.on
  listeners.forEach((l) => l())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function useSnapshot(enabled: boolean): PrivacyState {
  const snapshot = useSyncExternalStore(subscribe, () => state)
  useEffect(() => {
    if (enabled) requestSystemIcons()
  }, [enabled])
  return enabled ? snapshot : NONE
}

/** Quem usa o microfone e a câmera agora; vazio sem a capacidade privacyUse */
export function usePrivacy(): PrivacyState {
  return useSnapshot(useCan('privacyUse'))
}

/**
 * Algum app usa o microfone agora (para o chip "Mudo"). O teste de microfone do próprio notch não conta: o host é quem abre o microfone nele.
 * enabled = o host tem a capacidade privacyUse
 */
export function useMicInUse(enabled: boolean): boolean {
  const privacy = useSnapshot(enabled)
  const own = useSyncExternalStore(subscribe, () => ownMic)
  return !own && privacy.mic.length > 0
}

/**
 * Em chamada: outro app usa o microfone ou a câmera agora (lib/in-call.ts).
 * enabled = o host tem a capacidade privacyUse. O próprio notch passa o valor, porque ele é quem cria o contexto das capacidades (useCan aí dentro leria o padrão)
 */
export function useInCall(enabled: boolean): boolean {
  const privacy = useSnapshot(enabled)
  const own = useSyncExternalStore(subscribe, () => ownMic)
  return callActive(privacy, own)
}
