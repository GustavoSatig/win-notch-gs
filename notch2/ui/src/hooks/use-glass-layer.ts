import type { CSSProperties } from 'react'
import { GLASS_ALPHA, glassOffsets } from '../lib/glass'
import { useSurfaceView } from './use-surface-window'
import { useGlass } from './use-wallpaper'

/** Onde a superfície está na janela: o que o vidro precisa para ancorar a imagem */
export interface GlassPlace {
  /** centro horizontal da superfície na janela (px de CSS) */
  cx: number
  /** presa na borda de cima ou na de baixo da janela */
  edge: 'top' | 'bottom'
  /** distância da borda dela até a borda da janela */
  at: number
}

/** O que o SurfaceLayers desenha para o vidro desta superfície: a imagem, a opacidade do fundo e a posição dela; null = sem vidro (desligado, sem imagem, arrastando ou fora do lugar) */
export function useGlassLayer(place: GlassPlace | undefined): { src: string; alpha: number; style: CSSProperties } | null {
  const glass = useGlass()
  const view = useSurfaceView()
  if (!glass || !place) return null
  const { w, h } = glass.geometry
  const offsets = glassOffsets({ cx: place.cx, edge: place.edge, at: place.at, winH: view.h }, glass.geometry)
  return { src: glass.src, alpha: GLASS_ALPHA[glass.level], style: { width: w, height: h, left: '50%', ...offsets } }
}
