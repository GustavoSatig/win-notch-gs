import { useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { DockApp, DockStatus, DockWindowAction } from '../lib/dock'
import { useDockBadges } from './use-dock-badges'

// Dock: apps fixados e abertos (agrupados por app), o app em foco e o status do sistema.
// O host só observa as janelas com o dock visível (watch = true)
export function useDock(watch: boolean) {
  const [apps, setApps] = useState<DockApp[]>([])
  const [foreground, setForeground] = useState<string | null>(null)
  const [status, setStatus] = useState<DockStatus | null>(null)
  const badges = useDockBadges() // notificações pendentes por app (chave do app → número)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'dock') {
          setApps(message.apps)
          setForeground(message.foreground)
        } else if (message.type === 'dockStatus') {
          setStatus({ net: message.net, volume: message.volume, muted: message.muted, battery: message.battery, charging: message.charging, kb: message.kb })
        }
      }),
    [],
  )

  useEffect(() => {
    if (!watch) return
    send({ type: 'dockWatch', on: true })
    return () => send({ type: 'dockWatch', on: false })
  }, [watch])

  const actions = useMemo(
    () => ({
      click: (key: string) => send({ type: 'dockClick', key }),
      launch: (key: string) => send({ type: 'dockLaunch', key }),
      window: (id: string, action: DockWindowAction) => send({ type: 'dockWindow', id, action }),
      pin: (key: string, on: boolean) => send({ type: 'dockPin', key, on }),
      move: (key: string, before: string | null) => send({ type: 'dockPinMove', key, before }),
      /** abre o recente `id` (da última lista do app `key`) com o próprio app */
      jumpOpen: (key: string, id: string) => send({ type: 'dockJumpOpen', key, id }),
    }),
    [],
  )

  return { apps, foreground, status, badges, actions }
}

export type DockApi = ReturnType<typeof useDock>
