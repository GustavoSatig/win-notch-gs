import { useEffect, useState, type MouseEvent } from 'react'
import { ChevronRight, Music, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { currentPosition, formatClock, type MediaAction, type MediaSession } from '../lib/media'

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

// Última mídia vista (sobrevive ao card sumir): o card vazio mostra o ícone do último app
let lastMedia: MediaSession | null = null

interface MediaCardProps {
  sessions: MediaSession[]
  images: ReadonlyMap<string, string>
  now: number
  onAction: (id: string, action: MediaAction) => void
  onFocus: (id: string) => void
}

// Card de mídia: capa, título, artista · app, barra de progresso e controles; setas quando há mais de uma
export function MediaCard({ sessions, images, now, onAction, onFocus }: MediaCardProps) {
  const [index, setIndex] = useState(0)
  const current = sessions[Math.min(index, sessions.length - 1)]
  useEffect(() => {
    if (current) lastMedia = current
  }, [current])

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

  const media = sessions[Math.min(index, sessions.length - 1)]
  const position = currentPosition(media, now)
  const progress = media.duration ? (position / media.duration) * 100 : 0
  const act = (action: MediaAction) => (event: MouseEvent) => {
    event.stopPropagation()
    onAction(media.id, action)
  }

  return (
    <section
      className="card flex min-w-0 cursor-pointer flex-col justify-between gap-2 transition hover:bg-white/[0.05]"
      title={`Abrir ${media.app}`}
      onClick={() => onFocus(media.id)}
    >
      <div className="flex min-w-0 items-center gap-3">
        <MediaArt media={media} images={images} size={64} radius={14} />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[13px] leading-snug font-semibold text-white" title={media.title}>{media.title}</p>
          <p className="mt-0.5 truncate text-[11.5px] text-white/55">{[media.artist, media.app].filter(Boolean).join(' · ')}</p>
        </div>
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

      <div className="flex items-center gap-2.5">
        {media.duration ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 text-[11px] text-white/50 tabular-nums">
            <span>{formatClock(position)}</span>
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-white/70 transition-[width] duration-1000 ease-linear" style={{ width: `${progress}%` }} />
            </div>
            <span>{formatClock(media.duration)}</span>
          </div>
        ) : (
          <span className="flex-1 text-[11px] text-white/50">{media.playing ? 'Ao vivo / sem tempo' : 'Pausado'}</span>
        )}
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" title="Anterior" disabled={!media.canPrev} onClick={act('prev')} className="media-btn">
            <SkipBack size={15} fill="currentColor" />
          </button>
          <button type="button" title={media.playing ? 'Pausar' : 'Tocar'} onClick={act('playpause')} className="media-btn size-8 bg-white/10">
            {media.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="translate-x-px" />}
          </button>
          <button type="button" title="Próxima" disabled={!media.canNext} onClick={act('next')} className="media-btn">
            <SkipForward size={15} fill="currentColor" />
          </button>
        </div>
      </div>
    </section>
  )
}
