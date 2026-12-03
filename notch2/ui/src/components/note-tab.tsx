import { useState } from 'react'
import { DevicePanel, type DeviceActions } from './device-panel'
import { GameConfigView } from './game-config'
import { SoundView } from './sound-view'
import type { DeviceControls, SystemStats } from '../lib/device'

interface NoteTabProps {
  controls: DeviceControls | null
  system: SystemStats | null
  actions: DeviceActions
  images: ReadonlyMap<string, string>
}

// Aba "Note": controles + sistema, a tela de som ou a config do Modo Jogo (volta ao normal quando o painel fecha)
export function NoteTab({ controls, system, actions, images }: NoteTabProps) {
  const [view, setView] = useState<'main' | 'game' | 'sound'>('main')
  const back = () => setView('main')
  if (view === 'game') return <GameConfigView images={images} onBack={back} />
  if (view === 'sound') return <SoundView controls={controls} actions={actions} images={images} onBack={back} />
  return (
    <DevicePanel controls={controls} system={system} actions={actions} onConfigureGame={() => setView('game')} onOpenSound={() => setView('sound')} />
  )
}
