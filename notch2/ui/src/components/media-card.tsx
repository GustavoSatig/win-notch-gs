import { useEffect, useState, type MouseEvent } from 'react'
import { ChevronRight, Maximize2, Music, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { currentPosition, formatClock, type MediaAction, type MediaSession } from '../lib/media'
import { MediaArt, CoverBackdrop, LiveBars, MediaWave, TrackArt } from './media-parts'
import { seekMedia } from '../hooks/use-media'
import { useCoverTone } from '../hooks/use-cover-tone'
import { textKey } from '../lib/media-look'
import { useMotionLevel } from '../hooks/use-motion-level'
import { useRemote } from '../hooks/use-remote'
import { useSwipeTrack } from '../hooks/use-swipe-track'

// Última mídia vista (sobrevive ao card sumir): o card vazio mostra o ícone do último app
let lastMedia: MediaSession | null = null

interface MediaCardProps {
  sessions: MediaSession[]
  images: ReadonlyMap<string, string>
  now: number
  onAction: (id: string, action: MediaAction) => void
  onFocus: (id: string) => void
  /** abre a tela Música (cantinho da capa); sem ele (celular) não há botão */
  onExpand?: () => void
}

/** Tempo, onda de progresso e duração (o cartão da Agora e a tela Música usam o mesmo, em tamanhos diferentes) */
export function MediaProgress({ media, now, height, wavelength, accent }: { media: MediaSession; now: number; height: number; wavelength: number; accent: string | null }) {
  const level = useMotionLevel()
  const remote = useRemote()
  const position = currentPosition(media, now)
  const wavy = media.playing && level !== 'economy'
  // A onda só anda tocando, com o painel aberto (este componente só existe nele) e no nível fluido; no celular fica parada
  const moving = wavy && level === 'fluid' && !remote
  // Arrastar a onda só no PC e quando o app deixa pular na faixa (canSeek); no celular e na prévia dos Ajustes é só desenho
  const seek = media.canSeek && !remote ? { duration: media.duration, position, onSeek: (seconds: number) => seekMedia(media.id, seconds) } : undefined
  if (!media.duration) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[11px] text-white/50">
        <MediaWave wavy={wavy} moving={moving} progress={null} height={height} wavelength={wavelength} accent={accent} />
        <span className="shrink-0">{media.playing ? 'Ao vivo' : 'Pausado'}</span>
      </div>
    )
  }
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 text-[11px] text-white/50 tabular-nums">
      <span>{formatClock(position)}</span>
      <MediaWave wavy={wavy} moving={moving} progress={(position / media.duration) * 100} height={height} wavelength={wavelength} accent={accent} seek={seek} />
      <span>{formatClock(media.duration)}</span>
    </div>
  )
}

/** Anterior, tocar/pausar e próxima (tamanhos: lados e centro, em px) */
export function MediaControls({ media, onAction, side, center }: { media: MediaSession; onAction: (id: string, action: MediaAction) => void; side: number; center: number }) {
  const remote = useRemote()
  const act = (action: MediaAction) => (event: MouseEvent) => {
    event.stopPropagation()
    onAction(media.id, action)
  }
  const icon = Math.round(side * 0.52)
  const big = Math.round(center * 0.48)
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button type="button" title={remote ? 'Anterior' : 'Anterior (dois dedos para a direita)'} disabled={!media.canPrev} onClick={act('prev')} className="media-btn" style={{ width: side, height: side }}>
        <SkipBack size={icon} fill="currentColor" />
      </button>
      <button type="button" title={media.playing ? 'Pausar' : 'Tocar'} onClick={act('playpause')} className="media-btn media-play bg-white/10" style={{ width: center, height: center }}>
        {media.playing ? <Pause size={big} fill="currentColor" /> : <Play size={big} fill="currentColor" className="translate-x-px" />}
      </button>
      <button type="button" title={remote ? 'Próxima' : 'Próxima (dois dedos para a esquerda)'} disabled={!media.canNext} onClick={act('next')} className="media-btn" style={{ width: side, height: side }}>
        <SkipForward size={icon} fill="currentColor" />
      </button>
    </div>
  )
}

