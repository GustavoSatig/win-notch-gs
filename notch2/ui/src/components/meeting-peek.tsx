import { CalendarClock, Video } from 'lucide-react'
import type { MeetingAlert } from '../lib/agenda'

const hm = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

// Reunião daqui a 10 ou 2 min: título, hora e agenda; "Entrar na call" se o evento tiver link. Clicar no resto dispensa
export function MeetingPeek({ alert, onJoin, onClose }: { alert: MeetingAlert; onJoin: (url: string) => void; onClose: () => void }) {
  const { event, minutes } = alert
  const url = event.meetingUrl
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-3 pl-4" onClick={onClose} title="Fechar">
      <span className="grid size-8 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in oklab, ${event.color} 18%, transparent)`, color: event.color }}>
        <CalendarClock size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white" title={event.title}>
          {event.title}
        </p>
        <p className="truncate text-[11.5px] text-white/55 tabular-nums">
          <span className={`font-semibold ${minutes <= 2 ? 'text-amber-300' : 'text-white/80'}`}>em {minutes} min</span> · {hm(event.start)} ·{' '}
          <span style={{ color: event.color }}>{event.calendarName}</span>
        </p>
      </div>
      {url && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onJoin(url)
            onClose()
          }}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 text-[12px] font-semibold text-emerald-200 transition hover:bg-emerald-400/30 active:scale-95"
        >
          <Video size={14} />
          Entrar na call
        </button>
      )}
    </div>
  )
}
