import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { entryDelivery, type EntryState } from '../lib/entry-delivery'
import { pushNotice } from '../lib/notices'
import { SCRIPT_CARD_MAX_AGE_MS, SCRIPT_CARD_MS, SCRIPT_LAST_KEY, newScriptNotices, parseLastAt, scriptBellNotice, scriptSound, type ScriptNotice } from '../lib/script-notice'

function readLastAt(): number {
  try {
    return parseLastAt(localStorage.getItem(SCRIPT_LAST_KEY), Date.now())
  } catch {
    return 0
  }
}

/**
 * Aviso vindo de script: o host manda os últimos 10 em `scriptNotice` e só os que ainda não foram vistos contam. Todos vão para o sino;
 * o mais novo vira cartão por 6 s, com som, se nada pede silêncio (lib/entry-delivery.ts) e ele chegou há menos de 60 s. Um aviso novo troca o anterior
 */
export function useScriptNotice(state: EntryState): { notice: ScriptNotice | null; dismiss: () => void } {
  const [notice, setNotice] = useState<ScriptNotice | null>(null)
  const timer = useRef(0)
  const lastAt = useRef<number | null>(null)
  const current = useRef(state)
  useEffect(() => {
    current.current = state
  })
  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    setNotice(null)
  }, [])
  useEffect(() => {
    const off = onHostMessage((message) => {
      if (message.type !== 'scriptNotice') return
      const fresh = newScriptNotices(message.items, (lastAt.current ??= readLastAt()))
      const newest = fresh.at(-1)
      if (!newest) return
      lastAt.current = newest.at
      try {
        localStorage.setItem(SCRIPT_LAST_KEY, String(newest.at))
      } catch {
        // sem espaço: o último visto continua só na memória
      }
      for (const item of fresh) pushNotice(scriptBellNotice(item))
      if (entryDelivery(current.current) === 'bell' || Date.now() - newest.at > SCRIPT_CARD_MAX_AGE_MS) return
      window.clearTimeout(timer.current)
      setNotice(newest)
      timer.current = window.setTimeout(() => setNotice(null), SCRIPT_CARD_MS)
      const sound = scriptSound(newest.kind)
      if (sound) send({ type: 'sound', kind: sound })
    })
    return () => {
      off()
      window.clearTimeout(timer.current)
    }
  }, [])
  return { notice, dismiss }
}
