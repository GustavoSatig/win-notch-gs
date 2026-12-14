import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { CLIP_CARD_MS, EMPTY_TRANSFER, freshInboxItem, parseTransferMessage, type PhoneTransferInfo } from '../lib/phone-transfer'
import type { PhoneTransferInboxItem } from '../contracts/messages'

// O que o host contou da área de transferência com o celular (no ready e a cada mudança). Fica no módulo: a tela Note › Celular mostra
// na hora, mesmo aberta depois da mensagem. `at` = quando o estado do envio (out) foi contado pela última vez: a recusa e o "copiado" saem de cena com o tempo.
// Uma recusa repetida (o host manda de novo a cada clique) recomeça o tempo; uma mensagem só com a caixa nova não mexe nele
interface Snapshot {
  info: PhoneTransferInfo
  at: number
}
let current: Snapshot = { info: EMPTY_TRANSFER, at: 0 }
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'phoneTransfer') return
  const info = parseTransferMessage(message)
  const sameOut = JSON.stringify(info.out) === JSON.stringify(current.info.out)
  const onlyInbox = info.inbox.length !== current.info.inbox.length || info.inbox[0]?.id !== current.info.inbox[0]?.id
  current = { info, at: sameOut && onlyInbox ? current.at : Date.now() }
  listeners.forEach((listener) => listener())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Tela Note › Celular: estado do envio, o que o celular mandou e as ações [Mandar o texto copiado], [Mandar arquivo…] e [Cancelar]. O texto e o caminho do arquivo nunca passam por aqui: o host lê a área de transferência e escolhe o arquivo */
export function usePhoneTransfer() {
  const snapshot = useSyncExternalStore(subscribe, () => current)
  const sendClip = useCallback(() => send({ type: 'phoneClipSend' }), [])
  // Arquivo: [Mandar arquivo…] pede ao host a caixa de escolher do Windows (o caminho nunca passa por aqui); [Cancelar] apaga o link na ponte
  const sendPick = useCallback(() => send({ type: 'phoneSendPick' }), [])
  const cancelFile = useCallback(() => send({ type: 'phoneSendCancel' }), [])
  return { info: snapshot.info, at: snapshot.at, sendClip, sendPick, cancelFile }
}

/** Só o estado (o ponto do botão na aba Note): sem a ação */
export function usePhoneTransferInfo(): PhoneTransferInfo {
  return useSyncExternalStore(subscribe, () => current).info
}

// Ids que a interface já viu na caixa: um texto só ganha cartão uma vez
const seenInbox = new Set<string>()

/**
 * Cartão do notch "Texto do celular copiado · N caracteres": o texto que o celular mandou acabou de ir para a área de transferência do PC.
 * Fica CLIP_CARD_MS e some; só o que chegou agora (a interface que reabre com a caixa cheia não repete). `allowed` false (Modo Jogo) descarta na hora
 */
export function usePhoneClipCard(allowed = true): PhoneTransferInboxItem | null {
  const [item, setItem] = useState<PhoneTransferInboxItem | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'phoneTransfer') return
        const fresh = freshInboxItem(parseTransferMessage(message).inbox, seenInbox, Date.now())
        if (fresh) setItem(fresh)
      }),
    [],
  )

  const id = item?.id
  useEffect(() => {
    if (id === undefined) return
    const timer = window.setTimeout(() => setItem(null), CLIP_CARD_MS)
    return () => window.clearTimeout(timer)
  }, [id])

  return allowed ? item : null
}
