import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { GameOpenApp, GameSettings } from '../lib/device'
import { normalizeGameConfig, type GameConfigState } from '../lib/game-apps'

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

// O que a tela guarda por conta própria: "Abrir ao ligar" tem a lista com nomes, não só os ids
export type GameSaveSettings = Omit<GameSettings, 'openApps'>

// Config do Modo Jogo: pede ao host ao abrir; cada mudança salva na hora (sem botão "salvar")
export function useGameConfig() {
  const [config, setConfig] = useState<GameConfigState | null>(null)
  const latest = useRef<GameConfigState | null>(null)
  useEffect(() => {
    latest.current = config
  }, [config])

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'gameConfig') setConfig(normalizeGameConfig(message))
      }),
    [],
  )
  useEffect(() => send({ type: 'gameConfig' }), [])

  // Todo save leva os ids de "Abrir ao ligar" (o host regrava a seção inteira); sem a função no host, o campo nem vai
  const save = useCallback((next: GameSaveSettings, open?: GameOpenApp[]) => {
    const current = latest.current
    const list = open ?? current?.openApps ?? []
    const message = current?.canOpenApps ? { ...next, openApps: list.map((a) => a.id) } : next
    setConfig((c) => (c ? { ...c, ...next, openApps: list } : c))
    send({ type: 'gameConfigSave', ...message })
  }, [])

  return { config, save }
}
