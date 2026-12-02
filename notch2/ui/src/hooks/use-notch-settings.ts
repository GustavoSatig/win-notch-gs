import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { DEFAULT_SETTINGS, type MiniSystem, type NotchSettings } from '../lib/settings'

// Ajustes do notch: o host manda ao iniciar; cada mudança salva na hora (sem botão "salvar")
export function useNotchSettings() {
  const [settings, setSettings] = useState<NotchSettings>(DEFAULT_SETTINGS)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'notchConfig') setSettings({ size: message.size, display: message.display, closed: message.closed })
      }),
    [],
  )
  useEffect(() => send({ type: 'notchConfig' }), [])

  const save = useCallback((next: NotchSettings) => {
    setSettings(next)
    send({ type: 'notchConfigSave', ...next })
  }, [])

  return { settings, save }
}

// CPU e RAM para o chip do notch fechado (o host só manda com o item "sistema" ligado)
export function useMiniSystem() {
  const [stats, setStats] = useState<MiniSystem | null>(null)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'miniSystem') setStats({ cpu: message.cpu, ram: message.ram })
      }),
    [],
  )
  return stats
}
