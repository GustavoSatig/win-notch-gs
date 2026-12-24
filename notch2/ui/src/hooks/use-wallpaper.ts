import { createContext, useContext, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { WallpaperGeometry } from '../lib/glass'
import type { GlassLevel } from '../lib/look'
import { useSurfaceId } from './use-surface-window'

/** O que as superfícies precisam para desenhar o vidro: o nível, a imagem (data URL) e a geometria da janela em que estão */
export interface GlassView {
  level: Exclude<GlassLevel, 'off'>
  src: string
  geometry: WallpaperGeometry
}

interface WallpaperState {
  image: string | null
  w: number
  h: number
  x: number
  y: number
  dock?: { x: number; y: number }
}

// Vidro em vigor (hooks/use-wallpaper.ts): o Notch entrega por contexto; sem provedor (celular, prévia dos Ajustes, testes) não há vidro.
// `hidden`: arrastando o notch a janela anda e a imagem sairia do lugar; some até soltar
export interface GlassState {
  level: GlassLevel
  src: string | null
  state: WallpaperState | null
  hidden: boolean
}
export const GlassContext = createContext<GlassState>({ level: 'off', src: null, state: null, hidden: false })

/**
 * Liga o papel de parede do host (wallpaperWatch) enquanto `enabled` (Vidro ligado, capacidade `wallpaper`, com transparência) e guarda a última
 * posição e a última imagem (uma só: a do papel de parede da tela do notch). Usar uma vez, no topo do notch.
 * Manda o pedido também desligado ao montar: depois de recarregar a página o host não fica lendo para uma interface que não quer o vidro
 */
export function useWallpaperFeed(enabled: boolean): { src: string | null; state: WallpaperState | null } {
  const [state, setState] = useState<WallpaperState | null>(null)
  const [image, setImage] = useState<{ key: string; data: string } | null>(null)
  useEffect(() => {
    send({ type: 'wallpaperWatch', on: enabled })
    if (!enabled) return
    const off = onHostMessage((message) => {
      if (message.type === 'wallpaper') setState({ image: message.image, w: message.w, h: message.h, x: message.x, y: message.y, dock: message.dock })
      else if (message.type === 'image' && message.key.startsWith('wallpaper:')) setImage({ key: message.key, data: message.data })
    })
    return () => {
      off()
      send({ type: 'wallpaperWatch', on: false })
      setState(null)
      setImage(null)
    }
  }, [enabled])
  const wanted = enabled ? state : null
  return { src: wanted && wanted.image && image && image.key === wanted.image ? image.data : null, state: wanted }
}

/**
 * O vidro desta janela (a principal ou a do dock de "Os dois": cada uma ancora a sua imagem), ou null: desligado, sem imagem (cor sólida, animado)
 * ou arrastando
 */
export function useGlass(): GlassView | null {
  const { level, src, state, hidden } = useContext(GlassContext)
  const surface = useSurfaceId()
  if (level === 'off' || hidden || !src || !state) return null
  const at = surface === 'dock' ? state.dock : { x: state.x, y: state.y }
  if (!at) return null
  return { level, src, geometry: { w: state.w, h: state.h, x: at.x, y: at.y } }
}
