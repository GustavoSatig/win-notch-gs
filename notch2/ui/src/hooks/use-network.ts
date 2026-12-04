import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { JoinRequest, JoinResult, NetworkState } from '../lib/network'

const CONNECT_TIMEOUT_MS = 15_000 // "Conectando…" some se a rede não entrar nesse tempo
const SCAN_ASK_MS = 8_000 // o spinner de "Buscar" não passa disso mesmo se o host não responder

// Tela "Rede": o host lê placas, ping e redes Wi-Fi só enquanto ela está aberta
export function useNetwork() {
  const [state, setState] = useState<NetworkState | null>(null)
  const [connecting, setConnecting] = useState<string | null>(null)
  const [joinResult, setJoinResult] = useState<JoinResult | null>(null)
  const [asked, setAsked] = useState(false)
  const sawScanning = useRef(false)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'network') {
          setState(message)
          if (message.scanning) sawScanning.current = true
          else if (sawScanning.current) {
            sawScanning.current = false
            setAsked(false)
          }
        }
        if (message.type === 'wifiJoinResult') {
          setConnecting(null)
          setJoinResult({ ssid: message.ssid, ok: message.ok, reason: message.reason })
        }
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

  // "Buscar": o spinner liga na hora e desliga quando o host avisa que acabou (ou no tempo máximo)
  useEffect(() => {
    if (!asked) return
    const timer = window.setTimeout(() => setAsked(false), SCAN_ASK_MS)
    return () => window.clearTimeout(timer)
  }, [asked])

  const connect = useCallback((name: string) => {
    setConnecting(name)
    send({ type: 'wifiConnect', name })
  }, [])

  const scan = useCallback(() => {
    setAsked(true)
    send({ type: 'wifiScan' })
  }, [])

  // Rede nova (aberta, com senha ou oculta): a senha vai direto ao host e não fica guardada aqui
  const join = useCallback((request: JoinRequest) => {
    setJoinResult(null)
    setConnecting(request.ssid)
    send({ type: 'wifiJoin', ...request })
  }, [])

  const forget = useCallback((ssid: string) => send({ type: 'wifiForget', ssid }), [])
  const clearJoinResult = useCallback(() => setJoinResult(null), [])

  return { state, connecting: pending, connect, scanning: asked || Boolean(state?.scanning), scan, join, forget, joinResult, clearJoinResult }
}
