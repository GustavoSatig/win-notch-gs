import { useEffect, useRef, useState } from 'react'
import { onHostMessage } from '../lib/bridge'

/** Quanto tempo o cartão "Celular fechou app" fica no notch */
export const APP_CLOSE_CARD_MS = 3000

/** Tamanho máximo do nome do app no cartão */
export const APP_CLOSE_NAME_MAX = 40

export interface PhoneAppClose {
  name: string
  step: 'close' | 'kill'
}

/** Confere a mensagem phoneAppClose: nome só se for texto (o PowerShell 5.1 pode mandar {} no lugar de nulo), cortado em 40; step só close ou kill. Fora disso: null */
export function parsePhoneAppClose(message: unknown): PhoneAppClose | null {
  const m = message as { type?: unknown; name?: unknown; step?: unknown } | null
  if (!m || m.type !== 'phoneAppClose') return null
  if (typeof m.name !== 'string') return null
  if (m.step !== 'close' && m.step !== 'kill') return null
  const name = m.name.trim().slice(0, APP_CLOSE_NAME_MAX)
  if (!name) return null
  return { name, step: m.step }
}

/** O celular pediu para fechar (ou fechou de vez) um app do PC: guarda o nome por APP_CLOSE_CARD_MS, só em memória. Só avisa; quem fecha é o host */
export function usePhoneAppClose(): PhoneAppClose | null {
  const [item, setItem] = useState<PhoneAppClose | null>(null)
  const timer = useRef(0)
  useEffect(() => {
    const off = onHostMessage((message) => {
      const next = parsePhoneAppClose(message)
      if (!next) return
      window.clearTimeout(timer.current)
      setItem(next)
      timer.current = window.setTimeout(() => setItem(null), APP_CLOSE_CARD_MS)
    })
    return () => {
      off()
      window.clearTimeout(timer.current)
    }
  }, [])
  return item
}
