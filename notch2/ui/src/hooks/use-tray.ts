import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { TrayCloseState, TrayItem } from '../lib/tray'

// Bandeja do Windows: a lista de ícones com app rodando (Apps › Bandeja e menu do "^" do dock) e os promovidos à vista no dock.
// A lista fica num lugar só e o host só lê enquanto alguma tela a usa (contagem de quem está vendo):
// 'full' = a lista completa está à mostra (leitura de 3 s); 'promoted' = só o dock mostra os promovidos (leitura leve, de 5 s)
interface TrayState {
  /** a última lista completa; null até a primeira leitura completa */
  full: TrayItem[] | null
  /** os promovidos (de qualquer leitura); null até a primeira */
  promoted: TrayItem[] | null
  /** como anda o "Fechar" de cada item (id → estado); some quando o item sai da lista ou o usuário desiste */
  closing: Readonly<Record<string, TrayCloseState>>
}

const NO_CLOSING: Readonly<Record<string, TrayCloseState>> = {}
let state: TrayState = { full: null, promoted: null, closing: NO_CLOSING }
const watchers = { full: 0, promoted: 0 }
let asked = { on: false, full: false }
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type === 'tray') {
    // sem "full" é a lista completa (host antigo); a leve só traz os promovidos
    const full = message.full !== false
    // só a lista completa sabe quem saiu: o estado do "Fechar" de quem não está mais nela se apaga
    const closing = full ? keepClosing(state.closing, message.items) : state.closing
    state = { full: full ? message.items : state.full, promoted: message.items.filter((item) => item.promoted), closing }
    listeners.forEach((l) => l())
  } else if (message.type === 'trayCloseState') {
    state = { ...state, closing: { ...state.closing, [message.id]: message.state } }
    listeners.forEach((l) => l())
  }
})

function keepClosing(closing: TrayState['closing'], items: readonly TrayItem[]): TrayState['closing'] {
  const ids = Object.keys(closing)
  if (ids.length === 0) return closing
  const next: Record<string, TrayCloseState> = {}
  for (const id of ids) if (items.some((item) => item.id === id)) next[id] = closing[id]
  return Object.keys(next).length === ids.length ? closing : next
}

/** O usuário desistiu (Cancelar/Voltar) ou o item terminou de fechar: esquece o estado desse item */
function forgetClosing(id: string) {
  if (!(id in state.closing)) return
  const rest = { ...state.closing }
  delete rest[id]
  state = { ...state, closing: rest }
  listeners.forEach((l) => l())
}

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
      /** clique no item (sem `mode`: o que o host decidiu para ele, inclusive o clique no ícone do app); `mode: 'app'` traz o app mesmo que ele tenha menu ao vivo */
      open: (id: string, mode?: 'app') => send(mode ? { type: 'trayOpen', id, mode } : { type: 'trayOpen', id }),
      /** abre o menu nativo do app, junto do mouse (só itens com `menu`) */
      menu: (id: string) => send({ type: 'trayMenu', id }),
      /** pede ao app que feche; a resposta chega em `closing[id]` */
      close: (id: string) => send({ type: 'trayClose', id }),
      /** força o fim do app que não fechou (só logo depois de `closing[id] === 'stuck'`) */
      kill: (id: string) => send({ type: 'trayKill', id }),
      /** esquece o estado do "Fechar" do item (Cancelar, Voltar) */
      dismissClose: forgetClosing,
      /** abre a bandeja do próprio Windows (Win+B), para o que o notch não abre */
      windows: () => send({ type: 'taskbarKey', key: 'tray' }),
    }),
    [],
  )

  return { items: snapshot.full, promoted: snapshot.promoted, closing: snapshot.closing, actions }
}

export type TrayApi = ReturnType<typeof useTray>
