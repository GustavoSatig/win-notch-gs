// Várias agendas (Google, Outlook, iCloud...) juntas: estado que o host manda (sem os links), cores e mescla dos eventos
import { dayKey, occurrences, type CalendarEvent, type parseIcs } from './ical'

/** Cores da paleta fixa (legíveis no fundo escuro do notch) */
export const AGENDA_COLORS = {
  sky: '#7DD3FC',
  violet: '#C4B5FD',
  emerald: '#6EE7B7',
  amber: '#FCD34D',
  rose: '#FDA4AF',
  orange: '#FDBA74',
  teal: '#5EEAD4',
  fuchsia: '#F0ABFC',
} as const
export type AgendaColor = keyof typeof AGENDA_COLORS
export const COLOR_IDS = Object.keys(AGENDA_COLORS) as AgendaColor[]
export const colorOf = (color: string) => AGENDA_COLORS[color as AgendaColor] ?? AGENDA_COLORS.sky

/** invalid: o copiado não é link | duplicate: já conectada | full: chegou no máximo | download: não baixou | format: não é iCal */
export type AgendaError = 'invalid' | 'duplicate' | 'full' | 'download' | 'format'

export interface AgendaCalendar {
  id: string
  name: string
  color: AgendaColor
  /** última cópia baixada (null = ainda não baixou) */
  ics: string | null
  fetchedAt: string | null
  loading: boolean
  error: 'download' | 'format' | null
}

export interface AgendaState {
  calendars: AgendaCalendar[]
  /** testando o link de uma agenda nova */
  adding: boolean
  /** resultado da última tentativa de adicionar (seq = o número que a interface mandou) */
  addResult: { seq: number; error: AgendaError | null } | null
  max: number
}

/** Evento com a agenda de onde veio */
export interface AgendaEvent extends CalendarEvent {
  calendarId: string
  calendarName: string
  color: string
}

export interface ParsedCalendar {
  calendar: AgendaCalendar
  events: ReturnType<typeof parseIcs>
}

/** Ocorrências de todas as agendas em [from, to); o mesmo evento (UID e início) em duas agendas aparece uma vez, na primeira */
export function mergeOccurrences(list: ParsedCalendar[], from: Date, to: Date): AgendaEvent[] {
  const seen = new Set<string>()
  const out: AgendaEvent[] = []
  for (const { calendar, events } of list) {
    for (const e of occurrences(events, from, to)) {
      const key = e.uid ? `${e.uid}|${e.start.getTime()}` : ''
      if (key && seen.has(key)) continue
      if (key) seen.add(key)
      out.push({ ...e, calendarId: calendar.id, calendarName: calendar.name, color: colorOf(calendar.color) })
    }
  }
  return out.sort((x, y) => dayKey(x.start).localeCompare(dayKey(y.start)) || Number(y.allDay) - Number(x.allDay) || x.start.getTime() - y.start.getTime())
}

/** "Atualizada há 3 min" (ou null sem cópia) */
export function fetchedLabel(fetchedAt: string | null, now: Date) {
  if (!fetchedAt) return null
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(fetchedAt).getTime()) / 60_000))
  return minutes < 1 ? 'Atualizada agora' : minutes < 60 ? `Atualizada há ${minutes} min` : `Atualizada há ${Math.round(minutes / 60)} h`
}

// ---------- Alertas de reunião ----------
/** Minutos antes do início em que avisa (do maior para o menor) */
export const ALERT_MINUTES = [10, 2] as const

export interface MeetingAlert {
  /** evento + início + minutos (cada um avisa uma vez) */
  key: string
  event: AgendaEvent
  minutes: number
}

/**
 * Avisos que vencem agora: para cada evento com hora que ainda não começou, o menor limite já alcançado
 * (aberto 5 min antes: só o de 10; com 1 min: só o de 2). Os que já estão em "done" ficam de fora.
 */
export function dueAlerts(events: AgendaEvent[], now: Date, done: ReadonlySet<string>): MeetingAlert[] {
  const out: MeetingAlert[] = []
  for (const event of events) {
    if (event.allDay) continue
    const left = (event.start.getTime() - now.getTime()) / 60_000
    if (left <= 0) continue
    const minutes = [...ALERT_MINUTES].reverse().find((m) => left <= m)
    if (minutes === undefined) continue
    const key = `${event.uid || event.title}|${event.start.getTime()}|${minutes}`
    if (!done.has(key)) out.push({ key, event, minutes })
  }
  return out
}
