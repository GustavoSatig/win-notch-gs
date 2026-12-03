import { useEffect, useMemo, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { OpenWindow, PinnedApp, StartApp } from '../lib/apps'

// Aba Apps: lista do Menu Iniciar, fixados, janelas abertas e os ícones (guardados aqui, fora do limite das capas de mídia)
export function useApps() {
  const [apps, setApps] = useState<StartApp[]>([])
  const [pinned, setPinned] = useState<PinnedApp[]>([])
  const [windows, setWindows] = useState<OpenWindow[]>([])
  const [icons, setIcons] = useState<ReadonlyMap<string, string>>(new Map())
  const requested = useRef(new Set<string>())

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'appList') {
          setApps(message.apps)
          setPinned(message.pinned)
        } else if (message.type === 'windows') setWindows(message.windows)
        else if (message.type === 'image' && message.key.startsWith('app:')) setIcons((prev) => new Map(prev).set(message.key, message.data))
        else if (message.type === 'hello') {
          // interface recarregada: o host esquece os ícones já mandados
          requested.current.clear()
          setIcons(new Map())
        }
      }),
    [],
  )

  const actions = useMemo(
    () => ({
      watch: (on: boolean) => send({ type: 'appsWatch', on }),
      // Pede só os ícones que ainda não pediu
      icons: (keys: (string | null)[]) => {
        const missing = keys.filter((k): k is string => Boolean(k) && !requested.current.has(k!))
        if (!missing.length) return
        for (const k of missing) requested.current.add(k)
        send({ type: 'appIcons', keys: missing })
      },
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
