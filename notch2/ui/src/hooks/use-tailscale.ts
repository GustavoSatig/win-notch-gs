import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { describeTailscale, EMPTY_TAILSCALE, parseTailscaleMessage, pressTailscale, type TailscaleInfo, type TailscaleView } from '../lib/tailscale'
import { usePhoneInfo } from './use-phone'

// Estado do Tailscale que o host mandou. Fica no módulo: as duas telas (fileira da aba Note e Ajustes › Celular) mostram o mesmo estado na hora
let current: TailscaleInfo = EMPTY_TAILSCALE
let watchers = 0
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'tailscale') return
  current = parseTailscaleMessage(message)
  listeners.forEach((listener) => listener())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Liga a leitura do host só enquanto alguma tela precisa dela (a primeira liga, a última desliga) */
function useWatch() {
  useEffect(() => {
    if (watchers++ === 0) send({ type: 'tailscaleWatch', on: true })
    return () => {
      if (--watchers === 0) send({ type: 'tailscaleWatch', on: false })
    }
  }, [])
}

export interface TailscaleSwitch {
  info: TailscaleInfo
  view: TailscaleView
  /** pedindo confirmação para desligar (celular ligado nos Ajustes) */
  confirming: boolean
  /** aperta a chave: liga, desliga ou abre a confirmação */
  press: () => void
  /** confirma o desligamento */
  confirm: () => void
  cancel: () => void
}

/** A chave do Tailscale: estado, aperto (com confirmação ao desligar com o celular ligado) */
export function useTailscale(): TailscaleSwitch {
  useWatch()
  const info = useSyncExternalStore(subscribe, () => current)
  const phone = usePhoneInfo()
  const phoneOn = phone.available || phone.reason === 'starting' || phone.reason === 'error' // reason off/node = celular desligado
  const [asked, setAsked] = useState(false)
  const view = describeTailscale(info)
  // Mudou de estado (ou a chave deixou de poder ser desligada): a confirmação some
  const confirming = asked && view.next === 'off'

  const press = useCallback(() => {
    const action = pressTailscale(view, phoneOn)
    if (action === 'on') send({ type: 'tailscaleSet', on: true })
    else if (action === 'off') send({ type: 'tailscaleSet', on: false })
    else if (action === 'confirm') setAsked(true)
  }, [view, phoneOn])
  const confirm = useCallback(() => {
    setAsked(false)
    send({ type: 'tailscaleSet', on: false })
  }, [])
  const cancel = useCallback(() => setAsked(false), [])

  return { info, view, confirming, press, confirm, cancel }
}
