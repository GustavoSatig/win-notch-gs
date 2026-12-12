import { useEffect, useState } from 'react'
import { onHostMessage } from '../lib/bridge'

// App pedindo atenção (só no Modo Dock com a barra escondida: o host apaga o piscar para a barra do Windows não subir).
// Devolve as janelas piscando agora; o dock aparece enquanto houver alguma
export function useDockAttention(): ReadonlySet<string> {
  const [attention, setAttention] = useState<ReadonlySet<string>>(new Set())
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'dockAttention') return
        setAttention((prev) => {
          if (prev.has(message.window) === message.on) return prev
          const next = new Set(prev)
          if (message.on) next.add(message.window)
          else next.delete(message.window)
          return next
        })
      }),
    [],
  )
  return attention
}
