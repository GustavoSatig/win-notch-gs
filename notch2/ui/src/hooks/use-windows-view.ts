import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { DockThumbSlot } from '../lib/dock'
import type { WindowAction, WindowItem, WindowsViewReason } from '../lib/windows-view'

export interface WindowsViewState {
  items: WindowItem[]
  /** false = o host não abre a visão agora (reason diz por quê) */
  available: boolean
  reason?: WindowsViewReason
  /** já chegou a primeira lista desta abertura */
  loaded: boolean
}

const EMPTY: WindowsViewState = { items: [], available: true, loaded: false }
const NONE: ReadonlySet<string> = new Set<string>()

// Visão de tarefas do notch: o host só observa as janelas enquanto ela está aberta (active) e manda a lista a cada mudança
export function useWindowsView(active: boolean) {
  const [state, setState] = useState<WindowsViewState>(EMPTY)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'windowsView') setState({ items: message.items, available: message.available, reason: message.reason, loaded: true })
      }),
    [],
  )

  useEffect(() => {
    if (!active) return
    send({ type: 'windowsWatch', on: true })
    return () => {
      send({ type: 'windowsWatch', on: false })
      setState(EMPTY)
    }
  }, [active])

  const actions = useMemo(
    () => ({
      act: (id: string, action: WindowAction) => send({ type: 'windowAction', id, action }),
    }),
    [],
  )
  return { state, actions }
}

// Miniaturas ao vivo da visão: o DWM desenha por cima do WebView2 e não recorta pela área clicável, então só vão as caixas com a grade parada
// e [] antes de qualquer mudança (outra página, outra busca, fechar). `shown` = janelas com miniatura desenhada agora
export function useWindowThumbs() {
  const [shown, setShown] = useState<ReadonlySet<string>>(NONE)
  const activeBoxes = useRef(false)
  const boxSurface = useRef<'dock' | undefined>(undefined) // janela em que as caixas estão (a do dock, em "Os dois")

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'windowThumbsShown') setShown(message.ids.length ? new Set(message.ids) : NONE)
        else if (message.type === 'hello') {
          activeBoxes.current = false
          setShown(NONE)
        }
      }),
    [],
  )

  /** Caixas das miniaturas (px de CSS); [] tira todas. Repetir [] não manda nada. surface = a janela do dock de "Os dois" (o DWM desenha nela) */
  const report = useCallback((items: DockThumbSlot[], surface?: 'dock') => {
    if (!items.length && !activeBoxes.current) return
    // mudou de janela com miniaturas na tela: as da outra saem primeiro
    if (items.length && activeBoxes.current && boxSurface.current !== surface) send({ type: 'windowThumbs', items: [], ...(boxSurface.current ? { surface: boxSurface.current } : null) })
    if (items.length) boxSurface.current = surface
    activeBoxes.current = items.length > 0
    send({ type: 'windowThumbs', items, ...(boxSurface.current ? { surface: boxSurface.current } : null) })
    if (!items.length) setShown(NONE) // o ícone volta já, sem esperar a resposta do host
  }, [])

  useEffect(
    () => () => {
      if (activeBoxes.current) send({ type: 'windowThumbs', items: [], ...(boxSurface.current ? { surface: boxSurface.current } : null) })
    },
    [],
  )
  return { shown, report }
}
