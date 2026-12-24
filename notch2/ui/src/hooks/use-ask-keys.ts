import { useEffect, useRef, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { PermissionRequest } from '../lib/claude'
import { acceptAskKey, askKeyHints, askKeysTarget, type AskKeysHost, type AskKeysTarget } from '../lib/ask-keys'
import { createAskKeysChannel } from '../lib/ask-keys-channel'
import { useCardSettled } from './use-card-settled'

// Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega o cartão de permissão do Claude. O host (ask-keys.ps1) só registra a tecla enquanto esta interface diz qual pedido está na tela
// e avisa o aperto; aqui se decide de novo: o mesmo pedido, o cartão ainda visível, a trava de clique e, para permitir, o cartão parado há 1,5 s e o pedido sem perigo nem corte.

/** Por onde os dois cartões (permissão aqui, pergunta em use-question-keys.ts) dizem ao host o que registrar */
export const askKeysChannel = createAskKeysChannel(send)

// Estado dos atalhos que o host mandou, guardado fora do React para os Ajustes mostrarem mesmo abertos depois da mensagem
let host: AskKeysHost = { state: 'off', reason: null }
const listeners = new Set<() => void>()
onHostMessage((message) => {
  if (message.type !== 'askKeysState') return
  host = { state: message.state, reason: message.reason ?? null, taken: message.taken }
  listeners.forEach((listener) => listener())
})
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Estado dos atalhos (off, idle, on, paused com o motivo, conflict com a tecla) */
export function useAskKeysState(): AskKeysHost {
  return useSyncExternalStore(subscribe, () => host)
}

interface UseAskKeysInput {
  /** capacidade askKeys do host e ajuste ligado */
  on: boolean
  ask: PermissionRequest | undefined
  /** o cartão de permissão está na tela (qualquer janela) */
  shown: boolean
  /** o texto do pedido está escondido (em chamada): sem teclas, não dá para decidir o que não se vê (lib/quiet.ts › discreet) */
  discreet: boolean
  extraOpen: boolean
  /** a trava de clique do cartão (350 ms) já passou */
  armed: boolean
  onAllow: (request: PermissionRequest) => void
  onDeny: (request: PermissionRequest) => void
}

/** Registra os atalhos no host para o pedido da tela e age no aperto. Devolve quais teclas valem agora (as dicas dos botões) */
export function useAskKeys({ on, ask, shown, discreet, extraOpen, armed, onAllow, onDeny }: UseAskKeysInput): { allow: boolean; deny: boolean } {
  const settled = useCardSettled(shown && ask ? ask.id : '')
  const target = askKeysTarget({ on, ask, shown, discreet, extraOpen, settled })
  const id = target?.id ?? null
  const allow = target?.allow ?? false

  // Diz ao host qual pedido está na tela e se o Permitir vale (o canal junta com o da pergunta e só manda quando muda; null solta as duas teclas)
  useEffect(() => askKeysChannel.set('permission', id === null ? null : { id, allow }), [id, allow])
  useEffect(() => () => askKeysChannel.set('permission', null), [])

  // O aperto: confere tudo de novo com o que a interface tem agora
  const live = useRef<{ target: AskKeysTarget | null; armed: boolean; ask: PermissionRequest | undefined; onAllow: (r: PermissionRequest) => void; onDeny: (r: PermissionRequest) => void }>({ target: null, armed: false, ask: undefined, onAllow, onDeny })
  useEffect(() => {
    live.current = { target, armed, ask, onAllow, onDeny }
  })
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'askKey') return
        const now = live.current
        if (!now.ask || !acceptAskKey(now.target, now.armed, message)) return
        if (message.action === 'allow') now.onAllow(now.ask)
        else now.onDeny(now.ask)
      }),
    [],
  )

  const state = useAskKeysState()
  return askKeyHints(target, state)
}
