import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { NetworkState } from '../lib/network'

const CONNECT_TIMEOUT_MS = 15_000 // "Conectando…" some se a rede não entrar nesse tempo

// Tela "Rede": o host lê placas, ping e redes Wi-Fi só enquanto ela está aberta
export function useNetwork() {
  const [state, setState] = useState<NetworkState | null>(null)
  const [connecting, setConnecting] = useState<string | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'network') setState(message)
      }),
    [],
  )
  useEffect(() => {
    send({ type: 'netWatch', on: true })
    return () => send({ type: 'netWatch', on: false })
  }, [])

  // "Conectando…" até a rede pedida virar a atual (ou até o tempo acabar)
  const current = state?.wifi.connected ? state.wifi.ssid : null
  const pending = connecting && connecting !== current ? connecting : null
  useEffect(() => {
    if (!connecting) return
    const timer = window.setTimeout(() => setConnecting(null), CONNECT_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [connecting])

  const connect = useCallback((name: string) => {
    setConnecting(name)
    send({ type: 'wifiConnect', name })
  }, [])

  return { state, connecting: pending, connect }
}
