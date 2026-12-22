import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'
import { resolveMotion, type MotionChoice, type MotionLevel } from '../lib/motion'

// Nível de movimento em vigor: o Notch calcula (useResolvedMotion) e entrega por contexto; o CSS lê `data-motion` no elemento raiz.
// Sem provedor (celular, testes) vale o equilibrado: a mola de sempre
export const MotionContext = createContext<MotionLevel>('balanced')

const REDUCED = '(prefers-reduced-motion: reduce)'

function subscribe(listener: () => void) {
  const media = typeof window.matchMedia === 'function' ? window.matchMedia(REDUCED) : null
  media?.addEventListener('change', listener)
  return () => media?.removeEventListener('change', listener)
}
const systemReduced = () => typeof window.matchMedia === 'function' && window.matchMedia(REDUCED).matches

/** O Windows pede menos movimento? (acompanha a mudança com o notch aberto) */
export function useSystemReduced(): boolean {
  return useSyncExternalStore(subscribe, systemReduced, () => false)
}

/** Calcula o nível (usar uma vez, no topo do notch) e o grava em `document.documentElement.dataset.motion` */
export function useResolvedMotion(game: boolean, choice: MotionChoice = 'auto'): MotionLevel {
  const reduced = useSystemReduced()
  const level = resolveMotion({ choice, systemReduced: reduced, game })
  useEffect(() => {
    document.documentElement.dataset.motion = level
  }, [level])
  return level
}

export function useMotionLevel(): MotionLevel {
  return useContext(MotionContext)
}
