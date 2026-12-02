import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { GameConfig, GameSettings } from '../lib/device'

// Modo Jogo ativo? (o host confere a cada 1 s)
export function useGameMode() {
  const [on, setOn] = useState(false)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'game') setOn(message.on)
      }),
    [],
  )
  return on
}

// Config do Modo Jogo: pede ao host ao abrir; cada mudança salva na hora (sem botão "salvar")
export function useGameConfig() {
  const [config, setConfig] = useState<GameConfig | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'gameConfig') setConfig(message)
      }),
    [],
  )
  useEffect(() => send({ type: 'gameConfig' }), [])

  const save = useCallback((next: GameSettings) => {
    setConfig((c) => (c ? { ...c, ...next } : c))
    send({ type: 'gameConfigSave', ...next })
  }, [])

  return { config, save }
}
