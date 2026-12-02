import { Cpu, Gamepad2, Hourglass, MemoryStick } from 'lucide-react'
import { Mascot } from './mascot'
import { MediaArt } from './media-card'
import type { Mood } from '../lib/moods'
import type { ClaudeLimit } from '../lib/claude'
import type { MediaSession } from '../lib/media'
import type { ClosedItems, MiniSystem } from '../lib/settings'

interface ClosedPillProps {
  items: ClosedItems
  mood: Mood
  game: boolean
  time: string
  limit: ClaudeLimit | null
  limitLabel: string
  playing?: MediaSession
  images: ReadonlyMap<string, string>
  system: MiniSystem | null
}

// Notch fechado: mascote (ou controle no Modo Jogo) à esquerda; chips e hora à direita, conforme os Ajustes
export function ClosedPill({ items, mood, game, time, limit, limitLabel, playing, images, system }: ClosedPillProps) {
  const left = game ? (
    <span className="grid size-6 place-items-center text-emerald-400" title="Modo Jogo ativo">
      <Gamepad2 size={18} />
    </span>
  ) : items.mascot ? (
    <Mascot mood={mood} size={24} animated={false} />
  ) : null

  return (
    <div className={`flex h-full items-center pr-3.5 pl-2.5 ${left ? 'justify-between' : 'justify-center'}`}>
      {left}
      <div className="flex items-center gap-2">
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
        {items.time && <span className="text-[13px] font-semibold tracking-wide text-white/90 tabular-nums">{time}</span>}
      </div>
    </div>
  )
}
