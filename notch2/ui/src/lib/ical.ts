// Leitor de iCal (.ics) para a agenda do notch: eventos, repetições (RRULE), exceções (EXDATE) e ocorrências editadas
// (RECURRENCE-ID). Cobre o que Google Agenda e Outlook geram no uso comum; regras raras (BYSETPOS, BYWEEKNO...) são ignoradas.
import { findMeetingUrl } from './meeting'

export interface CalendarEvent {
  uid: string
  title: string
  location: string
  start: Date
  end: Date
  allDay: boolean
  /** link de reunião (Meet, Teams, Zoom) achado no evento */
  meetingUrl: string | null
}

interface RawEvent extends CalendarEvent {
  rrule?: Record<string, string>
  exdates: number[]
  /** ocorrência editada de um evento que se repete: início original */
  recurrenceId?: number
  cancelled: boolean
}

const MAX_STEPS = 5000 // proteção contra regra que nunca acaba
const DAY_MS = 86_400_000
const WEEKDAYS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }

// Fusos com nome do Windows (o Outlook manda TZID assim) -> nome IANA
const WINDOWS_ZONES: Record<string, string> = {
  'E. South America Standard Time': 'America/Sao_Paulo',
  'SA Eastern Standard Time': 'America/Fortaleza',
  'Bahia Standard Time': 'America/Bahia',
  'Tocantins Standard Time': 'America/Araguaina',
  'Central Brazilian Standard Time': 'America/Cuiaba',
  'SA Western Standard Time': 'America/Manaus',
  'SA Pacific Standard Time': 'America/Bogota',
  'Argentina Standard Time': 'America/Argentina/Buenos_Aires',
  'Pacific SA Standard Time': 'America/Santiago',
  'Montevideo Standard Time': 'America/Montevideo',
  'Paraguay Standard Time': 'America/Asuncion',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles',
  'Central Standard Time (Mexico)': 'America/Mexico_City',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'GTB Standard Time': 'Europe/Bucharest',
  'FLE Standard Time': 'Europe/Kiev',
  'Russian Standard Time': 'Europe/Moscow',
  'India Standard Time': 'Asia/Kolkata',
  'China Standard Time': 'Asia/Shanghai',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  UTC: 'UTC',
  'Coordinated Universal Time': 'UTC',
}

const unescape = (text: string) => text.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim()

// Diferença (ms) entre o horário de um fuso e o UTC num instante
const zoneFormats = new Map<string, Intl.DateTimeFormat>()
function zoneOffset(t: number, zone: string) {
  let f = zoneFormats.get(zone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    zoneFormats.set(zone, f)
  }
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t
}

// Horário "de parede" de um fuso -> instante
function fromZone(y: number, mo: number, d: number, h: number, mi: number, s: number, zone: string) {
  const wall = Date.UTC(y, mo, d, h, mi, s)
  try {
    let t = wall - zoneOffset(wall, zone)
    t = wall - zoneOffset(t, zone)
    return new Date(t)
  } catch {
    return new Date(y, mo, d, h, mi, s) // fuso desconhecido: horário local
  }
}

// "20261203", "20261203T140000", "20261203T170000Z" (+ TZID) -> data
function parseDate(value: string, params: Record<string, string>): { date: Date; allDay: boolean } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim())
  if (!m) return null
  const [, y, mo, d, h, mi, s, z] = m
  if (h === undefined) return { date: new Date(+y, +mo - 1, +d), allDay: true }
  if (z) return { date: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)), allDay: false }
  if (params.TZID) {
    const zone = params.TZID.replace(/^"|"$/g, '')
    return { date: fromZone(+y, +mo - 1, +d, +h, +mi, +s, WINDOWS_ZONES[zone] ?? zone), allDay: false }
  }
  return { date: new Date(+y, +mo - 1, +d, +h, +mi, +s), allDay: false }
}

// "PT1H30M", "P1D", "P2W" -> ms
function parseDuration(value: string) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim())
  if (!m) return 0
  const [, sign, w, d, h, mi, s] = m
  const ms = ((+(w ?? 0) * 7 + +(d ?? 0)) * 24 * 3600 + +(h ?? 0) * 3600 + +(mi ?? 0) * 60 + +(s ?? 0)) * 1000
  return sign === '-' ? -ms : ms
}

export function parseIcs(text: string): RawEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)
  const events: RawEvent[] = []
  let cur: Record<string, { value: string; params: Record<string, string> }[]> | null = null

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      cur = {}
      continue
    }
    if (line === 'END:VEVENT') {
      if (cur) {
        const ev = toEvent(cur)
        if (ev) events.push(ev)
      }
      cur = null
      continue
    }
    if (!cur) continue
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const [name, ...rawParams] = line.slice(0, colon).split(';')
    const params: Record<string, string> = {}
    for (const p of rawParams) {
      const eq = p.indexOf('=')
      if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1)
    }
    const key = name.toUpperCase()
    ;(cur[key] ??= []).push({ value: line.slice(colon + 1), params })
  }
  return events
}

