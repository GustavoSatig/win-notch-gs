import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { pushNotice } from '../lib/notices'
import { dueReminders, mergeReminders, nextReminderAt, REMINDER_SHOW_MS, whenLabel, type Reminder, type ReminderSource } from '../lib/reminders'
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
// `source`: as tarefas da lista de hoje com horário. As duas listas se juntam só aqui dentro e cada ação (soneca, Feito, sem resposta) vai para a dona do id.
// O sino leva o aviso da tarefa sem o texto ("Tarefa das 14:30"): o texto só aparece no cartão
export function useReminders(game: boolean, source: ReminderSource) {
  const list = useReminderList()
  const taskList = useSyncExternalStore(source.subscribe, source.get)
  const all = useMemo(() => mergeReminders(list, taskList), [list, taskList])
  const [shownId, setShownId] = useState<string | null>(null)
  const shownRef = useRef<string | null>(null)
  const showTimer = useRef<number | undefined>(undefined)
  const noticed = useRef(new Set<string>()) // id e horário: o adiado que vence de novo avisa de novo
  // O timer do cartão sobrevive à troca de Modo Jogo (o efeito abaixo refaz a assinatura); só some ao desmontar
  useEffect(() => () => window.clearTimeout(showTimer.current), [])

  useEffect(() => {
    let wakeTimer: number | undefined
    const merged = () => mergeReminders(getReminders(), source.get())
    const bell = (r: Reminder, now: number) => {
      noticed.current.add(`${r.id}|${r.at}`)
      if (r.task) pushNotice({ id: 'reminder-' + r.id, source: 'reminder', priority: 'high', title: `Tarefa das ${r.taskTime ?? whenLabel(r.at, now)}`, text: 'Veja na lista de hoje', actions: [], at: now })
      else pushNotice({ id: 'reminder-' + r.id, source: 'reminder', priority: 'high', title: r.text, text: `${r.timer ? 'Timer' : 'Lembrete'} das ${whenLabel(r.at, now)}`, actions: [], at: now })
    }
    // sai da fila: o lembrete é removido; a tarefa só perde o aviso (ela e a hora ficam na lista)
    const expireOf = (id: string) => (source.owns(id) ? source.expire(id) : removeReminder(id))
    const hide = () => {
      window.clearTimeout(showTimer.current)
      shownRef.current = null
      setShownId(null)
    }
    // Sem resposta em 60 s: vai para o sino e sai da lista (o próximo vencido, se houver, sobe pela assinatura)
    const expire = (id: string) => {
      const r = merged().find((item) => item.id === id)
      if (r) {
        bell(r, Date.now())
        expireOf(id)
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
      const current = merged()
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
    const offTasks = source.subscribe(check)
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
      offTasks()
      offHost()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [game, source])

  const shown = shownId ? (all.find((r) => r.id === shownId) ?? null) : null
  const snooze = useCallback((id: string, minutes: number) => (source.owns(id) ? source.snooze(id, minutes) : snoozeReminder(id, minutes)), [source])
  const done = useCallback((id: string) => (source.owns(id) ? source.done(id) : removeReminder(id)), [source])
  return { shown, snooze, done, timer: list.some((r) => r.timer) }
}
