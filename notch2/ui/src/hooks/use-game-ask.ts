import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { GAME_ASK_MS, parseGameAsk, type GameAsk } from '../lib/game-ask'
import { createShotCountdown, type ShotCountdown } from '../lib/screenshot'

export interface GameAskCardState {
  ask: GameAsk | null
  /** conta cada vez que o cartão aparece (a chave que rearma os botões do cartão que aparece sozinho) */
  seq: number
  /** [Ligar Modo Jogo]: manda o mesmo `gameMode { on: true }` do botão da aba Controle e fecha o cartão */
  start: () => void
  /** o mouse entrou (true) ou saiu do cartão */
  hover: (inside: boolean) => void
  dismiss: () => void
}

/**
 * Cartão "Vai jogar?": o host manda `gameAsk { show: true }` quando a janela da FACEIT vem para a frente (uma vez por abertura dela) e o cartão fica
 * GAME_ASK_MS, parado com o mouse em cima. `show: false` (começou uma pausa) ou o Modo Jogo ligar tiram na hora. `on` = capacidade gameMode e Modo Jogo desligado:
 * sem ela, nenhuma mensagem vale. Nunca liga sozinho: só o botão manda o pedido.
 */
export function useGameAsk(on: boolean): GameAskCardState {
  const [shown, setShown] = useState<{ ask: GameAsk; seq: number } | null>(null)
  const count = useRef(0)
  const enabled = useRef(on)
  const clock = useRef<ShotCountdown | null>(null)
  useEffect(() => {
    enabled.current = on
  })
  const dismiss = useCallback(() => {
    clock.current?.stop()
    setShown(null)
  }, [])
  const hover = useCallback((inside: boolean) => clock.current?.hover(inside), [])
  const start = useCallback(() => {
    send({ type: 'gameMode', on: true })
    dismiss()
  }, [dismiss])

  useEffect(() => {
    const countdown = createShotCountdown(() => setShown(null), GAME_ASK_MS)
    clock.current = countdown
    const off = onHostMessage((message) => {
      if (message.type === 'gameAsk') {
        const next = parseGameAsk(message)
        if (next === undefined) return
        if (next === null || !enabled.current) return dismiss()
        count.current += 1
        setShown({ ask: next, seq: count.current })
        countdown.restart()
      } else if (message.type === 'game' && message.on) dismiss() // o Modo Jogo ligou (pelo botão do cartão ou por outro lado): o cartão sai na hora
      else if (message.type === 'pointer' && !message.inside && message.surface !== 'dock') countdown.hover(false) // o WebView2 às vezes perde o pointerleave
    })
    return () => {
      off()
      countdown.stop()
    }
  }, [dismiss])

  return { ask: on ? (shown?.ask ?? null) : null, seq: shown?.seq ?? 0, start, hover, dismiss }
}
