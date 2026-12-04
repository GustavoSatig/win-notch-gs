import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Layers, LoaderCircle, MapPin, RefreshCw, TriangleAlert, Video } from 'lucide-react'
import { useClock } from '../hooks/use-clock'
import type { AgendaActions, AgendaBetween } from '../hooks/use-agenda'
import { dayKey } from '../lib/ical'
import { fetchedLabel, type AgendaEvent, type AgendaState } from '../lib/agenda'
import { holidayOf } from '../lib/holidays'
import { AgendaForm, AgendaList, ErrorLine } from './agenda-manager'

interface CalendarViewProps {
  agenda: AgendaState | null
  between: AgendaBetween
  actions: AgendaActions
  onBack: () => void
  /** digitando o nome de uma agenda: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
}

// Lado direito: eventos do dia | lista das agendas | adicionar | editar uma
type Side = { kind: 'day' } | { kind: 'list' } | { kind: 'add' } | { kind: 'edit'; id: string }

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const DAY_MS = 86_400_000
const MAX_DOTS = 8

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const hm = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

// Evento encosta no dia (os de dia inteiro terminam à meia-noite do dia seguinte)
const touchesDay = (e: AgendaEvent, day: Date) => {
  const a = day.getTime()
  const b = a + DAY_MS
  const s = e.start.getTime()
  const end = e.end.getTime()
  return s < b && (end > a || (end === s && s >= a))
}

// Tela "Agenda": mês à esquerda (feriados em vermelho, um pontinho por agenda com evento no dia), eventos do dia à direita
export function CalendarView({ agenda, between, actions, onBack, onTyping }: CalendarViewProps) {
  const now = useClock()
  const today = startOfDay(now)
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selected, setSelected] = useState(today)
  const [side, setSide] = useState<Side>({ kind: 'day' })
  const toDay = useCallback(() => setSide({ kind: 'day' }), [])
  const toList = useCallback(() => setSide({ kind: 'list' }), [])

  useEffect(() => actions.request(), [actions])

  // Grade de 6 semanas começando no domingo
  const gridStart = useMemo(() => addDays(month, -month.getDay()), [month])
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)), [gridStart])
  const monthEvents = useMemo(() => between(gridStart, addDays(gridStart, 42)), [between, gridStart])
  const selectedEvents = useMemo(() => {
    const inGrid = selected >= gridStart && selected < addDays(gridStart, 42)
    const list = inGrid ? monthEvents : between(selected, addDays(selected, 1))
    return list.filter((e) => touchesDay(e, selected))
  }, [between, monthEvents, gridStart, selected])

  const goMonth = (delta: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))
  const goToday = () => {
    setMonth(new Date(today.getFullYear(), today.getMonth(), 1))
    setSelected(today)
  }
  const pick = (d: Date) => {
    setSelected(d)
    setSide({ kind: 'day' })
    if (d.getMonth() !== month.getMonth()) setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
  }

  const monthLabel = capitalize(month.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }))
  const isCurrentMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth()
  const calendars = agenda?.calendars ?? []
  const editing = side.kind === 'edit' ? calendars.find((c) => c.id === side.id) : undefined

  let content: ReactNode
  if (!agenda) {
    content = (
      <p className="flex items-center gap-2 px-1 text-[11.5px] text-white/40">
        <LoaderCircle size={13} className="animate-spin" /> Lendo…
      </p>
    )
  } else if (!calendars.length || side.kind === 'add') {
    content = <AgendaForm key="add" agenda={agenda} actions={actions} onTyping={onTyping} onBack={calendars.length ? toList : undefined} onDone={toDay} />
  } else if (editing) {
    content = <AgendaForm key={editing.id} agenda={agenda} calendar={editing} actions={actions} onTyping={onTyping} onBack={toList} onDone={toList} />
  } else if (side.kind === 'list' || side.kind === 'edit') {
    content = <AgendaList agenda={agenda} now={now} onBack={toDay} onAdd={() => setSide({ kind: 'add' })} onEdit={(id) => setSide({ kind: 'edit', id })} />
  } else {
    content = <DayEvents day={selected} today={today} now={now} events={selectedEvents} agenda={agenda} onJoinCall={actions.joinCall} />
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Agenda
        </button>
        <IconButton title="Mês anterior" onClick={() => goMonth(-1)}>
          <ChevronLeft size={14} />
        </IconButton>
        <span className="w-[118px] text-center text-[12px] font-semibold text-white/85 tabular-nums">{monthLabel}</span>
        <IconButton title="Próximo mês" onClick={() => goMonth(1)}>
          <ChevronRight size={14} />
        </IconButton>
        {!(isCurrentMonth && dayKey(selected) === dayKey(today)) && (
          <button
            type="button"
            onClick={goToday}
            className="ml-1 h-6 rounded-full bg-white/[0.07] px-2.5 text-[11px] font-semibold text-white/70 transition hover:bg-white/15 hover:text-white"
          >
            Hoje
          </button>
        )}
        <span className="flex-1" />
        {agenda && calendars.length > 0 && (
          <>
            <SyncStatus agenda={agenda} now={now} onOpen={toList} />
            <IconButton title="Atualizar agora" onClick={actions.refresh}>
              <RefreshCw size={12.5} className={calendars.some((c) => c.loading) ? 'animate-spin' : ''} />
            </IconButton>
            <button
              type="button"
              onClick={() => setSide(side.kind === 'day' ? { kind: 'list' } : { kind: 'day' })}
              title="Agendas conectadas: adicionar, renomear, trocar cor, desconectar"
              className={`flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition ${
                side.kind === 'day' ? 'bg-white/[0.07] text-white/70 hover:bg-white/15 hover:text-white' : 'bg-white/[0.16] text-white'
              }`}
            >
              <Layers size={12} />
              Agendas
              <span className="text-white/40 tabular-nums">{calendars.length}</span>
            </button>
          </>
        )}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[1.15fr_1fr] gap-3">
        <section className="card flex min-h-0 min-w-0 flex-col px-3 py-2.5">
          <div className="grid grid-cols-7 pb-0.5">
            {WEEKDAYS.map((w, i) => (
              <span key={i} className={`text-center text-[10px] font-semibold ${i === 0 ? 'text-rose-300/50' : 'text-white/30'}`}>
                {w}
              </span>
            ))}
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
            {days.map((d) => {
              const key = dayKey(d)
              const holiday = holidayOf(d)
              // Uma cor por agenda com evento no dia (na ordem das agendas)
              const colors = [...new Set(monthEvents.filter((e) => touchesDay(e, d)).map((e) => e.color))].slice(0, MAX_DOTS)
              const outside = d.getMonth() !== month.getMonth()
              const isToday = key === dayKey(today)
              const isSelected = key === dayKey(selected)
              const red = Boolean(holiday) || d.getDay() === 0
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => pick(d)}
                  title={holiday}
                  className={`flex flex-col items-center justify-center gap-[3px] rounded-lg transition ${isSelected && !isToday ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]'}`}
                >
                  <span
                    className={`grid size-[21px] place-items-center rounded-full text-[11.5px] font-semibold tabular-nums ${
                      isToday ? 'bg-white text-black' : outside ? (red ? 'text-rose-300/30' : 'text-white/20') : red ? 'text-rose-300' : 'text-white/80'
                    }`}
                  >
                    {d.getDate()}
                  </span>
                  <span className="flex h-[3px] gap-[2px]">
                    {colors.map((color) => (
                      <span key={color} className="size-[3px] rounded-full" style={{ background: color, opacity: outside ? 0.3 : 1 }} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="card flex min-h-0 min-w-0 flex-col py-3">{content}</section>
      </div>
    </div>
  )
}

function IconButton({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="grid size-6 place-items-center rounded-full text-white/55 transition hover:bg-white/10 hover:text-white"
    >
      {children}
    </button>
  )
}

// Resumo do topo: "Atualizando…", "1 agenda com erro" ou a cópia mais velha ("Atualizada há 3 min"); clicar abre a lista
function SyncStatus({ agenda, now, onOpen }: { agenda: AgendaState; now: Date; onOpen: () => void }) {
  const { calendars } = agenda
  const failed = calendars.filter((c) => c.error).length
  const oldest = calendars.map((c) => c.fetchedAt).reduce<string | null>((a, b) => (!b ? a : !a || b < a ? b : a), null)
  const label = calendars.some((c) => c.loading)
    ? 'Atualizando…'
    : failed
      ? `${failed} ${failed === 1 ? 'agenda' : 'agendas'} com erro`
      : (fetchedLabel(oldest, now) ?? 'Sem cópia')
  return (
    <button
      type="button"
      onClick={onOpen}
      title="Ver o status de cada agenda"
      className={`mr-0.5 flex h-6 items-center gap-1 rounded-full px-1.5 text-[10.5px] transition hover:bg-white/10 ${failed ? 'text-amber-200/85' : 'text-white/35 hover:text-white/60'}`}
    >
      {failed > 0 && <TriangleAlert size={11} />}
      {label}
    </button>
  )
}

function DayEvents({
  day,
  today,
  now,
  events,
  agenda,
  onJoinCall,
}: {
  day: Date
  today: Date
  now: Date
  events: AgendaEvent[]
  agenda: AgendaState
  onJoinCall: (url: string) => void
}) {
  const holiday = holidayOf(day)
  const diff = Math.round((day.getTime() - today.getTime()) / DAY_MS)
  const relative = diff === 0 ? 'Hoje' : diff === 1 ? 'Amanhã' : diff === -1 ? 'Ontem' : capitalize(day.toLocaleDateString('pt-BR', { weekday: 'long' }))
  const date = day.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
  const broken = agenda.calendars.filter((c) => c.error === 'format' || (c.error === 'download' && !c.ics))

  return (
    <>
      <p className="mb-1 flex items-baseline gap-1.5 px-1">
        <span className="text-[12.5px] font-semibold text-white">{relative}</span>
        <span className="truncate text-[11px] text-white/40">{date}</span>
      </p>
      {holiday && <p className="mb-1 px-1 text-[11px] font-medium text-rose-300">{holiday}</p>}
      {broken.length > 0 && <ErrorLine text={`Sem eventos de: ${broken.map((c) => c.name).join(', ')} (veja em Agendas).`} />}
      <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
        {events.length === 0 ? (
          <p className="px-1 pt-0.5 text-[11.5px] text-white/35">Nada marcado.</p>
        ) : (
          events.map((e, i) => {
            const past = e.end.getTime() <= now.getTime() && !(e.allDay && dayKey(day) === dayKey(today))
            const live = !e.allDay && e.start <= now && e.end > now
            const call = e.meetingUrl && !past ? e.meetingUrl : null
            return (
              <div key={`${e.calendarId}-${e.uid}-${e.start.getTime()}-${i}`} className={`flex items-center gap-2.5 rounded-xl px-1.5 py-[5px] ${past ? 'opacity-45' : ''}`}>
                <span className="w-[3px] shrink-0 self-stretch rounded-full" style={{ background: e.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium text-white/90" title={e.title}>
                    {e.title}
                  </span>
                  <span className="flex items-center gap-1.5 text-[10.5px] text-white/45 tabular-nums">
                    <span className="shrink-0">{e.allDay ? 'Dia inteiro' : spanLabel(e, day)}</span>
                    {live && <span className="shrink-0 font-semibold text-emerald-300">agora</span>}
                    <span className="shrink-0 truncate font-medium" style={{ color: e.color }}>
                      {e.calendarName}
                    </span>
                    {e.location && !call && (
                      <span className="flex min-w-0 items-center gap-0.5 truncate" title={e.location}>
                        <MapPin size={10} className="shrink-0" />
                        <span className="truncate">{e.location}</span>
                      </span>
                    )}
                  </span>
                </span>
                {call && (
                  <button
                    type="button"
                    title="Entrar na call"
                    onClick={() => onJoinCall(call)}
                    className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-emerald-200 transition hover:bg-emerald-400/25"
                  >
                    <Video size={12.5} />
                  </button>
                )}
              </div>
            )
          })
        )}
      </div>
    </>
  )
}

// "14:00 – 15:00"; evento que atravessa dias mostra de onde vem / até quando vai
function spanLabel(e: AgendaEvent, day: Date) {
  const startsToday = dayKey(e.start) === dayKey(day)
  const endsToday = e.end.getTime() <= day.getTime() + DAY_MS
  const from = startsToday ? hm(e.start) : '…'
  const to = endsToday ? hm(e.end) : '…'
  return e.end.getTime() === e.start.getTime() ? from : `${from} – ${to}`
}
