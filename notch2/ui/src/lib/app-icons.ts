import { useSyncExternalStore } from 'react'
import { onHostMessage, send } from './bridge'

// Ícones dos apps ('app:*'): um lugar só para a aba Apps e o dock.
// O host manda cada ícone uma vez (imageCache); se cada tela guardasse os seus, a outra nunca receberia o ícone.
let icons: ReadonlyMap<string, string> = new Map()
const requested = new Set<string>()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

onHostMessage((message) => {
  if (message.type === 'image' && message.key.startsWith('app:')) {
    icons = new Map(icons).set(message.key, message.data)
    emit()
  } else if (message.type === 'hello') {
    // interface recarregada: o host esquece os ícones já mandados
    requested.clear()
    icons = new Map()
    emit()
  }
})

/** Pede só os ícones que ainda não pediu */
export function requestAppIcons(keys: (string | null)[]) {
  const missing = keys.filter((k): k is string => Boolean(k) && !requested.has(k!))
  if (!missing.length) return
  for (const k of missing) requested.add(k)
  send({ type: 'appIcons', keys: missing })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Ícones recebidos até agora (chave 'app:...' -> data URL) */
export function useAppIcons(): ReadonlyMap<string, string> {
  return useSyncExternalStore(subscribe, () => icons)
}
