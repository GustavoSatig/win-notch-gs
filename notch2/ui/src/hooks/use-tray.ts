import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { TrayItem } from '../lib/tray'

// Bandeja do Windows: a lista de ícones com app rodando (Apps › Bandeja e menu do "^" do dock) e os promovidos à vista no dock.
// A lista fica num lugar só e o host só lê enquanto alguma tela a usa (contagem de quem está vendo):
// 'full' = a lista completa está à mostra (leitura de 3 s); 'promoted' = só o dock mostra os promovidos (leitura leve, de 5 s)
interface TrayState {
  /** a última lista completa; null até a primeira leitura completa */
  full: TrayItem[] | null
  /** os promovidos (de qualquer leitura); null até a primeira */
  promoted: TrayItem[] | null
}

let state: TrayState = { full: null, promoted: null }
const watchers = { full: 0, promoted: 0 }
let asked = { on: false, full: false }
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type === 'tray') {
    // sem "full" é a lista completa (host antigo); a leve só traz os promovidos
    const full = message.full !== false
    state = { full: full ? message.items : state.full, promoted: message.items.filter((item) => item.promoted) }
    listeners.forEach((l) => l())
  }
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Diz ao host o que ler: nada, só os promovidos (full = false) ou a lista completa; só manda quando muda.
// Roda depois do commit do React: trocar de 'promoted' para 'full' (desmonta e monta no mesmo instante) manda só o estado final
let syncQueued = false
function syncWatch() {
  if (syncQueued) return
  syncQueued = true
  queueMicrotask(() => {
    syncQueued = false
    const next = { on: watchers.full + watchers.promoted > 0, full: watchers.full > 0 }
    if (next.on === asked.on && (!next.on || next.full === asked.full)) return
    asked = next
    send(next.on ? { type: 'trayWatch', on: true, full: next.full } : { type: 'trayWatch', on: false })
  })
}

/** O que a tela usa: 'off' nada, 'promoted' só os ícones promovidos (dock), 'full' a lista completa (menu do "^", Apps › Bandeja) */
export type TrayUse = 'off' | 'promoted' | 'full'

/** items: a lista completa (null até a primeira leitura); promoted: os promovidos (null até a primeira leitura); use liga a leitura no host */
export function useTray(use: TrayUse) {
  const snapshot = useSyncExternalStore(subscribe, () => state)

  useEffect(() => {
    if (use === 'off') return
    watchers[use]++
    syncWatch()
    return () => {
      watchers[use]--
      syncWatch()
    }
  }, [use])

  const actions = useMemo(
    () => ({
      open: (id: string) => send({ type: 'trayOpen', id }),
      /** abre a bandeja do próprio Windows (Win+B), para o que o notch não abre */
      windows: () => send({ type: 'taskbarKey', key: 'tray' }),
    }),
    [],
  )

  return { items: snapshot.full, promoted: snapshot.promoted, actions }
}

export type TrayApi = ReturnType<typeof useTray>
