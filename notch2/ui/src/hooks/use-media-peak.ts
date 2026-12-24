import { useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { useSurfaceId } from './use-surface-window'

// Nível geral do som (0 a 100) para as barras que respondem à música. Só liga com `active` (painel aberto, Agora ou Música à vista,
// tocando e nível fluido): sem isso nada é pedido ao host. Cada janela pede a sua (em "Os dois" a do dock manda `surface: 'dock'`),
// então desligar uma não desliga a outra. Ao desmontar desliga; depois do sono (`wake`) pede de novo, porque o host não religa sozinho
export function useMediaPeak(active: boolean): number | null {
  const surface = useSurfaceId()
  const [level, setLevel] = useState<number | null>(null)
  useEffect(() => {
    if (!active) return
    const where = surface === 'dock' ? ({ surface: 'dock' } as const) : null
    const ask = (on: boolean) => send({ type: 'peakWatch', on, ...where })
    const off = onHostMessage((message) => {
      if (message.type === 'mediaPeak') setLevel(message.level)
      else if (message.type === 'wake') ask(true)
    })
    ask(true)
    return () => {
      off()
      ask(false)
      setLevel(null)
    }
  }, [active, surface])
  return active ? level : null
}
