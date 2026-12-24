import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { pushNotice } from '../lib/notices'
import { dueReminders, nextReminderAt, REMINDER_SHOW_MS, whenLabel, type Reminder } from '../lib/reminders'
import { getReminders, removeReminder, snoozeReminder, subscribeReminders } from '../lib/reminders-store'

/** A lista de lembretes que esperam (o sino e o launcher leem daqui) */
export function useReminderList(): Reminder[] {
  return useSyncExternalStore(subscribeReminders, getReminders)
}

const MAX_TIMER_MS = 60_000 // confere de minuto em minuto no máximo: depois do sono do PC o setTimeout pode atrasar

// Lembretes com Soneca: um timer só, para o mais próximo. Confere de novo ao receber `wake` do host e quando a janela volta a ficar visível
// (o WebView2 suspenso em jogo não dispara timer). O vencido aparece no cartão por 60 s, um por vez; sem resposta vai para o sino.
// Modo Jogo: nada aparece, o aviso entra no sino e o cartão vem ao sair do jogo. Em silêncio o lembrete aparece igual, sem som (o bridge cala); em chamada o cartão não mostra o texto (`discreet`, quem desenha).
// Só roda no Notch (um componente só, mesmo com "Os dois"): o lembrete dispara uma vez
export function useReminders(game: boolean) {
  const list = useReminderList()
  const [shownId, setShownId] = useState<string | null>(null)
  const shownRef = useRef<string | null>(null)
  const showTimer = useRef<number | undefined>(undefined)
  const noticed = useRef(new Set<string>()) // id e horário: o adiado que vence de novo avisa de novo
  // O timer do cartão sobrevive à troca de Modo Jogo (o efeito abaixo refaz a assinatura); só some ao desmontar
  useEffect(() => () => window.clearTimeout(showTimer.current), [])

  useEffect(() => {
    let wakeTimer: number | undefined
    const bell = (r: Reminder, now: number) => {
      noticed.current.add(`${r.id}|${r.at}`)
      pushNotice({ id: 'reminder-' + r.id, source: 'reminder', priority: 'high', title: r.text, text: `${r.timer ? 'Timer' : 'Lembrete'} das ${whenLabel(r.at, now)}`, actions: [], at: now })
    }
    const hide = () => {
      window.clearTimeout(showTimer.current)
      shownRef.current = null
      setShownId(null)
    }
    // Sem resposta em 60 s: vai para o sino e sai da lista (o próximo vencido, se houver, sobe pela assinatura)
    const expire = (id: string) => {
      const r = getReminders().find((item) => item.id === id)
      if (r) {
        bell(r, Date.now())
        removeReminder(id)
      }
      if (shownRef.current === id) hide()
    }
    const show = (r: Reminder) => {
      window.clearTimeout(showTimer.current)
      shownRef.current = r.id
      setShownId(r.id)
      send({ type: 'sound', kind: 'attention' })
      showTimer.current = window.setTimeout(() => expire(r.id), REMINDER_SHOW_MS)
    }
    const check = () => {
      window.clearTimeout(wakeTimer)
      const now = Date.now()
      const current = getReminders()
      const due = dueReminders(current, now)
      if (game) {
        for (const r of due) if (!noticed.current.has(`${r.id}|${r.at}`)) bell(r, now)
        if (shownRef.current) hide()
      } else if (!shownRef.current || !due.some((r) => r.id === shownRef.current)) {
        if (due.length) show(due[0])
        else if (shownRef.current) hide()
      }
      const next = nextReminderAt(current, now)
      if (next !== null) wakeTimer = window.setTimeout(check, Math.min(next - now + 20, MAX_TIMER_MS))
    }
    check()
    const off = subscribeReminders(check)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    const offHost = onHostMessage((message) => {
      if (message.type === 'wake') check()
    })
    return () => {
      window.clearTimeout(wakeTimer)
      off()
      offHost()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [game])

  const shown = shownId ? (list.find((r) => r.id === shownId) ?? null) : null
  const snooze = useCallback((id: string, minutes: number) => snoozeReminder(id, minutes), [])
  const done = useCallback((id: string) => removeReminder(id), [])
  return { shown, snooze, done, timer: list.some((r) => r.timer) }
}
