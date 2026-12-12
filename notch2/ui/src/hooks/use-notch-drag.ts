import { useCallback, useEffect, useRef } from 'react'
import { onHostMessage, send } from '../lib/bridge'

const DRAG_THRESHOLD = 6 // px que o cursor anda com o botão apertado até virar arrasto (menos que isso é clique)

// Arrastar o notch: passou do limite com o botão apertado -> host segue o cursor até soltar.
// onStart roda quando vira arrasto (fecha o painel e cancela abertura e fechamento pendentes).
// begin = apertou o botão (x, y da tela); started = já virou arrasto. Depois de soltar, o clique que sobra é ignorado
export function useNotchDrag(onStart: () => void) {
  const drag = useRef<{ x: number; y: number; started: boolean } | null>(null)
  const swallowClick = useRef(false)
  const start = useRef(onStart)
  useEffect(() => {
    start.current = onStart
  })

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const d = drag.current
      if (!d || d.started || Math.hypot(event.screenX - d.x, event.screenY - d.y) < DRAG_THRESHOLD) return
      d.started = true
      start.current()
      send({ type: 'dragStart' })
    }
    const onUp = () => {
      if (drag.current?.started) {
        send({ type: 'dragEnd' })
        swallowClick.current = true
        window.setTimeout(() => (swallowClick.current = false), 0)
      }
      drag.current = null
    }
    const onClick = (event: MouseEvent) => {
      if (!swallowClick.current) return
      event.stopPropagation()
      event.preventDefault()
    }
    const stopHost = onHostMessage((message) => {
      // Host soltou (botão levantado fora da janela, onde o pointerup não chega)
      if (message.type === 'placement' && !message.dragging) drag.current = null
    })
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('click', onClick, true)
    return () => {
      stopHost()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('click', onClick, true)
    }
  }, [])

  const begin = useCallback((x: number, y: number) => {
    drag.current = { x, y, started: false }
  }, [])
  const started = useCallback(() => Boolean(drag.current?.started), [])
  return { begin, started }
}
