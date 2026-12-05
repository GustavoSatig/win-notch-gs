import { Neko } from './neko'
import { MOODS, type Mood } from '../lib/moods'
import { useMoodStyle } from '../lib/neko-style'
import { NEKO_NAME, type NekoLook } from '../lib/neko'
import type { CalendarEvent } from '../lib/ical'

// Relógio com a data e o próximo evento de hoje; clicar abre a agenda
export function ClockCard({ now, next, onOpen }: { now: Date; next: CalendarEvent | null; onOpen: () => void }) {
  const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const raw = now.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')
  const date = raw.charAt(0).toUpperCase() + raw.slice(1)
  const live = next && next.start <= now
  const nextTime = next ? (live ? 'agora' : next.start.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })) : ''
  return (
    <button type="button" onClick={onOpen} title="Abrir a agenda" className="card flex min-w-0 flex-col justify-center py-3 text-left transition hover:bg-white/[0.06] focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none">
      <p className="text-[24px] leading-none font-semibold tracking-tight text-white tabular-nums">{time}</p>
      <p className="mt-1.5 w-full truncate text-[11.5px] font-medium text-white/50">{date}</p>
      {next && (
        <p className="mt-0.5 w-full truncate text-[11px] font-medium text-white/70" title={next.title}>
          <span className={live ? 'text-emerald-300' : 'text-sky-300'}>{nextTime}</span> · {next.title}
        </p>
      )}
    </button>
  )
}

const MOOD_TEXT: Record<Mood, string> = {
  idle: 'Tudo tranquilo',
  working: 'Claude trabalhando',
  waiting: 'Claude precisa de você',
  done: 'Claude terminou',
  sleepy: 'Vai dormir também',
  tired: 'Perto do limite do Claude',
  limit: 'Limite acabou',
}

// Neko com o humor atual; hint = acessórios em texto (dica completa), shortHint = versão curta mostrada no card
export function MascotCard({ mood, look, hint, shortHint }: { mood: Mood; look: NekoLook; hint: string; shortHint: string }) {
  const { color } = useMoodStyle(mood)
  return (
    <section className="card flex items-center gap-2 px-3 py-3" title={[NEKO_NAME, MOODS[mood].label, hint].filter(Boolean).join(' · ')}>
      <Neko mood={mood} look={look} size={34} shadowStep={0.12} bleed title="" />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-white">
          <span className="size-1.5 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
          <span className="truncate">{MOODS[mood].label}</span>
        </p>
        <p className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-white/50">{shortHint || MOOD_TEXT[mood]}</p>
      </div>
    </section>
  )
}
