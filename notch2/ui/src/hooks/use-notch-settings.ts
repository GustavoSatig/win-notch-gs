import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { DEFAULT_PLACEMENT, DEFAULT_SETTINGS, type GameSummary, type MiniSystem, type NotchSettings, type Placement } from '../lib/settings'

// Ajustes do notch: o host manda ao iniciar; cada mudança salva na hora (sem botão "salvar")
export function useNotchSettings() {
  const [settings, setSettings] = useState<NotchSettings>(DEFAULT_SETTINGS)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'notchConfig') setSettings({ size: message.size, display: message.display, closed: message.closed, sound: message.sound, focusMinutes: message.focusMinutes, hideTaskbar: Boolean(message.hideTaskbar), desktopClick: Boolean(message.desktopClick), meetingAlerts: message.meetingAlerts !== false, autoQueue: message.autoQueue ?? true })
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

// Onde o notch está (topo ou ilha) e se está sendo arrastado; quem move a janela é o host
export function usePlacement() {
  const [placement, setPlacement] = useState<Placement>(DEFAULT_PLACEMENT)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'placement') setPlacement({ dx: message.dx, floating: message.floating, up: message.up, dragging: message.dragging, moved: message.moved, bar: Boolean(message.bar) })
      }),
    [],
  )
  return placement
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

// FPS ao vivo (Modo Jogo, jogo em janela); null = nada medindo
export function useFps() {
  const [fps, setFps] = useState<number | null>(null)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'fps') setFps(message.fps)
      }),
    [],
  )
  return fps
}

// Resumo da última partida em tela cheia (chega quando sai do jogo); clear = dispensar
export function useGameSummary() {
  const [summary, setSummary] = useState<GameSummary | null>(null)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'gameSummary') setSummary({ app: message.app, seconds: message.seconds, avg: message.avg, low: message.low, gpuMax: message.gpuMax })
      }),
    [],
  )
  const clear = useCallback(() => setSummary(null), [])
  return { summary, clear }
}