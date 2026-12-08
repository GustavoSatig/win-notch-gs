import { useEffect, useState } from 'react'
import { DevicePanel, type DeviceActions } from './device-panel'
import { GameConfigView } from './game-config'
import { SoundView } from './sound-view'
import { NetworkView } from './network-view'
import { BackgroundView } from './background-view'
import { BluetoothView } from './bluetooth-view'
import { DockerView } from './docker-view'
import { useDockerInstalled } from '../hooks/use-docker'
import { useModule } from '../hooks/use-modules'
import { useCan } from '../hooks/use-capabilities'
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
  /** pedido para abrir uma tela (ex.: chip de CPU/RAM → Segundo plano); só um pedido com chave nova abre */
  request?: { view: 'background'; key: number }
}

type NoteView = 'main' | 'game' | 'sound' | 'network' | 'bluetooth' | 'docker' | 'background'

// Último pedido já atendido: a aba desmonta quando o painel fecha ou troca de aba, e o pedido continua guardado no notch
let handledRequest = 0

// Aba "Note": controles + sistema, as telas de som, rede, Bluetooth, Docker e segundo plano ou a config do Modo Jogo (volta ao normal quando o painel fecha)
export function NoteTab({ controls, system, actions, images, accessories, onTyping = noTyping, request }: NoteTabProps) {
  const canBackground = useCan('background') // sem a lista de apps em segundo plano o pedido fica na tela principal
  const fresh = request && request.key > handledRequest && canBackground ? request.view : null
  const [view, setView] = useState<NoteView>(fresh ?? 'main')
  // Pedido novo com a aba já aberta: troca de tela
  const [seenRequest, setSeenRequest] = useState(request?.key)
  if (request && request.key !== seenRequest) {
    setSeenRequest(request.key)
    if (canBackground && request.key > handledRequest) setView(request.view)
  }
  useEffect(() => {
    if (request) handledRequest = Math.max(handledRequest, request.key)
  }, [request])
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
