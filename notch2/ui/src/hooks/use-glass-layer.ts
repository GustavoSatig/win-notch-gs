import type { CSSProperties } from 'react'
import { backdropOf, glassAlpha, glassOffsets, glassShine, surfaceRect } from '../lib/glass'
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
  /** tamanho final dela (o que a animação vai alcançar): o vidro mede só o papel de parede atrás desse pedaço */
  size: { w: number; h: number }
}

export interface GlassDrawing {
  src: string
  /** opacidade do fundo do Estilo por cima da imagem */
  alpha: number
  /** força do reflexo, de 0 a 1 */
  shine: number
  /** cor do papel de parede na faixa de cima, para as curvas do topo; null = sem medida */
  top: string | null
  style: CSSProperties
}

/** O que o SurfaceLayers desenha para o vidro desta superfície: a imagem, a opacidade do fundo (conforme o papel de parede atrás dela) e a posição dela; null = sem vidro (desligado, sem imagem, arrastando ou fora do lugar) */
export function useGlassLayer(place: GlassPlace | undefined): GlassDrawing | null {
  const glass = useGlass()
  const view = useSurfaceView()
  if (!glass || !place) return null
  const { w, h } = glass.geometry
  const anchor = { cx: place.cx, edge: place.edge, at: place.at, winH: view.h }
  const offsets = glassOffsets(anchor, glass.geometry)
  const back = glass.tone ? backdropOf(glass.tone, glass.geometry, surfaceRect(anchor, place.size)) : null
  const brightest = back?.brightest ?? null
  return { src: glass.src, alpha: glassAlpha(glass.level, brightest), shine: glassShine(brightest), top: back?.top ?? null, style: { width: w, height: h, left: '50%', ...offsets } }
}
