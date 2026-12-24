// A lista de lembretes na memória e no localStorage do WebView2 (sobrevive ao notch reiniciar). As contas ficam em lib/reminders.ts.
// Mesmo desenho de lib/notices.ts: quem muda chama as funções daqui, quem desenha assina com subscribeReminders

import { addToList, loadReminders, parseReminder, parseTimer, type ParsedReminder, removeFromList, REMINDER_STORAGE_KEY, snoozeInList, TEXT_MAX, type Reminder } from './reminders'

function read(): string | null {
  try {
    return localStorage.getItem(REMINDER_STORAGE_KEY)
  } catch {
    return null
  }
}

let list: Reminder[] = loadReminders(read(), Date.now())
const listeners = new Set<() => void>()

function commit(next: Reminder[]) {
  list = next
  try {
    localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(list))
  } catch {
    // sem espaço: a lista continua só na memória
  }
  for (const listener of listeners) listener()
}

export const getReminders = (): Reminder[] => list

export function subscribeReminders(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Cria um lembrete (com `timer`, um timer). Lista cheia (30): devolve 'full' e nada muda */
export function addReminder(at: number, text: string, now = Date.now(), timer?: { minutes: number }): 'ok' | 'full' {
  const reminder: Reminder = { id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, text: text.trim().slice(0, TEXT_MAX), at, createdAt: now, snoozed: false, ...(timer ? { timer } : {}) }
  const result = addToList(list, reminder)
  if (!result.ok) return 'full'
  commit(result.list)
  return 'ok'
}

/** Cancelar ou "Feito": o lembrete sai da lista */
export function removeReminder(id: string) {
  if (list.some((r) => r.id === id)) commit(removeFromList(list, id))
}

/** Soneca: de novo daqui a `minutes` */
export function snoozeReminder(id: string, minutes: number, now = Date.now()) {
  if (list.some((r) => r.id === id)) commit(snoozeInList(list, id, minutes, now))
}

/** O relógio para quem desenha: os eventos da tela leem a hora por aqui (o render não chama Date.now) */
export const clockNow = (): number => Date.now()

/** Cria o lembrete (ou o timer) a partir do que foi digitado depois de "lembrar" (ou "timer"), com a hora de agora. Devolve o que deu: criado, lista cheia ou o que faltou entender */
export function createFromText(text: string, kind: 'reminder' | 'timer' = 'reminder'): { ok: true } | { ok: false; full: boolean; parsed: ParsedReminder } {
  const parsed = kind === 'timer' ? parseTimer(text, clockNow()) : parseReminder(text, clockNow())
  if (!parsed.ok) return { ok: false, full: false, parsed }
  if (addReminder(parsed.at, parsed.text, clockNow(), parsed.timer) === 'full') return { ok: false, full: true, parsed }
  return { ok: true }
}
