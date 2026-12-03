import { useCallback, useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { occurrences, parseIcs, type AgendaState } from '../lib/ical'

// Agenda (iCal do Google): o host manda a última cópia ao iniciar e a cada download (15 em 15 min)
export function useAgenda() {
  const [state, setState] = useState<AgendaState | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'agenda') setState(message)
      }),
    [],
  )

  const ics = state?.ics
  const events = useMemo(() => {
    if (!ics) return []
    try {
      return parseIcs(ics)
    } catch {
      return []
    }
  }, [ics])

  const between = useCallback((from: Date, to: Date) => occurrences(events, from, to), [events])

  const actions = useMemo(
    () => ({
      request: () => send({ type: 'agenda' }), // tela aberta: baixa de novo se a cópia estiver velha
      paste: () => send({ type: 'agendaPaste' }),
      remove: () => send({ type: 'agendaRemove' }),
      refresh: () => send({ type: 'agendaRefresh' }),
    }),
    [],
  )

  return { state, between, actions }
}

export type AgendaActions = ReturnType<typeof useAgenda>['actions']
export type AgendaBetween = ReturnType<typeof useAgenda>['between']
