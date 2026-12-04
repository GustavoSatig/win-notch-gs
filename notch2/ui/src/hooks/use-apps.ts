import { useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { requestAppIcons, useAppIcons } from '../lib/app-icons'
import type { OpenWindow, PinnedApp, StartApp } from '../lib/apps'

// Aba Apps: lista do Menu Iniciar, fixados, janelas abertas e os ícones (guardados em lib/app-icons, divididos com o dock)
export function useApps() {
  const [apps, setApps] = useState<StartApp[]>([])
  const [pinned, setPinned] = useState<PinnedApp[]>([])
  const [windows, setWindows] = useState<OpenWindow[]>([])
  const icons = useAppIcons()

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'appList') {
          setApps(message.apps)
          setPinned(message.pinned)
        } else if (message.type === 'windows') setWindows(message.windows)
      }),
    [],
  )

  const actions = useMemo(
    () => ({
      watch: (on: boolean) => send({ type: 'appsWatch', on }),
      // Pede só os ícones que ainda não pediu
      icons: requestAppIcons,
      launch: (id: string) => send({ type: 'appLaunch', id }),
      focus: (id: string) => send({ type: 'windowFocus', id }),
      pin: (id: string, on: boolean) => {
        // muda na hora; o host confirma com a lista nova
        setPinned((list) => (on ? list : list.filter((p) => p.id !== id)))
        send({ type: 'appPin', id, on })
      },
    }),
    [],
  )

  return { apps, pinned, windows, icons, actions }
}

export type AppsState = ReturnType<typeof useApps>
export type AppsActions = AppsState['actions']
