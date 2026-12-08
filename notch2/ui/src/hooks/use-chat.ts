import { useEffect, useMemo, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { ChatModel, ChatState } from '../lib/chat'
import { emptyTurn, replayTurn, type LiveTurn } from '../lib/chat-stream'

const OLD_HOST_MS = 2000 // sem chatState depois do pedido: host antigo (sem o chat)

export interface ChatLive {
  turn: string
  startedAt: number
  data: LiveTurn
}

// Chat da aba Chat (no nível do notch.tsx): estado do host, turno ao vivo e o ponto de "resposta nova".
// visible = a aba está à mostra (painel aberto e aba Chat); enabled = módulo Chat ligado e disponível.
// Pede o estado ao host quando a aba aparece; o texto ao vivo vem das linhas do chatStream (lib/chat-stream.ts).
export function useChat(visible: boolean, enabled: boolean) {
  const [state, setState] = useState<ChatState | null>(null)
  const [live, setLive] = useState<ChatLive | null>(null)
  const [unread, setUnread] = useState(false)
  const [hostOld, setHostOld] = useState(false)
  const visibleRef = useRef(visible)
  const answered = useRef(false)
  const wasRunning = useRef(false)

  useEffect(() => {
    visibleRef.current = visible
  }, [visible])

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'chatState') {
          const next: ChatState = {
            available: message.available,
            conversation: message.conversation,
            list: message.list ?? [],
            running: message.running,
            error: message.error,
            apiKeySource: message.apiKeySource,
          }
          answered.current = true
          setHostOld(false)
          // Turno acabou com a aba escondida: ponto na aba (a aba à mostra pede o estado e apaga)
          if (visibleRef.current) setUnread(false)
          else if (wasRunning.current && !next.running) setUnread(true)
          wasRunning.current = Boolean(next.running)
          setState(next)
          setLive(next.running ? { turn: next.running.turn, startedAt: next.running.startedAt, data: replayTurn(next.running.lines) } : null)
        } else if (message.type === 'chatStream') {
          setLive((prev) =>
            prev && prev.turn === message.turn
              ? { ...prev, data: replayTurn(message.lines, prev.data) }
              : { turn: message.turn, startedAt: Date.now(), data: replayTurn(message.lines, emptyTurn()) },
          )
        }
      }),
    [],
  )

  // Aba à mostra: pede o estado (e confere se o host responde) e apaga o ponto
  useEffect(() => {
    if (!visible || !enabled) return
    answered.current = false
    send({ type: 'chat' })
    const timer = window.setTimeout(() => {
      if (!answered.current) setHostOld(true)
    }, OLD_HOST_MS)
    return () => window.clearTimeout(timer)
  }, [visible, enabled])

  const actions = useMemo(
    () => ({
      send: (text: string, context: string, contextHash: string | null, model: ChatModel) => send({ type: 'chatSend', text, context, contextHash, model }),
      cancel: () => send({ type: 'chatCancel' }),
      newChat: () => send({ type: 'chatNew' }),
      open: (id: string) => send({ type: 'chatOpen', id }),
      remove: (id: string) => send({ type: 'chatDelete', id }),
      copy: (id: string, index: number) => send({ type: 'chatCopy', id, index }),
    }),
    [],
  )
  return { state, live, unread: enabled && unread && !visible, hostOld: enabled && hostOld && !state, actions }
}

export type ChatView = ReturnType<typeof useChat>
