import { useEffect, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { ASK_KEYS_SETTLE_MS } from '../lib/ask-keys'

/**
 * O cartão está parado na tela há ASK_KEYS_SETTLE_MS? `watching` diz o que está na tela (o id do pedido; na pergunta, o id e o passo); vazio = nada.
 * Recomeça ao trocar de pedido ou de passo, ao ser coberto (Alt+Tab, volume, outro aviso) e ao voltar do sono
 */
export function useCardSettled(watching: string): boolean {
  const [epoch, setEpoch] = useState(0)
  const [settledKey, setSettledKey] = useState('')
  if (!watching && settledKey) setSettledKey('') // ajuste durante a renderização: coberto = recomeça
  useEffect(() => {
    if (!watching) return
    const key = `${watching}|${epoch}`
    const timer = window.setTimeout(() => setSettledKey(key), ASK_KEYS_SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [watching, epoch])
  useEffect(() => {
    const rearm = () => setEpoch((value) => value + 1)
    const visible = () => {
      if (document.visibilityState === 'visible') rearm()
    }
    document.addEventListener('visibilitychange', visible)
    const off = onHostMessage((message) => {
      if (message.type === 'wake') rearm() // o host acordou a interface do sono (tela cheia, jogo)
    })
    return () => {
      document.removeEventListener('visibilitychange', visible)
      off()
    }
  }, [])
  return Boolean(watching) && settledKey === `${watching}|${epoch}`
}
