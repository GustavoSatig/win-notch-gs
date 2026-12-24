import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { PermissionRequest } from '../lib/claude'
import { ASK_KEYS_SETTLE_MS, acceptAskKey, askKeyHints, askKeysTarget, type AskKeysHost, type AskKeysTarget } from '../lib/ask-keys'

// Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega o cartão de permissão do Claude. O host (ask-keys.ps1) só registra a tecla enquanto esta interface diz qual pedido está na tela
// e avisa o aperto; aqui se decide de novo: o mesmo pedido, o cartão ainda visível, a trava de clique e, para permitir, o cartão parado há 1,5 s e o pedido sem perigo nem corte.

// Estado dos atalhos que o host mandou, guardado fora do React para os Ajustes mostrarem mesmo abertos depois da mensagem
let host: AskKeysHost = { state: 'off', reason: null }
const listeners = new Set<() => void>()
onHostMessage((message) => {
  if (message.type !== 'askKeysState') return
  host = { state: message.state, reason: message.reason ?? null }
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
  // O cartão parado: recomeça ao trocar de pedido, ao ser coberto (Alt+Tab, volume, outro aviso) e ao voltar do sono
  const watching = shown && ask ? ask.id : ''
  const [epoch, setEpoch] = useState(0)
  const [settledKey, setSettledKey] = useState('')
  if (!watching && settledKey) setSettledKey('') // ajuste durante a renderização: coberto = recomeça
  useEffect(() => {
    if (!watching) return
    const key = `${watching}|${epoch}`
    const timer = window.setTimeout(() => setSettledKey(key), ASK_KEYS_SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [watching, epoch])
  useEffect(() => {
    const rearm = () => setEpoch((value) => value + 1)
    const visible = () => {
      if (document.visibilityState === 'visible') rearm()
    }
    document.addEventListener('visibilitychange', visible)
    const off = onHostMessage((message) => {
      if (message.type === 'wake') rearm() // o host acordou a interface do sono (tela cheia, jogo)
    })
    return () => {
      document.removeEventListener('visibilitychange', visible)
      off()
    }
  }, [])
  const settled = Boolean(watching) && settledKey === `${watching}|${epoch}`

  const target = askKeysTarget({ on, ask, shown, discreet, extraOpen, settled })
  const id = target?.id ?? null
  const allow = target?.allow ?? false

  // Diz ao host qual pedido está na tela e se o Permitir vale (só quando muda; null solta as duas teclas)
  const last = useRef<{ id: string | null; allow: boolean }>({ id: null, allow: false })
  useEffect(() => {
    if (last.current.id === id && last.current.allow === allow) return
    last.current = { id, allow }
    send({ type: 'askKeys', id, allow })
  }, [id, allow])
  useEffect(
    () => () => {
      if (last.current.id) send({ type: 'askKeys', id: null, allow: false })
    },
    [],
  )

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
        if (!now.ask || !acceptAskKey(now.target, now.armed, { id: message.id, action: message.action })) return
        if (message.action === 'allow') now.onAllow(now.ask)
        else now.onDeny(now.ask)
      }),
    [],
  )

  const state = useAskKeysState()
  return askKeyHints(target, state)
}
