import { useState } from 'react'
import { DevicePanel, type DeviceActions } from './device-panel'
import { GameConfigView } from './game-config'
import type { DeviceControls, SystemStats } from '../lib/device'

interface NoteTabProps {
  controls: DeviceControls | null
  system: SystemStats | null
  actions: DeviceActions
  images: ReadonlyMap<string, string>
}

// Aba "Note": controles + sistema, ou a config do Modo Jogo (volta ao normal quando o painel fecha)
export function NoteTab({ controls, system, actions, images }: NoteTabProps) {
  const [view, setView] = useState<'main' | 'game'>('main')
  if (view === 'game') return <GameConfigView images={images} onBack={() => setView('main')} />
  return <DevicePanel controls={controls} system={system} actions={actions} onConfigureGame={() => setView('game')} />
}
