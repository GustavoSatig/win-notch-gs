import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { DockThumbSlot } from '../lib/dock'

const NONE: ReadonlySet<string> = new Set<string>()

// Miniaturas ao vivo das janelas na prévia do dock: o DWM desenha por cima do WebView2 e não recorta pela área clicável,
// então a interface só manda as caixas com o cartão parado e manda [] antes de qualquer mudança (troca de app, de número de
// janelas, fechar o cartão). `shown` = janelas com miniatura desenhada agora: o ícone do bloco some só nessas.
export function useDockThumbs() {
  const [shown, setShown] = useState<ReadonlySet<string>>(NONE)
  const active = useRef(false) // a última mensagem mandada tinha caixas (host com miniatura na tela)
  const boxSurface = useRef<'dock' | undefined>(undefined) // janela em que as caixas estão (a do dock, em "Os dois")

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'dockThumbsShown') setShown(message.ids.length ? new Set(message.ids) : NONE)
        else if (message.type === 'hello') {
          active.current = false // o host limpou as miniaturas ao reiniciar a interface
          setShown(NONE)
        }
      }),
    [],
  )

  /** Caixas das miniaturas (px de CSS); [] tira todas. Repetir [] não manda nada. surface = a janela do dock de "Os dois" (o DWM desenha nela) */
  const report = useCallback((items: DockThumbSlot[], surface?: 'dock') => {
    if (!items.length && !active.current) return
    if (items.length && active.current && boxSurface.current !== surface) send({ type: 'dockThumbs', items: [], ...(boxSurface.current ? { surface: boxSurface.current } : null) })
    if (items.length) boxSurface.current = surface
    active.current = items.length > 0
    send({ type: 'dockThumbs', items, ...(boxSurface.current ? { surface: boxSurface.current } : null) })
    if (!items.length) setShown(NONE) // o ícone volta já, sem esperar a resposta do host
  }, [])

  // Interface saindo: nenhuma miniatura fica solta na tela
  useEffect(
    () => () => {
      if (active.current) send({ type: 'dockThumbs', items: [], ...(boxSurface.current ? { surface: boxSurface.current } : null) })
    },
    [],
  )

  return { shown, report }
}
