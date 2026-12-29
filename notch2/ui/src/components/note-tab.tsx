import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DevicePanel, type DeviceActions } from './device-panel'
import { GameConfigView } from './game-config'
import { SoundView } from './sound-view'
import { NetworkView } from './network-view'
import { VpnView } from './vpn-view'
import { BackgroundView } from './background-view'
import { BluetoothView } from './bluetooth-view'
import { DockerView } from './docker-view'
import { PrinterView } from './printer-view'
import { PhoneSendCard } from './phone-send-card'
import type { PrinterApi } from '../hooks/use-printer'
import { printerDot } from '../lib/printer'
import { outDot } from '../lib/phone-transfer'
import { usePhoneInfo } from '../hooks/use-phone'
import { usePhoneTransferInfo } from '../hooks/use-phone-transfer'
import { useDockerInstalled } from '../hooks/use-docker'
import { useModule } from '../hooks/use-modules'
import { useEscBack } from '../hooks/use-esc-back'
import { useCan } from '../hooks/use-capabilities'
import { useRemote } from '../hooks/use-remote'
import type { DeviceControls, SystemStats } from '../lib/device'
import type { Accessory } from '../lib/accessories'
import { cancelControlDrag } from '../lib/control-drag'
import { DEFAULT_CONTROL_LAYOUT, type ControlLayout } from '../lib/control-layout'
import type { ButtonApps } from '../lib/button-apps'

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
  request?: { view: 'background' | 'printer'; key: number }
  /** impressora 3D (estado do host e ações) */
  printer: PrinterApi
  /** desenho da aba (o que fica escondido e a ordem); sem ele vale o padrão */
  layout?: ControlLayout
  /** modo de edição ligado pelo lápis do cabeçalho (só no PC) */
  editing?: boolean
  /** o Esc saiu da edição */
  onExitEditing?: () => void
  /** cada mudança de desenho já vem pronta para salvar */
  onLayoutChange?: (next: ControlLayout) => void
  /** app que Config., Tarefas e Captura abrem e como trocar (selo "app" da edição) */
  buttonApps?: ButtonApps
  onButtonAppsChange?: (next: ButtonApps) => void
  /** altura que a aba pede ao painel (px); null = altura cheia: edição, folha aberta ou uma tela interna (Som, Rede...). Só no PC */
  onContentHeight?: (height: number | null) => void
}

type NoteView = 'main' | 'game' | 'sound' | 'network' | 'vpn' | 'bluetooth' | 'docker' | 'background' | 'printer' | 'phone'

// Último pedido já atendido: a aba desmonta quando o painel fecha ou troca de aba, e o pedido continua guardado no notch
let handledRequest = 0

