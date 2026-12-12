import { useEffect, useRef, useState } from 'react'
import { onHostMessage } from '../lib/bridge'

/** Quanto tempo o cartão "Atalho do celular" fica no notch */
export const SHORTCUT_CARD_MS = 3000

export interface ShortcutRun {
  name: string
  total: number
}

/** Um atalho do celular começou a rodar (mensagem shortcutRun do host): guarda o nome por SHORTCUT_CARD_MS. Só avisa; quem roda os passos é o host */
export function useShortcutRun(): ShortcutRun | null {
  const [run, setRun] = useState<ShortcutRun | null>(null)
  const timer = useRef(0)
  useEffect(() => {
    const off = onHostMessage((message) => {
      if (message.type !== 'shortcutRun') return
      const name = typeof message.name === 'string' ? message.name.slice(0, 24) : ''
      if (!name) return
      window.clearTimeout(timer.current)
      setRun({ name, total: Number.isInteger(message.total) ? message.total : 0 })
      timer.current = window.setTimeout(() => setRun(null), SHORTCUT_CARD_MS)
    })
    return () => {
      off()
      window.clearTimeout(timer.current)
    }
  }, [])
  return run
}
