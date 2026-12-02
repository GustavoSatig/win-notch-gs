import { useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { QueueItem } from '../lib/queue'

// Fila de prompts: o host manda a lista ao iniciar e depois de cada mudança
export function useQueue() {
  const [items, setItems] = useState<QueueItem[]>([])

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'queue') setItems(message.items)
      }),
    [],
  )
  useEffect(() => send({ type: 'queue' }), [])

  const actions = useMemo(
    () => ({
      add: (text: string) => send({ type: 'queueAdd', text }),
      paste: () => send({ type: 'queuePaste' }),
      remove: (id: string) => send({ type: 'queueRemove', id }),
      up: (id: string) => send({ type: 'queueUp', id }),
      /** copia, tira da fila e traz o VS Code do projeto para frente */
      use: (id: string, project: string) => send({ type: 'queueUse', id, project }),
      /** liga/desliga o teclado do notch (a janela só pega o foco enquanto você digita) */
      keyboard: (on: boolean) => send({ type: 'keyboard', on }),
    }),
    [],
  )

  return { items, actions }
}

export type QueueActions = ReturnType<typeof useQueue>['actions']