// Card de mídia: capa com selo do app, título, artista · app, controles e, embaixo, a onda de progresso; setas quando há mais de uma
export function MediaCard({ sessions, images, now, onAction, onFocus, onExpand }: MediaCardProps) {
  const [index, setIndex] = useState(0)
  const current = sessions[Math.min(index, sessions.length - 1)]
  useEffect(() => {
    if (current) lastMedia = current
  }, [current])
  const coverSrc = current?.cover ? images.get(current.cover) : undefined
  const tone = useCoverTone(coverSrc)
  const onWheel = useSwipeTrack(current, onAction)

  if (!sessions.length) {
    const last = lastMedia?.icon ? lastMedia : null
    return (
      <section className="card flex items-center gap-3">
        {last ? (
          <div className="opacity-60 grayscale">
            <MediaArt media={{ ...last, cover: null }} images={images} size={48} radius={12} />
          </div>
        ) : (
          <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/[0.05]">
            <Music size={20} className="text-white/40" />
          </div>
        )}
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-white/75">Nada tocando</p>
          <p className="truncate text-[11.5px] text-white/50">{lastMedia?.app ? `Último: ${lastMedia.app}` : 'Spotify e navegador aparecem aqui'}</p>
        </div>
      </section>
    )
  }

  const media = current
  return (
    <section
      className="card relative flex min-w-0 cursor-pointer flex-col justify-between gap-2 overflow-hidden transition hover:bg-white/[0.05]"
      title={`Abrir ${media.app}`}
      onClick={() => onFocus(media.id)}
      onWheel={onWheel}
    >
      <CoverBackdrop canvasRef={tone.ref} show={Boolean(coverSrc)} />
      <div className="relative flex min-w-0 items-center gap-3">
        <div className="group/cover shrink-0">
          <TrackArt media={media} images={images} size={84} radius={16} seal={22} disc={!tone.wide}>
            {onExpand && (
              <button
                type="button"
                title="Abrir a Música"
                aria-label="Abrir a Música"
                onClick={(event) => {
                  event.stopPropagation()
                  onExpand()
                }}
                className="absolute top-1 left-1 grid size-6 place-items-center rounded-full bg-black/55 text-white/80 opacity-0 transition group-focus-within/cover:opacity-100 group-hover/cover:opacity-100 hover:text-white focus-visible:ring-1 focus-visible:ring-white/60 focus-visible:outline-none"
              >
                <Maximize2 size={12} />
              </button>
            )}
          </TrackArt>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch">
          <div key={textKey(media)} className="text-in min-w-0">
            <p className="line-clamp-2 text-[13.5px] leading-tight font-semibold text-white" title={media.title}>{media.title}</p>
            <p className="mt-0.5 truncate text-[11.5px] text-white/55">{[media.artist, media.app].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="flex items-center justify-between gap-1">
            <MediaControls media={media} onAction={onAction} side={28} center={34} />
            <div className="flex items-center gap-1.5">
              <LiveBars media={media} accent={tone.accent} />
              {sessions.length > 1 && (
                <button
                  type="button"
                  title="Próxima mídia"
                  onClick={(event) => {
                    event.stopPropagation()
                    setIndex((i) => (Math.min(i, sessions.length - 1) + 1) % sessions.length)
                  }}
                  className="flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[11px] text-white/50 tabular-nums hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
                >
                  {Math.min(index, sessions.length - 1) + 1}/{sessions.length}
                  <ChevronRight size={12} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="relative flex items-center">
        <MediaProgress media={media} now={now} height={12} wavelength={16} accent={tone.accent} />
      </div>
    </section>
  )
}
