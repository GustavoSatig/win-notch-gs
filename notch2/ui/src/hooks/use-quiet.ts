import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { onHostMessage } from '../lib/bridge'
import { getNotices } from '../lib/notices'
import { heldLine, heldSinceList, nextCheckIn, type QuietState } from '../lib/quiet'
import { clearHeld, getHeldSince, getManual, getQuiet, refreshQuiet, setQuietInputs, subscribeQuiet } from '../lib/quiet-store'

/** O estado do silêncio para quem desenha (a mesma referência enquanto nada muda) */
export function useQuietState(): QuietState {
  return useSyncExternalStore(subscribeQuiet, getQuiet)
}

/** Um lap de espera no máximo: depois do sono do PC o setTimeout pode atrasar, então o prazo é conferido de novo a cada minuto */
const LAP_MS = 60_000
/** Depois que o último motivo sai, espera isto antes do cartão (o microfone pisca entre uma fala e outra) */
export const HELD_DELAY_MS = 3000
/** Quanto tempo o cartão "N avisos no silêncio" fica na tela */
export const HELD_PEEK_MS = 20_000

export interface HeldCard {
  line: string
  count: number
}

interface Inputs {
  game: boolean
  call: boolean
  /** foco rodando (a pausa não silencia) */
  focus: boolean
  /** ajuste "Seguir o Foco do Windows": sem ele a mensagem do host não conta */
  windowsFocus: boolean
}

/**
 * Liga o silêncio ao notch: passa o que o notch sabe (jogo, chamada, foco, Foco do Windows) ao store, confere o prazo do silêncio manual e,
 * quando o último motivo sai, mostra por 20 s o cartão com o que ficou retido no sino. Só roda no Notch (um componente só).
 */
export function useQuiet({ game, call, focus, windowsFocus }: Inputs): { quiet: QuietState; held: HeldCard | null; dismissHeld: () => void } {
  const quiet = useQuietState()

  // Foco do Windows: o host só lê e avisa quando muda (no Linux nunca chega)
  const [windowsOn, setWindowsOn] = useState(false)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'windowsFocus') setWindowsOn(message.on === true)
      }),
    [],
  )
  const windows = windowsOn && windowsFocus

  useEffect(() => {
    setQuietInputs({ game, call, focus, windows })
  }, [game, call, focus, windows])

  // Prazo do silêncio manual: um timer até o fim (no máximo 60 s por volta) e conferência no `wake` do host e quando a janela volta a ficar visível
  useEffect(() => {
    let timer: number | undefined
    const schedule = () => {
      window.clearTimeout(timer)
      const wait = nextCheckIn(getManual(), Date.now(), LAP_MS)
      if (wait === null) return
      timer = window.setTimeout(() => {
        refreshQuiet()
        schedule()
      }, wait)
    }
    const check = () => {
      refreshQuiet()
      schedule()
    }
    schedule()
    const off = subscribeQuiet(schedule)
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
  }, [])

  // Cartão ao sair
  const [held, setHeld] = useState<HeldCard | null>(null)
  const peekTimer = useRef<number | undefined>(undefined)
  const idle = quiet.reasons.length === 0
  // Voltou um motivo: o cartão que estava na tela sai e o silêncio continua contando do mesmo começo (ajuste durante a renderização)
  if (!idle && held) setHeld(null)
  useEffect(() => {
    if (!idle) {
      window.clearTimeout(peekTimer.current)
      return
    }
    if (getHeldSince() === null) return
    const wait = window.setTimeout(() => {
      const { notices, seenAt } = getNotices()
      const list = heldSinceList(notices, getHeldSince(), seenAt)
      const line = heldLine(list)
      clearHeld() // o próximo silêncio conta do zero, com cartão ou sem
      if (!line) return
      setHeld({ line, count: list.length })
      window.clearTimeout(peekTimer.current)
      peekTimer.current = window.setTimeout(() => setHeld(null), HELD_PEEK_MS)
    }, HELD_DELAY_MS)
    return () => window.clearTimeout(wait)
  }, [idle])
  useEffect(() => () => window.clearTimeout(peekTimer.current), [])

  const dismissHeld = useCallback(() => {
    window.clearTimeout(peekTimer.current)
    setHeld(null)
  }, [])

  return { quiet, held, dismissHeld }
}
