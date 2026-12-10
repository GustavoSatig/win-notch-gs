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

  /** Caixas das miniaturas (px de CSS); [] tira todas. Repetir [] não manda nada */
  const report = useCallback((items: DockThumbSlot[]) => {
    if (!items.length && !active.current) return
    active.current = items.length > 0
    send({ type: 'dockThumbs', items })
    if (!items.length) setShown(NONE) // o ícone volta já, sem esperar a resposta do host
  }, [])

  // Interface saindo: nenhuma miniatura fica solta na tela
  useEffect(
    () => () => {
      if (active.current) send({ type: 'dockThumbs', items: [] })
    },
    [],
  )

  return { shown, report }
}
