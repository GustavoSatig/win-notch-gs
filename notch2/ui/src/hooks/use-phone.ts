import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { EMPTY_PHONE, parsePhoneMessage, type PhoneInfo } from '../lib/phone'

// Estado da ponte do celular que o host mandou (no ready e a cada mudança). Fica no módulo: a página Celular mostra na hora, mesmo aberta depois da mensagem
let current: PhoneInfo = EMPTY_PHONE
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'phone') return
  current = parsePhoneMessage(message)
  listeners.forEach((listener) => listener())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Só o estado da ponte do celular (sem ligar o QR): quem só precisa saber se o celular está ligado, como a chave do Tailscale */
export function usePhoneInfo(): PhoneInfo {
  return useSyncExternalStore(subscribe, () => current)
}

/** Página Celular dos Ajustes: estado e ações. Com a página aberta o host liga o QR (phoneWatch); ao sair ele cancela o pareamento */
export function usePhone() {
  const info = usePhoneInfo()
  useEffect(() => {
    send({ type: 'phoneWatch', on: true })
    return () => send({ type: 'phoneWatch', on: false })
  }, [])
  const startPair = useCallback(() => send({ type: 'phonePair', action: 'start' }), [])
  const cancelPair = useCallback(() => send({ type: 'phonePair', action: 'cancel' }), [])
  const forget = useCallback((id: string) => send({ type: 'phoneForget', id }), [])
  return { info, startPair, cancelPair, forget }
}
