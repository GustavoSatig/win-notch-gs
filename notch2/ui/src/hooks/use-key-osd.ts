import { useEffect, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { KEY_OSD_MS, clampPercent, type KeyOsdInfo } from '../lib/key-osd'

/**
 * Aviso das teclas de volume e mudo: o host engole a tecla, muda o volume e manda keyOsd; aqui fica o último resultado até
 * KEY_OSD_MS depois da última tecla (tecla segurada = mensagens seguidas, o tempo recomeça). Fora dele: null.
 * `allowed` false (painel aberto, Modo Jogo...) descarta o aviso na hora.
 */
export function useKeyOsd(allowed = true): KeyOsdInfo | null {
  const [info, setInfo] = useState<KeyOsdInfo | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'keyOsd') return
        setInfo((prev) => ({ kind: message.kind === 'mute' ? 'mute' : 'volume', value: clampPercent(message.value), muted: Boolean(message.muted), seq: (prev?.seq ?? 0) + 1 }))
      }),
    [],
  )

  const seq = info?.seq
  useEffect(() => {
    if (seq === undefined) return
    const timer = window.setTimeout(() => setInfo(null), KEY_OSD_MS)
    return () => window.clearTimeout(timer)
  }, [seq])

  return allowed ? info : null
}
