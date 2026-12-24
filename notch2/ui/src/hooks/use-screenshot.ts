import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { createShotCountdown, parseScreenshot, shotHasButtons, shotOutcome, type Screenshot, type ShotCountdown, type ShotStep } from '../lib/screenshot'
import type { ScreenshotAction } from '../contracts/messages'

interface Shown {
  shot: Screenshot
  step: ShotStep
  /** ação pedida, esperando a resposta do host */
  pending: ScreenshotAction | null
}

export interface ScreenshotCardState {
  shot: Screenshot | null
  step: ShotStep
  pending: ScreenshotAction | null
  act: (action: ScreenshotAction) => void
  /** o mouse entrou (true) ou saiu do cartão */
  hover: (inside: boolean) => void
  dismiss: () => void
}

/**
 * Print vira cartão: o host manda `screenshot` a cada print novo e o cartão fica SHOT_CARD_MS, parado com o mouse em cima. O mais novo troca o anterior;
 * `shot: null` (apagado, Modo Jogo, tela cheia) some na hora. `on` = capacidade do host e ajuste ligado
 */
export function useScreenshot(on: boolean): ScreenshotCardState {
  const [shown, setShown] = useState<Shown | null>(null)
  const enabled = useRef(on)
  const current = useRef<Shown | null>(null) // o mesmo que `shown`, para as mensagens e os cliques lerem o de agora
  const clock = useRef<ShotCountdown | null>(null)
  useEffect(() => {
    enabled.current = on
  })
  const show = useCallback((next: Shown | null) => {
    current.current = next
    setShown(next)
  }, [])
  const dismiss = useCallback(() => {
    clock.current?.stop()
    show(null)
  }, [show])
  const hover = useCallback((inside: boolean) => clock.current?.hover(inside), [])
  const act = useCallback(
    (action: ScreenshotAction) => {
      const now = current.current
      if (!now || now.pending || !shotHasButtons(now.step)) return
      show({ ...now, pending: action })
      send({ type: 'screenshotAct', id: now.shot.id, action })
    },
    [show],
  )

  useEffect(() => {
    const countdown = createShotCountdown(() => show(null))
    clock.current = countdown
    const off = onHostMessage((message) => {
      if (message.type === 'screenshot') {
        const next = parseScreenshot(message.shot)
        if (next === undefined) return
        if (next === null || !enabled.current) return dismiss()
        show({ shot: next, step: 'idle', pending: null })
        countdown.restart()
      } else if (message.type === 'screenshotResult') {
        const now = current.current
        if (!now || message.id !== now.shot.id || message.action !== now.pending) return // resposta de um print que já saiu do cartão
        const { step, closeMs } = shotOutcome(message.action, message.ok === true)
        if (closeMs === 0) return dismiss()
        show({ ...now, step, pending: null })
        if (closeMs === null) countdown.restart()
        else countdown.finish(closeMs)
      } else if (message.type === 'pointer' && !message.inside && message.surface !== 'dock') countdown.hover(false) // o WebView2 às vezes perde o pointerleave
    })
    return () => {
      off()
      countdown.stop()
    }
  }, [show, dismiss])

  const visible = on ? shown : null
  return { shot: visible?.shot ?? null, step: visible?.step ?? 'idle', pending: visible?.pending ?? null, act, hover, dismiss }
}
