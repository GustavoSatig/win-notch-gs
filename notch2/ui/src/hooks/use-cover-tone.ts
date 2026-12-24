import { useEffect, useRef, useState } from 'react'
import { pickAccent } from '../lib/media-look'
import { useCoverAccent } from './use-look'

// Desenha a capa em 8x8 num canvas (o CoverBackdrop o estica atrás do cartão) e devolve a cor de destaque tirada dos mesmos pixels
export function useCoverTone(src: string | undefined) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [tone, setTone] = useState<{ src: string; accent: string | null } | null>(null)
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
      setTone({ src, accent: pickAccent(ctx.getImageData(0, 0, 8, 8).data) })
    }
    img.src = src
    return () => {
      dead = true
    }
  }, [src])
  const accent = tone && tone.src === src ? tone.accent : null
  useCoverAccent(accent) // o destaque "Capa" dos Ajustes lê a cor daqui
  return { ref, accent }
}
