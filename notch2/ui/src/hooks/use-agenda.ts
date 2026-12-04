import { useCallback, useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { parseIcs } from '../lib/ical'
import { mergeOccurrences, type AgendaColor, type AgendaState, type ParsedCalendar } from '../lib/agenda'

type Parsed = { ics: string; events: ParsedCalendar['events'] }

// Lê o iCal de uma agenda (erro de leitura = sem eventos)
function parseSafe(ics: string): ParsedCalendar['events'] {
  try {
    return ics ? parseIcs(ics) : []
  } catch {
    return []
  }
}

// Agendas (iCal): o host manda as cópias ao iniciar e a cada download (15 em 15 min); os links ficam só no host
export function useAgenda() {
  const [state, setState] = useState<AgendaState | null>(null)
  const [cache, setCache] = useState<ReadonlyMap<string, Parsed>>(new Map())

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'agenda') return
        setState({ calendars: message.calendars, adding: message.adding, addResult: message.addResult, max: message.max })
        // Lê de novo só a agenda cuja cópia mudou
        setCache((prev) => {
          const next = new Map<string, Parsed>()
          for (const c of message.calendars) {
            const ics = c.ics ?? ''
            const hit = prev.get(c.id)
            next.set(c.id, hit && hit.ics === ics ? hit : { ics, events: parseSafe(ics) })
          }
          return next
        })
      }),
    [],
  )

  const parsed = useMemo<ParsedCalendar[]>(
    () => (state?.calendars ?? []).map((calendar) => ({ calendar, events: cache.get(calendar.id)?.events ?? [] })),
    [state?.calendars, cache],
  )

  const between = useCallback((from: Date, to: Date) => mergeOccurrences(parsed, from, to), [parsed])

  const actions = useMemo(
    () => ({
      request: () => send({ type: 'agenda' }), // tela aberta: baixa de novo as cópias velhas
      /** cola o link copiado (o host lê a área de transferência); devolve o número que volta no addResult */
      add: (name: string, color: AgendaColor) => {
        const seq = 1 + Math.floor(Math.random() * 2_000_000_000) // único mesmo se a interface recarregar
        send({ type: 'agendaAdd', name, color, seq })
        return seq
      },
      edit: (id: string, name: string, color: AgendaColor) => send({ type: 'agendaEdit', id, name, color }),
      remove: (id: string) => send({ type: 'agendaRemove', id }),
      refresh: () => send({ type: 'agendaRefresh' }),
      /** "Entrar na call": o host confere o domínio e abre no navegador */
      joinCall: (url: string) => send({ type: 'meetingOpen', url }),
    }),
    [],
  )

  return { state, between, actions }
}

export type AgendaActions = ReturnType<typeof useAgenda>['actions']
export type AgendaBetween = ReturnType<typeof useAgenda>['between']
