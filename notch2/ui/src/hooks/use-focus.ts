import { useEffect, useSyncExternalStore } from 'react'
import { onHostMessage } from '../lib/bridge'
import { nextFocusCheck, type FocusDone, type FocusState } from '../lib/focus-cycle'
import { advanceFocus, getFocus, subscribeFocus } from '../lib/focus-store'

/** Espera no máximo isto entre duas conferências: depois do sono do PC o setTimeout pode atrasar */
const LAP_MS = 60_000

/** O foco ou a pausa de agora, para quem desenha */
export function useFocusState(): FocusState | null {
  return useSyncExternalStore(subscribeFocus, getFocus)
}

/**
 * O relógio do ciclo: um timer até o fim da fase (no máximo 60 s por volta), com conferência no `wake` do host e quando a janela volta a ficar visível.
 * `onDone` recebe cada fase que acabou, uma vez (função estável). Só roda no Notch (um componente só, mesmo com "Os dois")
 */
export function useFocus(onDone: (done: FocusDone) => void): FocusState | null {
  const focus = useFocusState()

  useEffect(() => {
    let timer: number | undefined
    const schedule = () => {
      window.clearTimeout(timer)
      const now = getFocus()
      if (now) timer = window.setTimeout(check, nextFocusCheck(now, Date.now(), LAP_MS))
    }
    const check = () => {
      const done = advanceFocus()
      if (done) onDone(done)
      schedule()
    }
    check()
    const off = subscribeFocus(schedule)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    const offHost = onHostMessage((message) => {
      if (message.type === 'wake') check()
    })
    return () => {
      window.clearTimeout(timer)
      off()
      offHost()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [onDone])

  return focus
}
