import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { BluetoothState } from '../lib/bluetooth'

// Tela "Bluetooth": o host lê os pareados e o rádio só enquanto ela está aberta
export function useBluetooth() {
  const [state, setState] = useState<BluetoothState | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'bluetooth') setState({ radio: message.radio, devices: Array.isArray(message.devices) ? message.devices : [] })
      }),
    [],
  )
  useEffect(() => {
    send({ type: 'btWatch', on: true })
    return () => send({ type: 'btWatch', on: false })
  }, [])

  // Conectar/desconectar: mostra "Conectando…" na hora; o host confirma na próxima leitura
  const link = useCallback((id: string, on: boolean) => {
    setState((s) => s && { ...s, devices: s.devices.map((d) => (d.id === id && d.canConnect ? { ...d, busy: on ? 'connect' : 'disconnect' } : d)) })
    send({ type: 'btLink', id, on })
  }, [])

  // Rádio: muda na hora (o host relê em seguida)
  const setRadio = useCallback((on: boolean) => {
    setState((s) => s && { ...s, radio: { ...s.radio, on } })
    send({ type: 'radio', kind: 'bluetooth', on })
  }, [])

  return { state, link, setRadio }
}
