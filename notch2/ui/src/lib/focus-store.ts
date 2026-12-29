// O foco de agora na memória e no localStorage do WebView2 (sobrevive ao notch reiniciar). As contas ficam em lib/focus-cycle.ts.
// Mesmo desenho de lib/reminders-store.ts: quem muda chama as funções daqui, quem desenha assina com subscribeFocus
import { extendFocus, FOCUS_OLD_KEY, FOCUS_STORAGE_KEY, loadFocus, newFocus, stepFocus, type FocusDone, type FocusState } from './focus-cycle'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

let focus: FocusState | null = loadFocus(read(FOCUS_STORAGE_KEY), read(FOCUS_OLD_KEY), Date.now())
const listeners = new Set<() => void>()

function persist() {
  try {
    if (focus) localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(focus))
    else localStorage.removeItem(FOCUS_STORAGE_KEY)
    localStorage.removeItem(FOCUS_OLD_KEY) // o formato antigo só é lido uma vez
  } catch {
    // sem espaço: o foco continua só na memória
  }
}

function commit(next: FocusState | null) {
  if (next === focus) return
  focus = next
  persist()
  for (const listener of listeners) listener()
}

/** O foco ou a pausa de agora (a mesma referência enquanto nada muda) */
export const getFocus = (): FocusState | null => focus

export function subscribeFocus(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Começa um foco novo (o que estava rodando sai). `task`: o id da tarefa da lista de hoje em que se foca (só o id) */
export const startFocus = (minutes: number, breakMinutes: number, now = Date.now(), task?: string) => commit(newFocus(minutes, breakMinutes, now, task))

/** Mais `extra` minutos de foco no mesmo ciclo do que acabou */
export const moreFocus = (ended: FocusState, extra: number, now = Date.now()) => commit(extendFocus(ended, extra, now))

export const stopFocus = () => commit(null)

/** Confere a hora: a fase que acabou passa para a seguinte e volta como evento, uma vez só; null = nada acabou */
export function advanceFocus(now = Date.now()): FocusDone | null {
  const ended = focus
  const { state, event } = stepFocus(ended, now)
  if (!event || !ended) return null
  commit(state)
  return { event, ended }
}

persist() // grava o que veio do formato antigo e tira o que estava torto
