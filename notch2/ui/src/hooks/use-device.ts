import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { normalizeControls, normalizeSystem, type DeviceControls, type SystemStats } from '../lib/device'

// Controles e sistema: o host só lê enquanto "watch" for true (aba Note na tela)
export function useDevice(watch: boolean) {
  const [controls, setControls] = useState<DeviceControls | null>(null)
  const [system, setSystem] = useState<SystemStats | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'controls') setControls(normalizeControls(message))
        else if (message.type === 'system') setSystem(normalizeSystem(message))
      }),
    [],
  )

  useEffect(() => {
    if (!watch) return
    send({ type: 'deviceWatch', on: true })
    return () => send({ type: 'deviceWatch', on: false })
  }, [watch])

  // Mudança otimista: a interface responde na hora; a próxima leitura do host confirma
  // (mudança pode ser um objeto ou uma função do estado atual)
  const patch = useCallback(
    (change: Partial<DeviceControls> | ((c: DeviceControls) => Partial<DeviceControls>)) =>
      setControls((c) => (c ? { ...c, ...(typeof change === 'function' ? change(c) : change) } : c)),
    [],
  )

  return { controls, system, patch }
}
