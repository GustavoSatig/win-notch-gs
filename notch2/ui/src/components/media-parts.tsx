import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Music } from 'lucide-react'
import { artKey, barPixels, wavePath, WAVE_STROKE } from '../lib/media-look'
import type { MediaSession } from '../lib/media'
import { useLook } from '../hooks/use-look'

// Peças visuais da música: capa, onda de progresso, barrinhas do notch fechado e a cor tirada da capa.
// Nada aqui anima em loop com o painel fechado: a onda só anda com o painel aberto, tocando e no nível fluido

// Capa da mídia (inteira, sem cortar) ou ícone do app; sem nenhum dos dois, ícone de música
export function MediaArt({ media, images, size, radius }: { media: MediaSession; images: ReadonlyMap<string, string>; size: number; radius: number }) {
  const cover = media.cover ? images.get(media.cover) : undefined
  const icon = media.icon ? images.get(media.icon) : undefined
  return (
    <div className="grid shrink-0 place-items-center overflow-hidden bg-white/[0.06]" style={{ width: size, height: size, borderRadius: radius }}>
      {cover ? (
        <img src={cover} alt="" className="size-full object-contain" draggable={false} />
      ) : icon ? (
        <img src={icon} alt="" className="object-contain" style={{ width: size * 0.62, height: size * 0.62 }} draggable={false} />
      ) : (
        <Music size={size * 0.45} className="text-white/40" />
      )}
    </div>
  )
}

interface TrackArtProps {
  media: MediaSession
  images: ReadonlyMap<string, string>
  size: number
  radius: number
  /** selo do app no canto de baixo à direita (só quando a capa existe) */
  seal?: number
  children?: ReactNode
}

// Capa com troca suave (a nova entra por cima da antiga em 0,28 s) e pausa (a capa encolhe e escurece)
export function TrackArt({ media, images, size, radius, seal, children }: TrackArtProps) {
  const key = artKey(media)
  const [shown, setShown] = useState({ key, media })
  const [prev, setPrev] = useState<MediaSession | null>(null)
  if (shown.key !== key) {
    // ajuste durante a renderização: guarda a capa que saiu para o fade
    setPrev(shown.media)
    setShown({ key, media })
  }
  useEffect(() => {
    if (!prev) return
    const timer = window.setTimeout(() => setPrev(null), 300)
    return () => window.clearTimeout(timer)
  }, [prev])
  const icon = media.icon ? images.get(media.icon) : undefined
  const cover = media.cover ? images.get(media.cover) : undefined
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div className="art-pause absolute inset-0" data-paused={!media.playing}>
        {prev && (
          <div className="absolute inset-0">
            <MediaArt media={prev} images={images} size={size} radius={radius} />
          </div>
        )}
        <div key={key} className={prev ? 'art-in absolute inset-0' : 'absolute inset-0'}>
          <MediaArt media={media} images={images} size={size} radius={radius} />
        </div>
        <div className="art-dim pointer-events-none absolute inset-0 bg-black/45" style={{ borderRadius: radius }} />
      </div>
      {seal && cover && icon && (
        <img
          src={icon}
          alt=""
          draggable={false}
          className="absolute -right-1 -bottom-1 rounded-full bg-[color:var(--bg-mid,#0d0d12)] object-contain p-[3px] ring-1 ring-white/15"
          style={{ width: seal, height: seal }}
        />
      )}
      {children}
    </div>
  )
}

// Capa em 8x8 desenhada esticada atrás do cartão: o alisamento do navegador já borra, sem filtro (blur animado engasga na GPU integrada)
export function CoverBackdrop({ canvasRef, show }: { canvasRef: React.RefObject<HTMLCanvasElement | null>; show: boolean }) {
  if (!show) return null
  return <canvas ref={canvasRef} width={8} height={8} aria-hidden className="pointer-events-none absolute inset-0 size-full opacity-[0.28]" />
}

