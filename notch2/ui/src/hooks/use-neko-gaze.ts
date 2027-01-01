import { useEffect, type RefObject } from 'react'
import { useNekoStill } from './use-neko-gesture'
import { createGaze, gazeMax } from '../lib/neko-gaze'
import { onSurfaceEvent } from '../lib/surface-docs'

interface GazeOptions {
  /** svg do Neko */
  target: RefObject<SVGSVGElement | null>
  /** false = não é um Neko que segue o mouse (prévias, listas, sombras) */
  enabled: boolean
  /** óculos ou enfeite no rosto: os olhos andam menos */
  glasses: boolean
  /** bicho em pixel art: anda em passos */
  crisp: boolean
}

// Olhos seguindo o mouse em cima do notch, do dock ou do painel (lib/neko-gaze.ts); desligado, os olhos voltam ao centro
export function useNekoGaze({ target, enabled, glasses, crisp }: GazeOptions) {
  const still = useNekoStill()
  const on = enabled && !still
  useEffect(() => {
    const svg = target.current
    if (!on || !svg) return
    const gaze = createGaze(svg, gazeMax(glasses, crisp))
    const off = onSurfaceEvent('pointermove', gaze.move, { passive: true })
    return () => {
      off()
      gaze.stop()
    }
  }, [on, glasses, crisp, target])
}
