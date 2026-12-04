import { useCallback, useEffect, useRef, useState } from 'react'
import { send } from '../lib/bridge'
import { dueAlerts, type MeetingAlert } from '../lib/agenda'
import { pushNotice } from '../lib/notices'
import type { AgendaBetween } from './use-agenda'

const CHECK_MS = 15_000 // confere a cada 15 s
const SHOW_MS = 60_000 // tempo do aviso na tela
const DONE_KEY = 'notch.meetingAlerts' // avisos já dados (sobrevive ao notch reiniciar)
const KEEP_MS = 86_400_000 // esquece avisos de eventos que começaram há mais de 1 dia

const hm = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

function loadDone(): Map<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}') as Record<string, number>
    return new Map(Object.entries(raw).filter(([, start]) => start > Date.now() - KEEP_MS))
  } catch {
    return new Map()
  }
}
function saveDone(done: Map<string, number>) {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(Object.fromEntries(done)))
  } catch {
    // sem espaço: fica só na memória
  }
}

// Avisos 10 e 2 min antes dos eventos com hora (de todas as agendas). Cada um aparece uma vez e entra na central de avisos.
// No Modo Jogo não aparece nem toca (só entra na lista)
export function useMeetingAlerts(between: AgendaBetween, enabled: boolean, game: boolean) {
  const [alert, setAlert] = useState<MeetingAlert | null>(null)
  const done = useRef<Map<string, number> | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const gameRef = useRef(game)
  useEffect(() => {
    gameRef.current = game
  }, [game])

  useEffect(() => {
    if (!enabled) return
    const check = () => {
      done.current ??= loadDone()
      const now = new Date()
      const soon = new Date(now.getTime() + 11 * 60_000)
      const due = dueAlerts(between(now, soon), now, new Set(done.current.keys()))
      if (!due.length) return
      for (const a of due) {
        done.current.set(a.key, a.event.start.getTime())
        pushNotice({
          id: a.key,
          source: 'meeting',
          priority: a.minutes <= 2 ? 'high' : 'normal',
          title: a.event.title,
          text: `${hm(a.event.start)} · em ${a.minutes} min · ${a.event.calendarName}`,
          actions: a.event.meetingUrl ? [{ kind: 'joinCall', label: 'Entrar na call', url: a.event.meetingUrl, until: a.event.end.getTime() }] : [],
          at: Date.now(),
          color: a.event.color,
        })
      }
      for (const [key, start] of done.current) if (start < Date.now() - KEEP_MS) done.current.delete(key)
      saveDone(done.current)
      if (gameRef.current) return
      // Vários ao mesmo tempo: mostra o que começa primeiro
      const first = due.reduce((a, b) => (b.event.start < a.event.start ? b : a))
      send({ type: 'sound', kind: 'attention' })
      window.clearTimeout(timer.current)
      setAlert(first)
      timer.current = window.setTimeout(() => setAlert(null), SHOW_MS)
    }
    check()
    const interval = window.setInterval(check, CHECK_MS)
    return () => window.clearInterval(interval)
  }, [between, enabled])

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    setAlert(null)
  }, [])

  return { alert: enabled && !game ? alert : null, dismiss }
}
