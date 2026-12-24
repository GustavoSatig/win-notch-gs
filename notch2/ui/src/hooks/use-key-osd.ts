import { useEffect, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { KEY_OSD_MS, clampPercent, type KeyOsdInfo } from '../lib/key-osd'

/**
 * Aviso das teclas de volume e mudo: o host engole a tecla, muda o volume e manda keyOsd (o mudo do microfone, pelo atalho ou pelo comando, vem em micState e usa o mesmo cartão); aqui fica o último resultado até
 * KEY_OSD_MS depois da última tecla (tecla segurada = mensagens seguidas, o tempo recomeça). Fora dele: null.
 * `allowed` false (painel aberto, Modo Jogo...) descarta o aviso na hora.
 */
export function useKeyOsd(allowed = true): KeyOsdInfo | null {
  const [info, setInfo] = useState<KeyOsdInfo | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'micState') {
          // Mudo do microfone pelo atalho ou pelo comando: o mesmo cartão (300 x 46). Mudança vinda do sistema só atualiza o chip, sem aviso
          if (message.source === 'system') return
          setInfo((prev) => ({ kind: 'mic', value: 0, muted: message.muted === true, noMic: message.muted === null, seq: (prev?.seq ?? 0) + 1 }))
          return
        }
        if (message.type !== 'keyOsd') return
        setInfo((prev) => ({ kind: message.kind === 'mute' ? 'mute' : 'volume', value: clampPercent(message.value), muted: Boolean(message.muted), source: message.source === 'wheel' ? 'wheel' : undefined, seq: (prev?.seq ?? 0) + 1 }))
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
