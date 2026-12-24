import { useCallback, useEffect, useState } from 'react'
import { autoHideStep } from '../lib/dock-autohide'

export interface DockAutoHide {
  /** o recurso vale agora (a faixa da borda fica montada) */
  on: boolean
  /** o dock está escondido (só a faixa da borda recebe o mouse) */
  hidden: boolean
  /** o mouse está na janela do dock (também alimenta a área a mais dos ícones que crescem) */
  pointerIn: boolean
  /** o DockStack avisa quando o mouse entra ou sai da janela do dock */
  pointer: (inside: boolean) => void
}

/**
 * Esconder sozinho: o relógio da máquina de estados (lib/dock-autohide.ts). Sai de repouso só quando o mouse, o cartão ou
 * o recurso mudam: nenhum temporizador em loop (a tela é de 240 Hz). Desligado (`enabled` falso), o dock fica sempre à mostra
 */
export function useDockAutoHide({ enabled, held }: { enabled: boolean; held: boolean }): DockAutoHide {
  const [hidden, setHidden] = useState(false)
  const [pointerIn, setPointerIn] = useState(false)
  const pointer = useCallback((inside: boolean) => setPointerIn(inside), [])

  useEffect(() => {
    const step = autoHideStep({ enabled, hidden, pointerIn, held })
    if (step.to === null) return
    const to = step.to === 'hidden'
    const timer = window.setTimeout(() => setHidden(to), step.after) // 0 = no próximo ciclo (o estado não muda direto no efeito)
    return () => window.clearTimeout(timer)
  }, [enabled, hidden, pointerIn, held])

  return { on: enabled, hidden: enabled && hidden, pointerIn, pointer }
}
