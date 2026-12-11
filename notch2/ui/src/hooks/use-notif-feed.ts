import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { createNotifWatch } from '../lib/dock-notif-map'
import { hideIds, parseNotifFeed, type NotifFeed } from '../lib/notif-feed'

// Notificações do Windows nos Avisos (host: notification-feed.ps1). O estado fica SÓ na memória, num módulo (a lista e o rótulo da aba usam a
// mesma): nada de localStorage, sessionStorage ou disco. Quando o último assinante sai, a lista é esquecida (o host também apaga o que tem).
// O host só lê o texto enquanto alguém assina (notifFeedWatch) e zera no ready; a interface zera no hello.
let current: NotifFeed | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

onHostMessage((message) => {
  if (message.type === 'notifFeed') {
    const next = parseNotifFeed(message)
    if (next) {
      current = next
      emit()
    }
  } else if (message.type === 'hello') {
    current = null
    emit()
  }
})

const watch = createNotifWatch((on) => {
  send({ type: 'notifFeedWatch', on })
  if (!on) {
    current = null
    emit()
  }
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** A lista do host (null até a primeira resposta) e as ações: ocultar por ids ou por app, mostrar as ocultas e abrir o app.
 *  active = a seção está na tela (só então o host lê o texto das notificações) */
export function useNotifFeed(active: boolean) {
  const feed = useSyncExternalStore(subscribe, () => current)
  useEffect(() => {
    if (!active) return
    return watch()
  }, [active])
  const hide = useCallback((ids: readonly string[]) => {
    const clean = hideIds(ids)
    if (clean) send({ type: 'notifHide', action: 'hide', ids: clean })
  }, [])
  const hideApp = useCallback((app: string) => send({ type: 'notifHide', action: 'hide', app }), [])
  const restore = useCallback(() => send({ type: 'notifHide', action: 'restore' }), [])
  const open = useCallback((app: string) => send({ type: 'notifOpen', app }), [])
  return { feed, hide, hideApp, restore, open }
}