/** Velocidade da onda (px por segundo) e passos por segundo (24: o relógio de 240 Hz não vira 240 quadros/s) */
const WAVE_SPEED = 36
const WAVE_TICK_MS = 42
interface MediaWaveProps {
  /** onda (true) ou linha reta (false): pausado, no nível de economia */
  wavy: boolean
  /** a onda anda (tocando, painel aberto e nível fluido); sem isso fica parada */
  moving: boolean
  /** 0 a 100; null = sem linha do tempo (a onda inteira acesa) */
  progress: number | null
  height: number
  wavelength: number
  /** cor da parte já tocada (a da capa); sem ela, branco */
  accent: string | null
}

// Um comprimento de onda como imagem SVG que se repete na horizontal (o traço passa das duas bordas: cortado bem na borda, a ponta dele abria uma falha na emenda)
function waveTile(color: string, height: number, wavelength: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wavelength}" height="${height}" viewBox="0 0 ${wavelength} ${height}"><path transform="translate(${-wavelength} 0)" d="${wavePath(wavelength * 3, height, wavelength)}" fill="none" stroke="${color}" stroke-width="${WAVE_STROKE}"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

// Barra de progresso em forma de onda: a parte já tocada acesa, o resto apagado.
// A onda é uma imagem que se repete (nenhum elemento passa da caixa); o progresso muda 1x por segundo, sem transição,
// e a onda desliza mudando o background-position por ref (sem render do React)
export function MediaWave({ wavy, moving, progress, height, wavelength, accent }: MediaWaveProps) {
  const look = useLook() // destaque escolhido nos Ajustes: vale no lugar da cor da capa ("Capa" e branco seguem a capa)
  const custom = look.hex ?? accent
  const dim = useRef<HTMLDivElement>(null)
  const bright = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const set = (x: number) => {
      for (const el of [dim.current, bright.current]) if (el) el.style.backgroundPositionX = `${x}px`
    }
    if (!moving) {
      set(0)
      return
    }
    const timer = window.setInterval(() => {
      if (document.hidden) return
      set(-(((performance.now() / 1000) * WAVE_SPEED) % wavelength))
    }, WAVE_TICK_MS)
    return () => window.clearInterval(timer)
  }, [moving, wavelength])

  const fade = { transition: 'opacity var(--pause-ms, 160ms)' }
  const layer = (color: string, ref: React.RefObject<HTMLDivElement | null>) => (
    <div className="absolute inset-0">
      <div ref={ref} className="absolute inset-0" style={{ backgroundImage: waveTile(color, height, wavelength), backgroundSize: `${wavelength}px ${height}px`, backgroundRepeat: 'repeat-x', opacity: wavy ? 1 : 0, ...fade }} />
      <div className="absolute inset-x-0 rounded-full" style={{ top: (height - WAVE_STROKE) / 2, height: WAVE_STROKE, backgroundColor: color, opacity: wavy ? 0 : 1, ...fade }} />
    </div>
  )
  return (
    <div className="relative min-w-0 flex-1 overflow-hidden" style={{ height }} role="presentation">
      {layer('rgba(255,255,255,0.2)', dim)}
      <div className="absolute inset-0" style={progress === null ? undefined : { clipPath: `inset(0 ${100 - Math.min(100, Math.max(0, progress))}% 0 0)` }}>
        {layer(custom ?? 'rgba(255,255,255,0.88)', bright)}
      </div>
    </div>
  )
}

// 4 barrinhas paradas; a classe play-once as anima uma vez só (0,9 s) quando o componente nasce, a chave `run` muda ou o mouse passa
export function MediaBars({ seed, run }: { seed: number; run: number }) {
  const heights = useMemo(() => barPixels(seed), [seed])
  return (
    <span key={run} aria-hidden className="flex h-[14px] items-center gap-[2px]">
      {heights.map((h, i) => (
        <span key={i} className="bar-once block w-[3px] rounded-full bg-white/75" style={{ height: h, animationDelay: `${i * 70}ms` }} />
      ))}
    </span>
  )
}
