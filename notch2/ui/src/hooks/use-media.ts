import { useEffect, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import type { MediaSession } from '../lib/media'

const MAX_IMAGES = 40 // capas guardadas na memória (as mais antigas saem)

// Mídias tocando no Windows + capas/ícones (data URL por chave)
export function useMedia() {
  const [sessions, setSessions] = useState<MediaSession[]>([])
  const [images, setImages] = useState<ReadonlyMap<string, string>>(new Map())

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'media') setSessions(message.sessions)
        else if (message.type === 'image') {
          setImages((prev) => {
            const next = new Map(prev)
            next.delete(message.key)
            next.set(message.key, message.data)
            while (next.size > MAX_IMAGES) next.delete(next.keys().next().value!)
            return next
          })
        }
      }),
    [],
  )

  return { sessions, images }
}
