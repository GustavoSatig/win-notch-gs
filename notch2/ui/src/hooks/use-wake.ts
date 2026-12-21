import { useEffect } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { answerWake } from '../lib/wake'

/** Depois do sono do host (tela cheia, jogo) ele manda `wake`; a interface responde `awake` no próximo quadro (lib/wake.ts). Nada visual */
export function useWake() {
  useEffect(
    () =>
      onHostMessage((message) => {
        answerWake(message, send, (callback) => window.requestAnimationFrame(callback))
      }),
    [],
  )
}
