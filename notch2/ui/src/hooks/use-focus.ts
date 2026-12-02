import { useCallback, useEffect, useState } from 'react'

// Timer de foco: guarda o fim no localStorage (sobrevive a "Recarregar"); onDone avisa quando acaba
const STORAGE_KEY = 'notch.focus'

export interface FocusTimer {
  /** horário (ms) em que acaba */
  end: number
  minutes: number
}

function loadFocus(): FocusTimer | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as FocusTimer | null
    return saved && saved.end > Date.now() ? saved : null
  } catch {
    return null
  }
}

export function useFocusTimer(onDone: (minutes: number) => void) {
  const [focus, setFocus] = useState<FocusTimer | null>(loadFocus)

  useEffect(() => {
    if (!focus) {
      localStorage.removeItem(STORAGE_KEY)
      return
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(focus))
    const timer = window.setTimeout(() => {
      setFocus(null)
      onDone(focus.minutes)
    }, focus.end - Date.now())
    return () => window.clearTimeout(timer)
  }, [focus, onDone])

  const start = useCallback((minutes: number) => setFocus({ end: Date.now() + minutes * 60_000, minutes }), [])
  const stop = useCallback(() => setFocus(null), [])

  return { focus, start, stop }
}
