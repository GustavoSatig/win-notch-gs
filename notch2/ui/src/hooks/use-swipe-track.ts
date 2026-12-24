import { useState, type WheelEvent } from 'react'
import { createSwipe, wheelPixels } from '../lib/swipe'
import { useRemote } from './use-remote'
import type { MediaAction, MediaSession } from '../lib/media'

/** Dois dedos para o lado trocam a faixa (cartão da Agora e tela Música). Devolve o onWheel da <section>, ou undefined no celular */
export function useSwipeTrack(media: MediaSession | undefined, onAction: (id: string, action: MediaAction) => void): ((event: WheelEvent) => void) | undefined {
  const remote = useRemote()
  // o estado do gesto mora no objeto e só é lido dentro do evento
  const [swipe] = useState(() => createSwipe(Date.now))
  if (remote) return undefined
  return (event) => {
    const action = swipe.push({
      dx: wheelPixels(event.deltaX, event.deltaMode),
      dy: wheelPixels(event.deltaY, event.deltaMode),
      buttons: event.buttons,
      shift: event.shiftKey,
    })
    if (!action || !media) return
    if (action === 'next' ? media.canNext : media.canPrev) onAction(media.id, action)
  }
}
