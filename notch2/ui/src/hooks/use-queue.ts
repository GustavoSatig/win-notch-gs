import { useCallback, useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { RawSession } from '../lib/claude'
import type { ClaudeSessionOrigin } from '../lib/integration'
import { queueTargets, type QueueItem, type QueueSent } from '../lib/queue'

const SENT_PEEK_MS = 6000 // aviso "Fila → sessão" fica alguns segundos

// Fila de prompts: o host manda a lista ao iniciar e depois de cada mudança
// Sessões de destino vêm da mesma mensagem do Claude que a aba Agora usa
export function useQueue() {
  const [items, setItems] = useState<QueueItem[]>([])
  const [sessions, setSessions] = useState<RawSession[]>([])
  const [sent, setSent] = useState<QueueSent | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'queue') setItems(message.items.map((item) => ({ ...item, session: item.session ?? '' })))
        else if (message.type === 'claude') setSessions(message.sessions)
        else if (message.type === 'queueSent') setSent({ id: message.id, session: message.session, text: message.text })
      }),
    [],
  )
  useEffect(() => send({ type: 'queue' }), [])

  useEffect(() => {
    if (!sent) return
    const timer = window.setTimeout(() => setSent(null), SENT_PEEK_MS)
    return () => window.clearTimeout(timer)
  }, [sent])
  const dismissSent = useCallback(() => setSent(null), [])

  const targets = useMemo(() => queueTargets(sessions), [sessions])

  const actions = useMemo(
    () => ({
      /** session vazio = qualquer sessão */
      add: (text: string, session: string) => send({ type: 'queueAdd', text, session }),
      paste: (session: string) => send({ type: 'queuePaste', session }),
      /** muda o destino de um item já na fila */
      target: (id: string, session: string) => send({ type: 'queueTarget', id, session }),
      remove: (id: string) => send({ type: 'queueRemove', id }),
      up: (id: string) => send({ type: 'queueUp', id }),
      /** copia, tira da fila e traz o VS Code do projeto (ou o app Claude Desktop) para frente */
      use: (id: string, project: string, origin?: ClaudeSessionOrigin) => send({ type: 'queueUse', id, project, origin }),
      /** liga/desliga o teclado do notch (a janela só pega o foco enquanto você digita) */
      keyboard: (on: boolean) => send({ type: 'keyboard', on }),
    }),
    [],
  )

  return { items, targets, sent, dismissSent, actions }
}

export type QueueActions = ReturnType<typeof useQueue>['actions']
