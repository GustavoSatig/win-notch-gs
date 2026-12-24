// Perfis › Trocar sozinho: o último profileAutoState do host e as ações da folha das condições
import { useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { NO_PROFILE_AUTO, normalizeProfileAuto } from '../lib/profile-auto'
import type { ProfileAutoState, ProfileWhenChoice } from '../lib/profile-set'

let state = NO_PROFILE_AUTO
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'profileAutoState') return
  state = normalizeProfileAuto(message)
  listeners.forEach((listener) => listener())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const getProfileAuto = (): ProfileAutoState => state

export const useProfileAuto = (): ProfileAutoState => useSyncExternalStore(subscribe, getProfileAuto)

/** Pede os monitores e as redes de agora, o motivo e o que segura a troca */
export const askProfileAuto = () => send({ type: 'profileAutoAsk' })

/** Grava as condições do perfil; fallback: passa a ser o usado quando nada casa (nunca tira) */
export const saveProfileAuto = (id: string, when: ProfileWhenChoice, fallback: boolean) => send({ type: 'profileAuto', id, when, fallback })
