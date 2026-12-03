import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, ClipboardPaste, LoaderCircle, MapPin, RefreshCw, TriangleAlert, Unlink } from 'lucide-react'
import { useClock } from '../hooks/use-clock'
import type { AgendaActions, AgendaBetween } from '../hooks/use-agenda'
import { dayKey, type AgendaState, type CalendarEvent } from '../lib/ical'
import { holidayOf } from '../lib/holidays'

interface CalendarViewProps {
  agenda: AgendaState | null
  between: AgendaBetween
  actions: AgendaActions
  onBack: () => void
}

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const DAY_MS = 86_400_000
const CONFIRM_MS = 3000 // "Remover?" volta ao normal se não confirmar

const ERRORS = {
  invalid: 'O que está copiado não é um link iCal. Copie o “Endereço secreto no formato iCal”.',
  download: 'Não deu para baixar a agenda (sem internet ou link desativado). Mostrando a última cópia.',
  format: 'O link não devolveu uma agenda iCal.',
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const hm = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

// Evento encosta no dia (os de dia inteiro terminam à meia-noite do dia seguinte)
const touchesDay = (e: CalendarEvent, day: Date) => {
  const a = day.getTime()
  const b = a + DAY_MS
  const s = e.start.getTime()
  const end = e.end.getTime()
  return s < b && (end > a || (end === s && s >= a))
}

// Tela "Agenda": mês à esquerda (feriados em vermelho, pontinho nos dias com evento), eventos do dia à direita
export function CalendarView({ agenda, between, actions, onBack }: CalendarViewProps) {
  const now = useClock()
  const today = startOfDay(now)
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selected, setSelected] = useState(today)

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
    if (d.getMonth() !== month.getMonth()) setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
  }

  const monthLabel = capitalize(month.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }))
  const isCurrentMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth()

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
        {agenda?.configured && <SyncStatus agenda={agenda} now={now} actions={actions} />}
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
              const count = monthEvents.filter((e) => touchesDay(e, d)).length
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
                    {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                      <span key={i} className={`size-[3px] rounded-full ${outside ? 'bg-sky-300/30' : 'bg-sky-300'}`} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="card flex min-h-0 min-w-0 flex-col py-3">
          {!agenda ? (
            <p className="flex items-center gap-2 px-1 text-[11.5px] text-white/40">
              <LoaderCircle size={13} className="animate-spin" /> Lendo…
            </p>
          ) : !agenda.configured ? (
            <Setup agenda={agenda} onPaste={actions.paste} />
          ) : (
            <DayEvents day={selected} today={today} now={now} events={selectedEvents} error={agenda.error} />
          )}
        </section>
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

// "atualizado há 3 min" + atualizar + desconectar (com confirmação)
function SyncStatus({ agenda, now, actions }: { agenda: AgendaState; now: Date; actions: AgendaActions }) {
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    if (!confirm) return
    const timer = window.setTimeout(() => setConfirm(false), CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [confirm])

  const minutes = agenda.fetchedAt ? Math.max(0, Math.round((now.getTime() - new Date(agenda.fetchedAt).getTime()) / 60_000)) : null
  const label = agenda.loading
    ? 'Atualizando…'
    : minutes === null
      ? 'Sem cópia'
      : minutes < 1
        ? 'Atualizada agora'
        : minutes < 60
          ? `Atualizada há ${minutes} min`
          : `Atualizada há ${Math.round(minutes / 60)} h`

  return (
    <>
      <span className={`mr-1 text-[10.5px] ${agenda.error === 'download' ? 'text-amber-200/80' : 'text-white/35'}`}>{label}</span>
      <IconButton title="Atualizar agora" onClick={actions.refresh}>
        <RefreshCw size={12.5} className={agenda.loading ? 'animate-spin' : ''} />
      </IconButton>
      {confirm ? (
        <button
          type="button"
          onClick={() => {
            setConfirm(false)
            actions.remove()
          }}
          className="h-6 rounded-full bg-rose-500/20 px-2.5 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/30"
        >
          Desconectar?
        </button>
      ) : (
        <IconButton title="Desconectar a agenda (apaga o link deste note)" onClick={() => setConfirm(true)}>
          <Unlink size={12.5} />
        </IconButton>
      )}
    </>
  )
}

// Sem link: passo a passo para pegar o endereço secreto no Google Agenda
function Setup({ agenda, onPaste }: { agenda: AgendaState; onPaste: () => void }) {
  return (
    <div className="notch-scroll -mr-1.5 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1.5">
      <p className="px-1 text-[12.5px] font-semibold text-white">Conectar o Google Agenda</p>
      <ol className="flex list-decimal flex-col gap-0.5 pr-1 pl-5 text-[11px] leading-snug text-white/55">
        <li>No Google Agenda (no computador): engrenagem → Configurações → clique na sua agenda, à esquerda.</li>
        <li>Em “Integrar agenda”, copie o “Endereço secreto no formato iCal”.</li>
        <li>Volte aqui e clique em Colar link.</li>
      </ol>
      <div className="flex items-center gap-2 px-1">
        <button
          type="button"
          onClick={onPaste}
          className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95"
        >
          <ClipboardPaste size={13} />
          Colar link
        </button>
        <span className="text-[10.5px] leading-tight text-white/30">Só leitura. O link fica só neste note.</span>
      </div>
      {agenda.error && <ErrorLine text={ERRORS[agenda.error]} />}
    </div>
  )
}

function ErrorLine({ text }: { text: string }) {
  return (
    <p className="flex gap-1.5 px-1 text-[10.5px] leading-snug text-amber-200/90">
      <TriangleAlert size={11} className="mt-px shrink-0" />
      {text}
    </p>
  )
}

function DayEvents({ day, today, now, events, error }: { day: Date; today: Date; now: Date; events: CalendarEvent[]; error: AgendaState['error'] }) {
  const holiday = holidayOf(day)
  const diff = Math.round((day.getTime() - today.getTime()) / DAY_MS)
  const relative = diff === 0 ? 'Hoje' : diff === 1 ? 'Amanhã' : diff === -1 ? 'Ontem' : capitalize(day.toLocaleDateString('pt-BR', { weekday: 'long' }))
  const date = day.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })

  return (
    <>
      <p className="mb-1 flex items-baseline gap-1.5 px-1">
        <span className="text-[12.5px] font-semibold text-white">{relative}</span>
        <span className="truncate text-[11px] text-white/40">{date}</span>
      </p>
      {holiday && <p className="mb-1 px-1 text-[11px] font-medium text-rose-300">{holiday}</p>}
      {error && error !== 'download' && <ErrorLine text={ERRORS[error]} />}
      <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
        {events.length === 0 ? (
          <p className="px-1 pt-0.5 text-[11.5px] text-white/35">Nada marcado.</p>
        ) : (
          events.map((e, i) => {
            const past = e.end.getTime() <= now.getTime() && !(e.allDay && dayKey(day) === dayKey(today))
            const live = !e.allDay && e.start <= now && e.end > now
            return (
              <div key={`${e.uid}-${e.start.getTime()}-${i}`} className={`flex gap-2.5 rounded-xl px-1.5 py-[5px] ${past ? 'opacity-45' : ''}`}>
                <span className={`mt-[3px] w-[3px] shrink-0 self-stretch rounded-full ${live ? 'bg-emerald-400' : 'bg-sky-300/80'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium text-white/90" title={e.title}>
                    {e.title}
                  </span>
                  <span className="flex items-center gap-1.5 text-[10.5px] text-white/45 tabular-nums">
                    {e.allDay ? 'Dia inteiro' : spanLabel(e, day)}
                    {live && <span className="font-semibold text-emerald-300">agora</span>}
                    {e.location && (
                      <span className="flex min-w-0 items-center gap-0.5 truncate" title={e.location}>
                        <MapPin size={10} className="shrink-0" />
                        <span className="truncate">{e.location}</span>
                      </span>
                    )}
                  </span>
                </span>
              </div>
            )
          })
        )}
      </div>
    </>
  )
}

// "14:00 – 15:00"; evento que atravessa dias mostra de onde vem / até quando vai
function spanLabel(e: CalendarEvent, day: Date) {
  const startsToday = dayKey(e.start) === dayKey(day)
  const endsToday = e.end.getTime() <= day.getTime() + DAY_MS
  const from = startsToday ? hm(e.start) : '…'
  const to = endsToday ? hm(e.end) : '…'
  return e.end.getTime() === e.start.getTime() ? from : `${from} – ${to}`
}