function toEvent(props: Record<string, { value: string; params: Record<string, string> }[]>): RawEvent | null {
  const first = (k: string) => props[k]?.[0]
  const dtstart = first('DTSTART')
  if (!dtstart) return null
  const start = parseDate(dtstart.value, dtstart.params)
  if (!start) return null
  const dtend = first('DTEND')
  const endParsed = dtend ? parseDate(dtend.value, dtend.params) : null
  const duration = first('DURATION')
  const end = endParsed
    ? endParsed.date
    : new Date(start.date.getTime() + (duration ? parseDuration(duration.value) : start.allDay ? DAY_MS : 0))

  const rruleText = first('RRULE')?.value
  const rrule = rruleText ? Object.fromEntries(rruleText.split(';').map((kv) => kv.split('=') as [string, string])) : undefined
  const exdates = (props.EXDATE ?? []).flatMap((x) =>
    x.value.split(',').flatMap((v) => {
      const d = parseDate(v, x.params)
      return d ? [d.date.getTime()] : []
    }),
  )
  const rid = first('RECURRENCE-ID')
  const recurrence = rid ? parseDate(rid.value, rid.params) : null
  const location = unescape(first('LOCATION')?.value ?? '')
  // Link da reunião: campos próprios do Google e do Teams, depois local, URL e descrição
  const meetingUrl = findMeetingUrl([
    first('X-GOOGLE-CONFERENCE')?.value,
    first('X-MICROSOFT-SKYPETEAMSMEETINGURL')?.value,
    location,
    first('URL')?.value,
    unescape(first('DESCRIPTION')?.value ?? ''),
  ])

  return {
    uid: first('UID')?.value ?? '',
    title: unescape(first('SUMMARY')?.value ?? '') || '(sem título)',
    location,
    meetingUrl,
    start: start.date,
    end,
    allDay: start.allDay,
    rrule,
    exdates,
    recurrenceId: recurrence?.date.getTime(),
    cancelled: first('STATUS')?.value.toUpperCase() === 'CANCELLED',
  }
}

// Mesmo horário de parede em outro dia (mantém a hora mesmo se o fuso mudar)
const withDay = (base: Date, y: number, mo: number, d: number) => new Date(y, mo, d, base.getHours(), base.getMinutes(), base.getSeconds())

// Dia do mês da n-ésima ocorrência de um dia da semana (n negativo = do fim); null se não existe
function nthWeekday(y: number, mo: number, weekday: number, n: number) {
  if (n > 0) {
    const first = new Date(y, mo, 1).getDay()
    const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7
    return day <= new Date(y, mo + 1, 0).getDate() ? day : null
  }
  const lastDay = new Date(y, mo + 1, 0).getDate()
  const last = new Date(y, mo, lastDay).getDay()
  const day = lastDay - ((last - weekday + 7) % 7) + (n + 1) * 7
  return day >= 1 ? day : null
}

