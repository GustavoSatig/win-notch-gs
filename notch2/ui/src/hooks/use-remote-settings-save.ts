import { useCallback, useEffect, useRef, useState } from 'react'
import { send } from '../lib/bridge'
import { applyPatch, mergePatch, type PhoneSettingsPatch } from '../lib/remote-settings'
import type { NotchSettings } from '../lib/settings'
import { useNotchSettings } from './use-notch-settings'

// Ajustes do notch pelo celular: manda só as chaves que mudaram (notchConfigPatch, juntando rajadas em 400 ms), mostra o valor novo na hora e confere
// se o PC confirmou (chegou um notchConfig novo). Sem confirmação em 5 s o valor volta e aparece o aviso.

/** Junta o que o celular pede por perto (uma rajada vira um pedido só) */
export const SETTINGS_GATHER_MS = 400
/** Sem um notchConfig novo depois do pedido, o PC não recebeu */
export const SETTINGS_ACK_MS = 5000
export const NOT_ARRIVED_TEXT = 'Não chegou ao PC. Tente de novo.'

export interface RemoteSave {
  /** ajustes do PC com os pedidos ainda não confirmados por cima */
  shown: NotchSettings
  change: (patch: PhoneSettingsPatch, options?: { confirm?: boolean }) => void
  failed: boolean
}

export function useRemoteSettingsSave(): RemoteSave {
  const { settings } = useNotchSettings()
  const [queued, setQueued] = useState<PhoneSettingsPatch | null>(null)
  const [inflight, setInflight] = useState<PhoneSettingsPatch | null>(null)
  const [failed, setFailed] = useState(false)
  const queuedRef = useRef<PhoneSettingsPatch | null>(null)
  const confirmRef = useRef(false)
  const gather = useRef<number | null>(null)
  const ack = useRef<number | null>(null)
  const sentFor = useRef<NotchSettings | null>(null) // os ajustes que valiam quando o pedido saiu; mudou = o PC respondeu
  const latest = useRef(settings)
  useEffect(() => {
    latest.current = settings
  })

  const clearTimers = () => {
    if (gather.current !== null) window.clearTimeout(gather.current)
    if (ack.current !== null) window.clearTimeout(ack.current)
    gather.current = ack.current = null
  }
  useEffect(() => clearTimers, [])

  const flush = useCallback(() => {
    gather.current = null
    const patch = queuedRef.current
    if (!patch) return
    queuedRef.current = null
    const confirm = confirmRef.current
    confirmRef.current = false
    setQueued(null)
    setInflight((cur) => mergePatch(cur, patch))
    sentFor.current = latest.current
    send({ type: 'notchConfigPatch', patch }, confirm ? { confirm: true } : undefined)
    if (ack.current !== null) window.clearTimeout(ack.current)
    ack.current = window.setTimeout(() => {
      ack.current = null
      setInflight(null)
      setFailed(true)
    }, SETTINGS_ACK_MS)
  }, [])

  const change = useCallback(
    (patch: PhoneSettingsPatch, options?: { confirm?: boolean }) => {
      setFailed(false)
      queuedRef.current = mergePatch(queuedRef.current, patch)
      setQueued(queuedRef.current)
      if (options?.confirm) confirmRef.current = true
      if (gather.current !== null) window.clearTimeout(gather.current)
      gather.current = window.setTimeout(flush, options?.confirm ? 0 : SETTINGS_GATHER_MS)
    },
    [flush],
  )

  // Chegou um notchConfig novo depois do pedido: o PC respondeu (a camada some e vale o valor dele)
  useEffect(() => {
    if (sentFor.current !== null && settings !== sentFor.current) {
      sentFor.current = null
      if (ack.current !== null) window.clearTimeout(ack.current)
      ack.current = null
      setInflight(null)
    }
  }, [settings])

  return { shown: applyPatch(applyPatch(settings, inflight), queued), change, failed }
}
