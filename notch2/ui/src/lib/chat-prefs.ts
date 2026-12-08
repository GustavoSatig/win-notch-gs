// Preferências da aba Chat (fontes que vão junto), guardadas no localStorage do WebView2 (fora do config.json de propósito).
// O rascunho do campo fica só na memória: sobrevive à troca de aba, não ao notch reiniciar.
import type { DayContextSources } from './day-context'

export interface ChatPrefs {
  sources: DayContextSources
}

const KEY = 'notch.chat.prefs'
const DEFAULT_SOURCES: DayContextSources = { agenda: true, notices: true, sessions: true, usage: true }

function load(): ChatPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ChatPrefs> | null
    const saved = raw && typeof raw === 'object' && raw.sources && typeof raw.sources === 'object' ? raw.sources : {}
    const sources = { ...DEFAULT_SOURCES }
    for (const id of Object.keys(DEFAULT_SOURCES) as (keyof DayContextSources)[]) {
      const value = (saved as Partial<DayContextSources>)[id]
      if (typeof value === 'boolean') sources[id] = value
    }
    // guarda o resto do objeto (a Q2 põe o modelo aqui)
    return { ...(raw ?? {}), sources }
  } catch {
    return { sources: { ...DEFAULT_SOURCES } }
  }
}

let prefs: ChatPrefs = load()
let draft = ''
const listeners = new Set<() => void>()

function commit() {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // sem espaço: fica só na memória
  }
  for (const listener of listeners) listener()
}

/** Liga ou desliga uma fonte do contexto do dia */
export function setChatSource(id: keyof DayContextSources, on: boolean) {
  prefs = { ...prefs, sources: { ...prefs.sources, [id]: on } }
  commit()
}

export function subscribeChatPrefs(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const getChatPrefs = () => prefs

export const getChatDraft = () => draft
export function setChatDraft(text: string) {
  draft = text
}
