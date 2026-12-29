import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Music } from 'lucide-react'
import { artKey, barPixels, DISC_LABEL, liveBars, REST_STROKE, trackSeed, wavePath, WAVE_STROKE } from '../lib/media-look'
import { onMediaTick } from '../lib/media-tick'
import { VinylDisc } from './vinyl-disc'
import { clampSeek, formatClock, seekFraction, stepSeek, type MediaSession } from '../lib/media'
import { useLook } from '../hooks/use-look'
import { useMotionLevel } from '../hooks/use-motion-level'
import { useRemote } from '../hooks/use-remote'
import { useMediaPeak } from '../hooks/use-media-peak'

// Peças visuais da música: capa, onda de progresso, barrinhas do notch fechado e a cor tirada da capa.
// Nada aqui anima em loop com o painel fechado: a onda só anda com o painel aberto, tocando e no nível fluido

// Capa da mídia (inteira, sem cortar) ou ícone do app; sem nenhum dos dois, ícone de música
// `fit`: "contain" (padrão) mostra a imagem inteira; "cover" preenche (o rótulo do disco)
export function MediaArt({ media, images, size, radius, fit = 'contain' }: { media: MediaSession; images: ReadonlyMap<string, string>; size: number; radius: number; fit?: 'contain' | 'cover' }) {
  const cover = media.cover ? images.get(media.cover) : undefined
  const icon = media.icon ? images.get(media.icon) : undefined
  return (
    <div className="grid shrink-0 place-items-center overflow-hidden bg-white/[0.06]" style={{ width: size, height: size, borderRadius: radius }}>
      {cover ? (
        <img src={cover} alt="" className={fit === 'cover' ? 'size-full object-cover' : 'size-full object-contain'} draggable={false} />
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
  /** capa dentro de um disco de vinil (só capa quadrada: a larga, de vídeo, fica inteira num quadro). Padrão: não */
  disc?: boolean
  children?: ReactNode
}

// Capa com troca suave (a nova entra por cima da antiga em 0,28 s) e pausa (a capa encolhe e escurece).
// Com `disc` a capa vira o rótulo de um disco; tocando no nível fluido, no PC, só ela gira
export function TrackArt({ media, images, size, radius, seal, disc = false, children }: TrackArtProps) {
  const level = useMotionLevel()
  const remote = useRemote()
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
  // Gira só com capa de verdade (sem capa o ícone do app fica parado), tocando, no nível fluido e fora do celular
  const spinning = disc && Boolean(cover) && media.playing && level === 'fluid' && !remote
  const label = Math.round(size * DISC_LABEL)
  // A capa antiga e a nova ficam dentro do mesmo rótulo: o disco não recomeça a cada faixa
  const arts = (px: number, round: number, fit: 'contain' | 'cover') => (
    <>
      {prev && (
        <div className="absolute inset-0">
          <MediaArt media={prev} images={images} size={px} radius={round} fit={fit} />
        </div>
      )}
      <div key={key} className={prev ? 'art-in absolute inset-0' : 'absolute inset-0'}>
        <MediaArt media={media} images={images} size={px} radius={round} fit={fit} />
      </div>
    </>
  )
  // Selo do app: no disco, o centro dele fica na beirada do disco (a 45°); sem disco, no canto
  const sealPos = disc && seal ? { right: Math.round(size * 0.146 - seal / 2), bottom: Math.round(size * 0.146 - seal / 2) } : null
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div className="art-pause absolute inset-0" data-paused={!media.playing}>
        {disc ? (
          <VinylDisc size={size} spinning={spinning}>
            {arts(label, 9999, 'cover')}
          </VinylDisc>
        ) : (
          arts(size, radius, 'contain')
        )}
        <div className="art-dim pointer-events-none absolute inset-0 bg-black/45" style={{ borderRadius: disc ? 9999 : radius }} />
      </div>
      {seal && cover && icon && (
        <img
          src={icon}
          alt=""
          draggable={false}
          className={`absolute rounded-full bg-[color:var(--bg-mid,#0d0d12)] object-contain p-[3px] ring-1 ring-white/15 ${sealPos ? '' : '-right-1 -bottom-1'}`}
          style={{ width: seal, height: seal, ...sealPos }}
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

/** Velocidade da onda (px por segundo); o relógio (24 passos por segundo) é o de lib/media-tick */
const WAVE_SPEED = 36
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
  /** só com isto a onda vira controle (arrastar, clicar e setas); sem, é só desenho (celular, prévia dos Ajustes, sem `canSeek`) */
  seek?: { duration: number; position: number; onSeek: (seconds: number) => void }
}

// Um comprimento de onda como imagem SVG que se repete na horizontal (o traço passa das duas bordas: cortado bem na borda, a ponta dele abria uma falha na emenda)
function waveTile(color: string, height: number, wavelength: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wavelength}" height="${height}" viewBox="0 0 ${wavelength} ${height}"><path transform="translate(${-wavelength} 0)" d="${wavePath(wavelength * 3, height, wavelength)}" fill="none" stroke="${color}" stroke-width="${WAVE_STROKE}"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

// Barra de progresso em forma de onda: a parte já tocada acesa, o resto apagado.
// A onda é uma imagem que se repete (nenhum elemento passa da caixa); o progresso muda 1x por segundo, sem transição,
// e a onda desliza mudando o background-position por ref (sem render do React)
export function MediaWave({ wavy, moving, progress, height, wavelength, accent, seek }: MediaWaveProps) {
  const look = useLook() // destaque escolhido nos Ajustes: vale no lugar da cor da capa ("Capa" e branco seguem a capa)
  const custom = look.hex ?? accent
  const bright = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  // Arrastando: fração 0 a 1 sob o ponteiro (a barra e o balão seguem o dedo, nada vai ao host). Segurada: o ponto onde soltou, até o host confirmar
  const [drag, setDrag] = useState<number | null>(null)
  const [held, setHeld] = useState<number | null>(null)
  const dragging = useRef(false)
  useEffect(() => {
    if (held === null) return
    const timer = window.setTimeout(() => setHeld(null), 900)
    return () => window.clearTimeout(timer)
  }, [held])
  useEffect(() => {
    const set = (x: number) => {
      if (bright.current) bright.current.style.backgroundPositionX = `${x}px`
    }
    if (!moving) {
      set(0)
      return
    }
    // o mesmo relógio do disco (lib/media-tick): 24 passos por segundo, parado com a janela escondida
    return onMediaTick((seconds) => set(-((seconds * WAVE_SPEED) % wavelength)))
  }, [moving, wavelength])

  const fade = { transition: 'opacity var(--pause-ms, 160ms)' }
  // Só a parte tocada é ondulada; o resto é uma linha reta fina (REST_STROKE) e um ponto marca a posição
  const layer = (color: string) => (
    <div className="absolute inset-0">
      <div ref={bright} className="absolute inset-0" style={{ backgroundImage: waveTile(color, height, wavelength), backgroundSize: `${wavelength}px ${height}px`, backgroundRepeat: 'repeat-x', opacity: wavy ? 1 : 0, ...fade }} />
      <div className="absolute inset-x-0 rounded-full" style={{ top: (height - WAVE_STROKE) / 2, height: WAVE_STROKE, backgroundColor: color, opacity: wavy ? 0 : 1, ...fade }} />
    </div>
  )

  const fraction = (clientX: number) => {
    const rect = box.current?.getBoundingClientRect()
    return rect ? seekFraction(clientX, rect.left, rect.width) : 0
  }
  const commit = (seconds: number) => {
    if (!seek) return
    const value = clampSeek(seconds, seek.duration)
    setHeld(value / seek.duration)
    seek.onSeek(value)
  }
  const shown = drag ?? held ?? (progress === null ? null : Math.min(100, Math.max(0, progress)) / 100)
  const balloon = seek && drag !== null ? formatClock(drag * seek.duration) : null
  const dotSize = height >= 14 ? 12 : 10

  const slider = seek
    ? {
        role: 'slider' as const,
        tabIndex: 0,
        'aria-label': 'Posição da faixa',
        'aria-valuemin': 0,
        'aria-valuemax': Math.round(seek.duration),
        'aria-valuenow': Math.round(seek.position),
        'aria-valuetext': `${formatClock(seek.position)} de ${formatClock(seek.duration)}`,
        'data-no-drag': true, // senão o notch arrasta a janela
        onClick: (event: React.MouseEvent) => event.stopPropagation(), // o cartão abre o app ao clicar: na onda, não
        onPointerDown: (event: React.PointerEvent) => {
          if (event.button !== 0) return
          event.stopPropagation()
          event.currentTarget.setPointerCapture(event.pointerId)
          dragging.current = true
          setDrag(fraction(event.clientX))
        },
        onPointerMove: (event: React.PointerEvent) => {
          if (dragging.current) setDrag(fraction(event.clientX))
        },
        onPointerUp: (event: React.PointerEvent) => {
          if (!dragging.current) return
          dragging.current = false
          setDrag(null)
          commit(fraction(event.clientX) * seek.duration) // um só envio, ao soltar
        },
        onPointerCancel: () => {
          dragging.current = false
          setDrag(null)
        },
        onKeyDown: (event: React.KeyboardEvent) => {
          const dir = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : 0
          if (!dir) return
          event.preventDefault()
          event.stopPropagation()
          const base = held === null ? seek.position : held * seek.duration
          commit(stepSeek(base, dir, seek.duration))
        },
      }
    : { role: 'presentation' as const }

  return (
    <div
      ref={box}
      className={`relative min-w-0 flex-1 ${seek ? '-my-1.5 cursor-pointer py-1.5 focus-visible:ring-1 focus-visible:ring-white/50 focus-visible:outline-none' : ''}`}
      style={seek ? { height: height + 12, touchAction: 'none' } : { height }}
      {...slider}
    >
      <div className="relative size-full overflow-hidden">
        {shown !== null && (
          <div
            aria-hidden
            data-part="wave-rest"
            className="absolute rounded-full"
            style={{ left: `${shown * 100}%`, right: 0, top: (height - REST_STROKE) / 2, height: REST_STROKE, backgroundColor: 'rgba(255,255,255,0.38)' }}
          />
        )}
        <div className="absolute inset-0" style={shown === null ? undefined : { clipPath: `inset(0 ${100 - shown * 100}% 0 0)` }}>
          {layer(custom ?? 'rgba(255,255,255,0.88)')}
        </div>
      </div>
      {shown !== null && (
        // div (não span): a cena musica-responde lê o primeiro span da onda como o balão. Fora do recorte, passa das pontas da onda
        <div
          aria-hidden
          data-part="wave-dot"
          className="pointer-events-none absolute rounded-full"
          style={{
            left: `${shown * 100}%`,
            top: '50%',
            width: dotSize,
            height: dotSize,
            backgroundColor: custom ?? '#FFFFFF',
            transform: `translate(-50%, -50%)${drag !== null ? ' scale(1.2)' : ''}`,
          }}
        />
      )}
      {balloon && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-full z-10 mb-0.5 -translate-x-1/2 rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] leading-none font-semibold text-white tabular-nums"
          style={{ left: `${(drag ?? 0) * 100}%` }}
        >
          {balloon}
        </span>
      )}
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

// Barras que respondem ao som (card e tela Música abertos): 4 barras, o nível geral da saída enche cada uma do seu jeito (o desenho é o da faixa).
// Só existe tocando, no nível fluido e no PC; o nível chega pelo host (useMediaPeak) e as barras interpolam em 100 ms por `transform` (sem layout).
// `accent`: cor da capa; o destaque dos Ajustes manda, como na onda
export function LiveBars({ media, accent }: { media: MediaSession; accent: string | null }) {
  const level = useMotionLevel()
  const remote = useRemote()
  const look = useLook()
  const active = media.playing && level === 'fluid' && !remote
  const peak = useMediaPeak(active)
  const scales = useMemo(() => liveBars(peak, trackSeed(media.title, media.artist)), [peak, media.title, media.artist])
  if (!active || peak === null) return null
  const color = look.hex ?? accent ?? 'rgba(255,255,255,0.75)'
  return (
    <span aria-hidden data-part="live-bars" className="flex h-[16px] shrink-0 items-center gap-[2px]">
      {scales.map((s, i) => (
        <span key={i} className="live-bar block h-[16px] w-[3px] rounded-full" style={{ backgroundColor: color, transform: `scaleY(${s})` }} />
      ))}
    </span>
  )
}
