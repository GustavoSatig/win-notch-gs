import { useLayoutEffect, useRef } from 'react'
import { Cpu, Gamepad2, Hourglass, MemoryStick } from 'lucide-react'
import { Mascot } from './mascot'
import { MediaArt } from './media-card'
import { useClock } from '../hooks/use-clock'
import type { Mood } from '../lib/moods'
import type { ClaudeLimit } from '../lib/claude'
import type { MediaSession } from '../lib/media'
import type { ClosedItems, MiniSystem } from '../lib/settings'

interface ClosedPillProps {
  items: ClosedItems
  mood: Mood
  game: boolean
  limit: ClaudeLimit | null
  limitLabel: string
  playing?: MediaSession
  images: ReadonlyMap<string, string>
  system: MiniSystem | null
  /** largura (px) do conteúdo: o notch fechado fica do tamanho exato do que mostra */
  onWidth: (width: number) => void
}

// Notch fechado: mascote (ou controle no Modo Jogo), chips e hora lado a lado, conforme os Ajustes
export function ClosedPill({ items, mood, game, limit, limitLabel, playing, images, system, onWidth }: ClosedPillProps) {
  const contentRef = useRef<HTMLDivElement>(null)

  // Mede o conteúdo sempre que ele muda de tamanho (chip aparece, música começa...)
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const observer = new ResizeObserver(() => onWidth(el.offsetWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [onWidth])

  return (
    <div className="flex h-full items-center justify-center">
      <div ref={contentRef} className="flex w-max items-center gap-2.5 px-3.5">
        {game ? (
          <span className="grid size-6 place-items-center text-emerald-400" title="Modo Jogo ativo">
            <Gamepad2 size={18} />
          </span>
        ) : (
          items.mascot && <Mascot mood={mood} size={24} animated={false} />
        )}
        {items.system && system && (
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white/70 tabular-nums" title="CPU e RAM em uso">
            <span className="flex items-center gap-0.5">
              <Cpu size={11} className="text-white/40" />
              {system.cpu}%
            </span>
            <span className="flex items-center gap-0.5">
              <MemoryStick size={11} className="text-white/40" />
              {system.ram}%
            </span>
          </span>
        )}
        {items.limit && limitLabel && (
          <span
            className="flex items-center gap-1 rounded-full bg-red-400/15 px-1.5 py-[3px] text-[11px] font-semibold text-red-300 tabular-nums"
            title={limit?.detail || 'Limite de uso do Claude acabou'}
          >
            <Hourglass size={11} />
            {limitLabel}
          </span>
        )}
        {items.media && playing && <MediaArt media={playing} images={images} size={20} radius={6} />}
        {items.time && <ClosedClock seconds={items.seconds} />}
      </div>
    </div>
  )
}

// Relógio do notch fechado; com segundos só ele redesenha a cada segundo (o resto do notch não)
function ClosedClock({ seconds }: { seconds: boolean }) {
  const now = useClock(seconds ? 1000 : 60_000)
  const text = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined })
  return <span className="text-[13px] font-semibold tracking-wide text-white/90 tabular-nums">{text}</span>
}
