import { Mascot } from './mascot'
import { MOODS, type Mood } from '../lib/moods'

// Relógio com a data
export function ClockCard({ now }: { now: Date }) {
  const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const raw = now.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')
  const date = raw.charAt(0).toUpperCase() + raw.slice(1)
  return (
    <section className="card flex flex-col justify-center py-3">
      <p className="text-[24px] leading-none font-semibold tracking-tight text-white tabular-nums">{time}</p>
      <p className="mt-1.5 truncate text-[11.5px] font-medium text-white/45">{date}</p>
    </section>
  )
}

const MOOD_TEXT: Record<Mood, string> = {
  idle: 'Tudo tranquilo',
  working: 'Claude trabalhando',
  waiting: 'Claude precisa de você',
  done: 'Claude terminou',
  sleepy: 'Vai dormir também',
  limit: 'Limite acabou',
}

// Mascote com o humor atual
export function MascotCard({ mood }: { mood: Mood }) {
  return (
    <section className="card flex items-center gap-2 px-3 py-3">
      <Mascot mood={mood} size={36} className="shrink-0" />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-white">
          <span className="size-1.5 shrink-0 rounded-full" style={{ background: MOODS[mood].color, boxShadow: `0 0 8px ${MOODS[mood].color}` }} />
          <span className="truncate">{MOODS[mood].label}</span>
        </p>
        <p className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-white/45">{MOOD_TEXT[mood]}</p>
      </div>
    </section>
  )
}
