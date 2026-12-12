import { useCallback, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { NO_SCREEN_SHARE, parseInputShare, parseScreenShare, SCREEN_CARD_MS, type ScreenShare } from '../lib/screen-share'

// O celular está vendo (ou controlando) a tela do PC? O host manda screenShare no ready e a cada mudança. Fica no módulo: o chip e o cartão leem o mesmo estado.
// O cartão abre sozinho quando começa uma sessão (nova ou de "Continuar vendo") e quando o controle liga, e fecha em SCREEN_CARD_MS; trocar de tela dentro
// da sessão ou desligar o controle não reabre
interface Snapshot {
  share: ScreenShare
  /** cartão "O celular está vendo a tela" aberto */
  card: boolean
}

let snapshot: Snapshot = { share: NO_SCREEN_SHARE, card: false }
// Duas fontes viram o mesmo aviso: ver/controlar a tela (screenShare) e touchpad e teclado sem tela (inputShare); a da tela vale quando as duas estão ligadas
let screenPart: ScreenShare = NO_SCREEN_SHARE
let inputPart: ScreenShare = NO_SCREEN_SHARE
let cardTimer = 0
const listeners = new Set<() => void>()

const publish = (next: Snapshot) => {
  snapshot = next
  listeners.forEach((l) => l())
}

const closeCard = () => {
  window.clearTimeout(cardTimer)
  if (snapshot.card) publish({ ...snapshot, card: false })
}

const openCard = () => {
  window.clearTimeout(cardTimer)
  cardTimer = window.setTimeout(closeCard, SCREEN_CARD_MS)
  if (!snapshot.card) publish({ ...snapshot, card: true })
}

onHostMessage((message) => {
  if (message.type === 'screenShare') screenPart = parseScreenShare(message)
  else if (message.type === 'inputShare') inputPart = parseInputShare(message)
  else return
  const share = screenPart.on ? screenPart : inputPart
  const before = snapshot.share
  if (before.on === share.on && before.until === share.until && before.screen === share.screen && before.control === share.control && before.mode === share.mode) return
  const newSession = share.on && (!before.on || before.until !== share.until || before.mode !== share.mode)
  const controlStarted = share.on && share.control && !before.control
  publish({ share, card: share.on ? snapshot.card : false })
  if (newSession || controlStarted) openCard()
  else if (!share.on) window.clearTimeout(cardTimer)
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Estado do aviso "Tela vista" e as ações: reabrir o cartão, fechá-lo e parar a sessão do celular (o host corta e manda on: false) */
export function useScreenShare() {
  const { share, card } = useSyncExternalStore(subscribe, () => snapshot)
  const stop = useCallback(() => {
    // corta as duas fontes (o host ignora a que não está aberta)
    send({ type: 'screenShareStop' })
    send({ type: 'inputShareStop' })
  }, [])
  return { share, card: share.on && card, showCard: openCard, hideCard: closeCard, stop }
}
