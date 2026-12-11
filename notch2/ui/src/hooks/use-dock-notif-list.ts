import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { createNotifWatch, parseNotifList, type NotifList } from '../lib/dock-notif-map'

// Lista "Notificações por app" do host. O estado fica no módulo (o chip da linha e a folha usam a mesma lista) e zera no hello.
// O host só manda enquanto alguém assina (dockNotifWatch): nada trafega com os Ajustes fechados
let current: NotifList | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

onHostMessage((message) => {
  if (message.type === 'dockNotifList') {
    const next = parseNotifList(message)
    if (next) {
      current = next
      emit()
    }
  } else if (message.type === 'hello') {
    current = null
    emit()
  }
})

const watch = createNotifWatch((on) => send({ type: 'dockNotifWatch', on }))

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** A lista do host (null até a primeira resposta) e os ajustes do mapa: associar a um app do dock, esquecer, desfazer e fixar no dock */
export function useDockNotifList() {
  const list = useSyncExternalStore(subscribe, () => current)
  useEffect(() => watch(), [])
  const map = useCallback((id: string, key: string) => send({ type: 'dockNotifMap', action: 'map', id, key }), [])
  const forget = useCallback((id: string) => send({ type: 'dockNotifMap', action: 'forget', id }), [])
  const reset = useCallback((id: string) => send({ type: 'dockNotifMap', action: 'reset', id }), [])
  const pin = useCallback((id: string) => send({ type: 'dockNotifMap', action: 'pin', id }), [])
  return { list, map, forget, reset, pin }
}
