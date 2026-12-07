import { useState } from 'react'
import { DevicePanel, type DeviceActions } from './device-panel'
import { GameConfigView } from './game-config'
import { SoundView } from './sound-view'
import { NetworkView } from './network-view'
import { BackgroundView } from './background-view'
import { BluetoothView } from './bluetooth-view'
import { DockerView } from './docker-view'
import { useDockerInstalled } from '../hooks/use-docker'
import { useModule } from '../hooks/use-modules'
import type { DeviceControls, SystemStats } from '../lib/device'
import type { Accessory } from '../lib/accessories'

const noTyping = () => {}

interface NoteTabProps {
  controls: DeviceControls | null
  system: SystemStats | null
  actions: DeviceActions
  images: ReadonlyMap<string, string>
  accessories: Accessory[]
  /** campo de texto em uso (segura o painel aberto) */
  onTyping?: (typing: boolean) => void
}

// Aba "Note": controles + sistema, as telas de som, rede, Bluetooth, Docker e segundo plano ou a config do Modo Jogo (volta ao normal quando o painel fecha)
export function NoteTab({ controls, system, actions, images, accessories, onTyping = noTyping }: NoteTabProps) {
  const [view, setView] = useState<'main' | 'game' | 'sound' | 'network' | 'bluetooth' | 'docker' | 'background'>('main')
  const dockerInstalled = useDockerInstalled()
  const dockerModule = useModule('docker') // módulo ligado e docker.exe presente (a capacidade entra no módulo)
  const hasDocker = dockerInstalled && dockerModule
  const back = () => setView('main')
  if (view === 'game') return <GameConfigView images={images} onBack={back} />
  if (view === 'sound') return <SoundView controls={controls} actions={actions} images={images} onBack={back} />
  if (view === 'network') return <NetworkView actions={actions} onBack={back} onTyping={onTyping} />
  if (view === 'background') return <BackgroundView onBack={back} />
  if (view === 'bluetooth') return <BluetoothView actions={actions} onBack={back} />
  if (view === 'docker') return <DockerView actions={actions} onBack={back} />
  return (
    <DevicePanel
      controls={controls}
      system={system}
      actions={actions}
      onConfigureGame={() => setView('game')}
      onOpenSound={() => setView('sound')}
      onOpenNetwork={() => setView('network')}
      onOpenBackground={() => setView('background')}
      onOpenBluetooth={() => setView('bluetooth')}
      onOpenDocker={hasDocker ? () => setView('docker') : undefined}
      accessories={accessories}
    />
  )
}