// Aba "Note": controles + sistema, as telas de som, rede, VPNs, Bluetooth, Docker e segundo plano ou a config do Modo Jogo (volta ao normal quando o painel fecha)
export function NoteTab({ controls, system, actions, images, accessories, onTyping = noTyping, request, printer, layout = DEFAULT_CONTROL_LAYOUT, editing = false, onExitEditing, onLayoutChange, buttonApps, onButtonAppsChange, onContentHeight }: NoteTabProps) {
  const remote = useRemote()
  const canBackground = useCan('background') // sem a lista de apps em segundo plano o pedido fica na tela principal
  const printerModule = useModule('printer') // módulo ligado e capacidade disponível
  // Cada tela só atende o pedido se o que ela precisa existe
  const canOpen = (v: 'background' | 'printer') => (v === 'background' ? canBackground : printerModule)
  const fresh = request && request.key > handledRequest && canOpen(request.view) ? request.view : null
  const [view, setView] = useState<NoteView>(fresh ?? 'main')
  // Pedido novo com a aba já aberta: troca de tela
  const [seenRequest, setSeenRequest] = useState(request?.key)
  if (request && request.key !== seenRequest) {
    setSeenRequest(request.key)
    if (canOpen(request.view) && request.key > handledRequest) setView(request.view)
  }
  useEffect(() => {
    if (request) handledRequest = Math.max(handledRequest, request.key)
  }, [request])
  // Celular: a tela de mandar o texto copiado só existe com a ponte de pé e ao menos um aparelho pareado
  const phone = usePhoneInfo()
  const phoneDevices = phone.available && phone.state ? phone.state.devices : []
  const hasPhone = phoneDevices.length > 0
  const transfer = usePhoneTransferInfo()
  const dockerInstalled = useDockerInstalled()
  const dockerModule = useModule('docker') // módulo ligado e docker.exe presente (a capacidade entra no módulo)
  const hasDocker = dockerInstalled && dockerModule
  const back = () => setView('main')
  // Esc numa tela de detalhe volta para a principal (o 2º Esc fecha o notch); com um campo em foco o campo cuida.
  // Na config do Modo Jogo o Esc primeiro fecha a escolha de app (gameEsc devolve true), só depois volta
  const gameEsc = useRef<(() => boolean) | null>(null)
  useEscBack(view !== 'main', view === 'game' ? () => (gameEsc.current?.() ? undefined : back()) : back)
  // Esc na edição: cancela o arrasto em andamento; sem arrasto, sai da edição (o 2º Esc fecha o notch)
  useEscBack(editing, () => {
    if (!cancelControlDrag()) onExitEditing?.()
  })
  // Editar sempre na tela principal: uma tela interna (Som, Rede...) volta para ela
  if (editing && view !== 'main') setView('main')
  // Módulo desligado com a tela da impressora aberta: volta para a principal
  if (view === 'printer' && !printerModule) setView('main')
  // Celular desligado ou desconectado com a tela aberta: volta para a principal
  if (view === 'phone' && !hasPhone) setView('main')
  // No celular essas telas não existem (config do Modo Jogo, Rede, Segundo plano e o envio de texto são coisa do PC)
  if (remote && (view === 'game' || view === 'network' || view === 'vpn' || view === 'background' || view === 'phone')) setView('main')
  // Tela interna: o painel fica na altura cheia (a principal, DevicePanel, conta a dela ao voltar)
  const inner = view !== 'main'
  useLayoutEffect(() => {
    if (inner && !remote) onContentHeight?.(null)
  }, [inner, remote, onContentHeight])
  if (view === 'game') return <GameConfigView images={images} onBack={back} escRef={gameEsc} />
  if (view === 'sound') return <SoundView controls={controls} actions={actions} images={images} onBack={back} />
  if (view === 'network') return <NetworkView actions={actions} onBack={back} onTyping={onTyping} />
  if (view === 'vpn') return <VpnView onBack={back} onTyping={onTyping} />
  if (view === 'background') return <BackgroundView onBack={back} />
  if (view === 'bluetooth') return <BluetoothView actions={actions} onBack={back} onTyping={onTyping} />
  if (view === 'docker') return <DockerView actions={actions} onBack={back} />
  if (view === 'printer' && printerModule) return <PrinterView printer={printer} onBack={back} />
  if (view === 'phone' && hasPhone) return <PhoneSendCard devices={phoneDevices} onBack={back} />
  return (
    <DevicePanel
      controls={controls}
      system={system}
      actions={actions}
      onConfigureGame={() => setView('game')}
      onOpenSound={() => setView('sound')}
      onOpenNetwork={() => setView('network')}
      onOpenVpn={remote ? undefined : () => setView('vpn')}
      onOpenBackground={() => setView('background')}
      onOpenBluetooth={() => setView('bluetooth')}
      onOpenDocker={hasDocker ? () => setView('docker') : undefined}
      onOpenPrinter={printerModule ? () => setView('printer') : undefined}
      printerDot={printerDot(printer.state)}
      printerIdle={printer.state.status === 'unconfigured'}
      onOpenPhone={hasPhone ? () => setView('phone') : undefined}
      phoneDot={hasPhone ? outDot(transfer.out) : null}
      accessories={accessories}
      phoneDevices={remote ? undefined : phoneDevices}
      layout={layout}
      editing={editing && !remote}
      onLayoutChange={onLayoutChange}
      buttonApps={buttonApps}
      onButtonAppsChange={onButtonAppsChange}
      onTyping={onTyping}
      onContentHeight={remote ? undefined : onContentHeight}
    />
  )
}
