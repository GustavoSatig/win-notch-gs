import { useEffect, useRef, useState } from 'react'
import { isWideCover, pickAccent } from '../lib/media-look'
import { useCoverAccent } from './use-look'

interface Tone {
  src: string
  accent: string | null
  /** capa larga (vídeo): não vira disco */
  wide: boolean
}

// Último resultado (sobrevive ao painel fechar): ao reabrir, a capa larga não pisca como disco antes de carregar de novo
let lastTone: Tone | null = null

// Desenha a capa em 8x8 num canvas (o CoverBackdrop o estica atrás do cartão) e devolve a cor de destaque tirada dos mesmos pixels e se a capa é larga
export function useCoverTone(src: string | undefined) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [tone, setTone] = useState<Tone | null>(lastTone)
  useEffect(() => {
    if (!src) return
    let dead = false
    const img = new Image()
    img.onload = () => {
      const canvas = ref.current
      const ctx = canvas?.getContext('2d', { willReadFrequently: true })
      if (dead || !canvas || !ctx) return
      ctx.clearRect(0, 0, 8, 8)
      ctx.drawImage(img, 0, 0, 8, 8)
      const next = { src, accent: pickAccent(ctx.getImageData(0, 0, 8, 8).data), wide: isWideCover(img.naturalWidth, img.naturalHeight) }
      lastTone = next
      setTone(next)
    }
    img.src = src
    return () => {
      dead = true
    }
  }, [src])
  const current = tone && tone.src === src ? tone : null
  const accent = current ? current.accent : null
  useCoverAccent(accent) // o destaque "Capa" dos Ajustes lê a cor daqui
  return { ref, accent, wide: current ? current.wide : false }
}