// Inícios das ocorrências de uma regra (em ordem), até "to" ou até o COUNT/UNTIL acabar
function* ruleStarts(ev: RawEvent, from: number): Generator<Date> {
  const r = ev.rrule!
  const freq = r.FREQ
  const interval = Math.max(1, Number(r.INTERVAL) || 1)
  const until = r.UNTIL ? parseDate(r.UNTIL, {})?.date.getTime() : undefined
  const count = r.COUNT ? Number(r.COUNT) : undefined
  const byDay = r.BYDAY ? r.BYDAY.split(',').map((x) => ({ n: Number(x.slice(0, -2)) || 0, wd: WEEKDAYS[x.slice(-2)] })) : []
  const byMonthDay = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : []
  const byMonth = r.BYMONTH ? r.BYMONTH.split(',').map((x) => Number(x) - 1) : []
  const s = ev.start
  let emitted = 0
  // Diária/semanal sem COUNT: pula direto para perto do intervalo pedido (evento antigo não gasta os passos)
  const period = freq === 'DAILY' ? interval * DAY_MS : freq === 'WEEKLY' ? interval * 7 * DAY_MS : 0
  const firstStep = period && count === undefined ? Math.max(0, Math.floor((from - s.getTime()) / period) - 1) : 0

  const emit = function* (d: Date) {
    if (d < s) return
    if (until !== undefined && d.getTime() > until) return
    emitted++
    yield d
  }
  const done = () => (count !== undefined && emitted >= count) || false

  for (let step = firstStep; step < firstStep + MAX_STEPS && !done(); step++) {
    let batch: Date[]
    if (freq === 'DAILY') {
      batch = [withDay(s, s.getFullYear(), s.getMonth(), s.getDate() + step * interval)]
    } else if (freq === 'WEEKLY') {
      // semana que começa no domingo da semana do início
      const weekStart = new Date(s.getFullYear(), s.getMonth(), s.getDate() - s.getDay() + step * 7 * interval)
      const days = byDay.length ? byDay.map((b) => b.wd).sort((a, b) => a - b) : [s.getDay()]
      batch = days.map((wd) => withDay(s, weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + wd))
    } else if (freq === 'MONTHLY') {
      const y = s.getFullYear()
      const mo = s.getMonth() + step * interval
      if (byDay.length) {
        batch = byDay.flatMap((b) => {
          if (b.n) {
            const d = nthWeekday(y, mo, b.wd, b.n)
            return d ? [withDay(s, y, mo, d)] : []
          }
          const all: Date[] = []
          const last = new Date(y, mo + 1, 0).getDate()
          for (let d = 1; d <= last; d++) if (new Date(y, mo, d).getDay() === b.wd) all.push(withDay(s, y, mo, d))
          return all
        })
      } else {
        const days = byMonthDay.length ? byMonthDay : [s.getDate()]
        const last = new Date(y, mo + 1, 0).getDate()
        batch = days.flatMap((d) => {
          const day = d < 0 ? last + d + 1 : d
          return day >= 1 && day <= last ? [withDay(s, y, mo, day)] : [] // dia 31 em mês de 30: pula
        })
      }
      batch.sort((a, b) => a.getTime() - b.getTime())
    } else if (freq === 'YEARLY') {
      const y = s.getFullYear() + step * interval
      const months = byMonth.length ? byMonth : [s.getMonth()]
      batch = months.flatMap((mo) => {
        if (byDay.length && byDay[0].n) {
          const d = nthWeekday(y, mo, byDay[0].wd, byDay[0].n)
          return d ? [withDay(s, y, mo, d)] : []
        }
        const day = byMonthDay[0] ?? s.getDate()
        return day <= new Date(y, mo + 1, 0).getDate() ? [withDay(s, y, mo, day)] : [] // 29/02 só em ano bissexto
      })
    } else {
      yield* emit(s)
      return
    }
    for (const d of batch) {
      if (done()) return
      if (until !== undefined && d.getTime() > until) return
      yield* emit(d)
    }
  }
}

/** Ocorrências que encostam no intervalo [from, to), em ordem de início */
export function occurrences(events: RawEvent[], from: Date, to: Date): CalendarEvent[] {
  const out: CalendarEvent[] = []
  const overrides = new Map<string, RawEvent>()
  for (const ev of events) if (ev.recurrenceId !== undefined) overrides.set(`${ev.uid}|${ev.recurrenceId}`, ev)
  const a = from.getTime()
  const b = to.getTime()
  const push = (ev: RawEvent, start: Date, end: Date) => {
    if (ev.cancelled) return
    if (start.getTime() < b && (end.getTime() > a || (end.getTime() === start.getTime() && start.getTime() >= a))) {
      out.push({ uid: ev.uid, title: ev.title, location: ev.location, meetingUrl: ev.meetingUrl, start, end, allDay: ev.allDay })
    }
  }

  for (const ev of events) {
    if (ev.recurrenceId !== undefined) {
      push(ev, ev.start, ev.end) // ocorrência editada: vale como evento solto
      continue
    }
    const length = ev.end.getTime() - ev.start.getTime()
    if (!ev.rrule) {
      push(ev, ev.start, ev.end)
      continue
    }
    const skip = new Set(ev.exdates)
    for (const start of ruleStarts(ev, a)) {
      if (start.getTime() >= b) break
      if (skip.has(start.getTime()) || overrides.has(`${ev.uid}|${start.getTime()}`)) continue
      push(ev, start, new Date(start.getTime() + length))
    }
  }
  // por dia; no mesmo dia, os de dia inteiro primeiro
  return out.sort((x, y) => dayKey(x.start).localeCompare(dayKey(y.start)) || Number(y.allDay) - Number(x.allDay) || x.start.getTime() - y.start.getTime())
}

/** Chave do dia (para agrupar): "2026-12-03" */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Próximo evento com horário de hoje que ainda não terminou (para o relógio da aba Agora) */
export function nextToday<T extends CalendarEvent>(between: (from: Date, to: Date) => T[], now: Date) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return between(today, tomorrow).find((e) => !e.allDay && e.end > now && dayKey(e.start) === dayKey(today)) ?? null
}
