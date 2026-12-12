import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { BluetoothFound, BluetoothPairState } from '../lib/bluetooth-pair'

const HOST_ANSWER_MS = 6_000 // o host responde ao btPair na hora; sem resposta (pedido ignorado), o "pareando" vira falha

// Subtela "Parear novo": ao abrir pede a busca ao host (30 s); ao sair cancela o que estiver em andamento e para a busca
export function useBluetoothPair() {
  const [found, setFound] = useState<BluetoothFound>({ scanning: true, devices: [] })
  const [pair, setPair] = useState<BluetoothPairState | null>(null)
  const askTimer = useRef<number | undefined>(undefined)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'btFound') setFound({ scanning: message.scanning, devices: Array.isArray(message.devices) ? message.devices : [] })
        if (message.type === 'btPairState') {
          window.clearTimeout(askTimer.current)
          setPair({ id: message.id, stage: message.stage, pin: message.pin ?? null, reason: message.reason ?? null })
        }
      }),
    [],
  )
  useEffect(() => () => window.clearTimeout(askTimer.current), [])
  useEffect(() => {
    send({ type: 'btScan', on: true })
    return () => {
      send({ type: 'btPairCancel' })
      send({ type: 'btScan', on: false })
    }
  }, [])

  // Procura de novo: o "procurando" liga na hora; o host manda a lista nova
  const scan = useCallback(() => {
    window.clearTimeout(askTimer.current)
    setPair(null)
    setFound((f) => ({ ...f, scanning: true }))
    send({ type: 'btScan', on: true })
  }, [])

  // Parear: a tela mostra "pareando" na hora; o host confirma e acompanha as etapas
  const start = useCallback((id: string) => {
    setPair({ id, stage: 'pairing', pin: null, reason: null })
    window.clearTimeout(askTimer.current)
    askTimer.current = window.setTimeout(() => setPair((p) => (p && p.id === id && p.stage === 'pairing' ? { ...p, stage: 'failed', reason: 'failed' } : p)), HOST_ANSWER_MS)
    send({ type: 'btPair', id })
  }, [])

  // "O PIN confere?": volta a "pareando" na hora
  const answer = useCallback((id: string, accept: boolean) => {
    setPair((p) => (p && p.id === id ? { ...p, stage: 'pairing', pin: null } : p))
    send({ type: 'btPairAnswer', id, accept })
  }, [])

  // Desistir: cancela no host e volta a procurar
  const cancel = useCallback(() => {
    send({ type: 'btPairCancel' })
    scan()
  }, [scan])

  return { found, pair, scan, start, answer, cancel }
}
