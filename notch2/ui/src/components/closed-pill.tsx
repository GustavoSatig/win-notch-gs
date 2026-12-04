import { useLayoutEffect, useRef } from 'react'
import { Cpu, Gamepad2, Gauge, Hourglass, ListOrdered, MemoryStick, Timer } from 'lucide-react'
import { Neko } from './neko'
import { AgentsChip } from './agents-chip'
import { UsageChip } from './usage-chip'
import { MediaArt } from './media-card'
import { useClock } from '../hooks/use-clock'
import { MOODS, type Mood } from '../lib/moods'
import { NEKO_NAME, type NekoLook } from '../lib/neko'
import type { ClaudeLimit } from '../lib/claude'
import type { MediaSession } from '../lib/media'
import type { SessionAgents } from '../lib/agents'
import type { UsageSource } from '../lib/usage'
import type { ClosedItems, MiniSystem } from '../lib/settings'
import type { FocusTimer } from '../hooks/use-focus'

/** Chips do notch fechado (tudo menos o mascote e a hora): o notch do topo e o dock usam os mesmos */
export interface ClosedChipsProps {
  items: ClosedItems
  limit: ClaudeLimit | null
  limitLabel: string
  playing?: MediaSession
  images: ReadonlyMap<string, string>
  system: MiniSystem | null
  /** FPS ao vivo (Modo Jogo, jogo em janela) */
  fps: number | null
  queueCount: number
  /** uso da IA (janelas de 5 h e da semana) */
  usage: UsageSource[]
  /** subagentes do Claude por sessão */
  agents: SessionAgents[]
  focus: FocusTimer | null
  /** notch fechado no modo dock (altura de 40) */
  docked?: boolean
  /** clique no chip de uso abre Ajustes › Uso da IA */
  onUsageClick?: () => void
}

interface ClosedPillProps extends ClosedChipsProps {
  mood: Mood
  /** acessórios e sombras do Neko */
  look: NekoLook
  /** o que o Neko está mostrando, para a dica (ex.: "2 sessões trabalhando · com música") */
  nekoHint: string
  game: boolean
  /** largura (px) do conteúdo: o notch fechado fica do tamanho exato do que mostra */
  onWidth: (width: number) => void
}

// Notch fechado: mascote (ou controle no Modo Jogo), chips e hora lado a lado, conforme os Ajustes
export function ClosedPill({ mood, look, nekoHint, game, onWidth, ...chips }: ClosedPillProps) {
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
          chips.items.mascot && (
            <Neko mood={mood} look={look} size={24} animated={false} title={[NEKO_NAME, MOODS[mood].label, nekoHint].filter(Boolean).join(' · ')} />
          )
        )}
        <ClosedChips {...chips} />
        {chips.items.time && <ClosedClock seconds={chips.items.seconds} />}
      </div>
    </div>
  )
}

// Agentes, FPS, foco, fila, CPU/RAM, uso da IA, limite e mídia (cada um só aparece quando tem o que mostrar)
export function ClosedChips({ items, limit, limitLabel, playing, images, system, fps, queueCount, usage, agents, focus, docked, onUsageClick }: ClosedChipsProps) {
  return (
    <>
      {items.agents && <AgentsChip groups={agents} />}
      {items.fps && fps !== null && (
        <span className="flex items-center gap-1 text-[11.5px] font-semibold text-emerald-300 tabular-nums" title="FPS do jogo">
          <Gauge size={12} className="text-emerald-300/60" />
          {fps}
        </span>
      )}
      {focus && <FocusCountdown focus={focus} />}
      {items.queue && queueCount > 0 && (
        <span className="flex items-center gap-1 text-[11px] font-semibold text-white/70 tabular-nums" title="Prompts na fila">
          <ListOrdered size={12} className="text-white/40" />
          {queueCount}
        </span>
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
      {items.usage && <UsageChip variant="pill" sources={usage} docked={docked} onClick={onUsageClick} />}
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
    </>
  )
}

// Relógio do notch fechado; com segundos só ele redesenha a cada segundo (o resto do notch não)
function ClosedClock({ seconds }: { seconds: boolean }) {
  const now = useClock(seconds ? 1000 : 60_000)
  const text = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined })
  return <span className="text-[13px] font-semibold tracking-wide text-white/90 tabular-nums">{text}</span>
}

// Tempo restante do foco (só ele redesenha a cada segundo)
function FocusCountdown({ focus }: { focus: FocusTimer }) {
  const now = useClock(1000)
  const left = Math.max(0, Math.round((focus.end - now.getTime()) / 1000))
  const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  return (
    <span className="flex items-center gap-1 text-[11.5px] font-semibold text-amber-300 tabular-nums" title={`Foco de ${focus.minutes} min`}>
      <Timer size={12} className="text-amber-300/70" />
      {text}
    </span>
  )
}
