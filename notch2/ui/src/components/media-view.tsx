import { useEffect, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { MediaControls, MediaProgress } from './media-card'
import { CoverBackdrop, LiveBars, MediaArt, TrackArt } from './media-parts'
import { useCoverTone } from '../hooks/use-cover-tone'
import { useSwipeTrack } from '../hooks/use-swipe-track'
import { textKey } from '../lib/media-look'
import { activeElementAny, isElement, onSurfaceEvent } from '../lib/surface-docs'
import type { MediaAction, MediaSession } from '../lib/media'

interface MediaViewProps {
  sessions: MediaSession[]
  images: ReadonlyMap<string, string>
  now: number
  onAction: (id: string, action: MediaAction) => void
  onFocus: (id: string) => void
  /** volta para a Agora (‹ e Esc) */
  onBack: () => void
}

// Foco num campo de texto: o campo cuida do Esc
const isEditable = (el: Element | null) => isElement(el) && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

// Tela "Música" dentro da aba Agora (como a Agenda e os Agentes): capa grande, título, onda e controles.
// Esc volta para a Agora, antes do Esc que fecha o notch (captura + stopImmediatePropagation, como o AgentsView)
export function MediaView({ sessions, images, now, onAction, onFocus, onBack }: MediaViewProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isEditable(activeElementAny())) return
      event.stopImmediatePropagation()
      onBack()
    }
    return onSurfaceEvent('keydown', onKey, true)
  }, [onBack])

  const [pickedId, setPickedId] = useState<string | null>(null)
  const media = sessions.find((s) => s.id === pickedId) ?? sessions.find((s) => s.playing) ?? sessions[0]
  const coverSrc = media?.cover ? images.get(media.cover) : undefined
  const tone = useCoverTone(coverSrc)
  const onWheel = useSwipeTrack(media, onAction)

  return (
    <div data-part="media-view" className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          title="Voltar para a Agora (Esc)"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
        >
          <ChevronLeft size={15} />
          Música
        </button>
        <span className="flex-1" />
        {sessions.length > 1 && (
          <div className="flex min-w-0 items-center gap-1">
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                title={s.title}
                aria-pressed={s.id === media?.id}
                onClick={() => setPickedId(s.id)}
                className={`flex h-6 max-w-[150px] items-center gap-1.5 rounded-full pr-2.5 pl-1 text-[11.5px] font-semibold transition focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none ${
                  s.id === media?.id ? 'bg-white/[0.14] text-white' : 'text-white/50 hover:text-white/80'
                }`}
              >
                <MediaArt media={{ ...s, cover: null }} images={images} size={18} radius={9} />
                <span className="truncate">{s.app}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {media ? (
        <section
          className="relative flex min-h-0 flex-1 cursor-pointer items-center gap-6 overflow-hidden rounded-[26px] bg-white/[0.035] px-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
          title={`Abrir ${media.app}`}
          onClick={() => onFocus(media.id)}
          onWheel={onWheel}
        >
          <CoverBackdrop canvasRef={tone.ref} show={Boolean(coverSrc)} />
          <div className="relative shrink-0">
            <TrackArt media={media} images={images} size={200} radius={22} seal={34} disc={!tone.wide} />
          </div>
          <div className="relative flex min-w-0 flex-1 flex-col justify-center gap-3 pr-4">
            <div key={textKey(media)} className="text-in min-w-0">
              <p className="line-clamp-2 text-[20px] leading-tight font-bold text-white" title={media.title}>{media.title}</p>
              <p className="mt-1 truncate text-[14px] text-white/60">{[media.artist, media.app].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="flex items-center">
              <MediaProgress media={media} now={now} height={14} wavelength={26} accent={tone.accent} />
            </div>
            <div className="relative flex justify-center">
              <MediaControls media={media} onAction={onAction} side={44} center={56} />
              <div className="absolute inset-y-0 right-0 flex items-center">
                <LiveBars media={media} accent={tone.accent} />
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="card grid flex-1 place-items-center text-[13px] text-white/50">Nada tocando</section>
      )}
    </div>
  )
}
