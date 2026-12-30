import { useCallback, useEffect, useState } from 'react'
import { isHosted, onHostMessage, send } from '../lib/bridge'
import { DEFAULT_PLACEMENT, DEFAULT_SETTINGS, normalizeSettings, type GameSummary, type MiniPower, type MiniSystem, type NotchSettings, type Placement } from '../lib/settings'

// Ajustes do notch: o host manda ao iniciar; cada mudança salva na hora (sem botão "salvar").
// loaded = false só até a primeira resposta do host: enquanto isso `settings` é o padrão, não o que a pessoa escolheu
export function useNotchSettings() {
  const [settings, setSettings] = useState<NotchSettings>(DEFAULT_SETTINGS)
  const [loaded, setLoaded] = useState(!isHosted)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'notchConfig') return
        setSettings(normalizeSettings(message))
        setLoaded(true)
      }),
    [],
  )
  useEffect(() => send({ type: 'notchConfig' }), [])

  const save = useCallback((next: NotchSettings) => {
    setSettings(next)
    send({ type: 'notchConfigSave', ...next })
  }, [])

  return { settings, save, loaded }
}

// Onde o notch está (topo ou ilha) e se está sendo arrastado; quem move a janela é o host
export function usePlacement() {
  const [placement, setPlacement] = useState<Placement>(DEFAULT_PLACEMENT)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'placement') setPlacement({ dx: message.dx, floating: message.floating, up: message.up, dragging: message.dragging, moved: message.moved, layout: message.layout === 'dock' ? 'dock' : 'notch', edgeGap: typeof message.edgeGap === 'number' ? message.edgeGap : undefined, edge: message.edge === 'top' ? 'top' : undefined })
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

// Bateria para o chip do notch fechado e para os segundos do relógio (o host manda a cada 30 s com um dos dois ligado, e só em máquina com bateria)
export function useMiniPower() {
  const [power, setPower] = useState<MiniPower | null>(null)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'miniPower') setPower({ pct: message.pct, plugged: message.plugged, charging: message.charging })
      }),
    [],
  )
  return power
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