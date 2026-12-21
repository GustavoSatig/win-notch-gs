import { useEffect, useMemo, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { launchWait, settleLaunch, startLaunch, type DockApp, type DockStatus, type DockWindowAction, type LaunchState } from '../lib/dock'
import { useDockBadges } from './use-dock-badges'

// Dock: apps fixados e abertos (agrupados por app), o app em foco e o status do sistema.
// O host só observa as janelas com o dock visível (watch = true)
export function useDock(watch: boolean) {
  const [apps, setApps] = useState<DockApp[]>([])
  const [foreground, setForeground] = useState<string | null>(null)
  const [status, setStatus] = useState<DockStatus | null>(null)
  const badges = useDockBadges() // notificações pendentes por app (chave do app → número)
  // Apps "abrindo": o clique num app sem janelas arma; a janela aparecer, o app sair da lista ou o prazo acabar desarma
  const [launching, setLaunching] = useState<LaunchState>({})
  const appsRef = useRef(apps)
  useEffect(() => {
    appsRef.current = apps
  }, [apps])

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'dock') {
          setApps(message.apps)
          setForeground(message.foreground)
          setLaunching((state) => settleLaunch(state, message.apps, Date.now())) // a janela apareceu (ou o app saiu da lista): deixa de abrir
        } else if (message.type === 'dockStatus') {
          setStatus({ net: message.net, volume: message.volume, muted: message.muted, battery: message.battery, charging: message.charging, kb: message.kb, vpn: message.vpn })
        }
      }),
    [],
  )

  // O prazo: sem janela até lá, o ponto apagado some
  useEffect(() => {
    const wait = launchWait(launching, Date.now())
    if (wait === null) return
    const timer = window.setTimeout(() => setLaunching((state) => settleLaunch(state, appsRef.current, Date.now())), wait + 20)
    return () => window.clearTimeout(timer)
  }, [launching])

  useEffect(() => {
    if (!watch) return
    send({ type: 'dockWatch', on: true })
    return () => send({ type: 'dockWatch', on: false })
  }, [watch])

  const actions = useMemo(
    () => ({
      click: (key: string) => {
        setLaunching((state) => startLaunch(state, appsRef.current.find((a) => a.key === key), Date.now()))
        send({ type: 'dockClick', key })
      },
      launch: (key: string) => {
        setLaunching((state) => startLaunch(state, appsRef.current.find((a) => a.key === key), Date.now()))
        send({ type: 'dockLaunch', key })
      },
      window: (id: string, action: DockWindowAction) => send({ type: 'dockWindow', id, action }),
      pin: (key: string, on: boolean) => send({ type: 'dockPin', key, on }),
      move: (key: string, before: string | null) => send({ type: 'dockPinMove', key, before }),
      /** abre o recente `id` (da última lista do app `key`) com o próprio app */
      jumpOpen: (key: string, id: string) => send({ type: 'dockJumpOpen', key, id }),
    }),
    [],
  )

  return { apps, foreground, status, badges, launching, actions }
}

export type DockApi = ReturnType<typeof useDock>
