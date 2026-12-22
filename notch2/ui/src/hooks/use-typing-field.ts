import { useEffect, useRef } from 'react'
import { send } from '../lib/bridge'
import { activeElementAny, isElement } from '../lib/surface-docs'

// Campo de texto no notch (que nunca pega foco sozinho): liga o teclado do host ao focar e desliga só se o foco
// não voltar logo (ativar a janela faz o campo perder e ganhar o foco); onTyping segura o painel aberto
export function useTypingField(onTyping: (typing: boolean) => void) {
  const on = useRef(false)
  const offTimer = useRef<number | undefined>(undefined)
  const inputs = useRef(new Set<HTMLElement>())

  useEffect(
    () => () => {
      window.clearTimeout(offTimer.current)
      if (on.current) {
        onTyping(false)
        send({ type: 'keyboard', on: false })
      }
    },
    [onTyping],
  )

  return {
    onFocus: (event: { currentTarget: HTMLElement }) => {
      inputs.current.add(event.currentTarget)
      window.clearTimeout(offTimer.current)
      if (on.current) return
      on.current = true
      onTyping(true)
      send({ type: 'keyboard', on: true })
    },
    onBlur: () => {
      window.clearTimeout(offTimer.current)
      offTimer.current = window.setTimeout(() => {
        const active = activeElementAny()
        if (isElement(active) && inputs.current.has(active)) return
        on.current = false
        onTyping(false)
        send({ type: 'keyboard', on: false })
      }, 200)
    },
  }
}
