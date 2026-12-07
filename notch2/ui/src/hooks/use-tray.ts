import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { TrayItem } from '../lib/tray'

// Bandeja do Windows: a lista de ícones com app rodando (Apps › Segundo plano e menu do "^" do dock).
// A lista fica num lugar só e o host só lê enquanto alguma tela a mostra (contagem de quem está vendo)
let items: TrayItem[] | null = null
let watchers = 0
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type === 'tray') {
    items = message.items
    listeners.forEach((l) => l())
  }
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** items: null até a primeira leitura. active: a tela está mostrando a lista (liga o trayWatch do host) */
export function useTray(active: boolean) {
  const list = useSyncExternalStore(subscribe, () => items)

  useEffect(() => {
    if (!active) return
    if (watchers++ === 0) send({ type: 'trayWatch', on: true })
    return () => {
      if (--watchers === 0) send({ type: 'trayWatch', on: false })
    }
  }, [active])

  const actions = useMemo(
    () => ({
      open: (id: string) => send({ type: 'trayOpen', id }),
      /** abre a bandeja do próprio Windows (Win+B), para o que o notch não abre */
      windows: () => send({ type: 'taskbarKey', key: 'tray' }),
    }),
    [],
  )

  return { items: list, actions }
}

export type TrayApi = ReturnType<typeof useTray>
