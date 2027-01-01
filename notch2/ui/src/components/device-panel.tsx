import { Fragment, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  Activity,
  Battery,
  BatteryCharging,
  Bluetooth,
  ChevronRight,
  BluetoothOff,
  Container,
  Cpu,
  Gamepad2,
  Gauge,
  Keyboard,
  Layers,
  Leaf,
  ListChecks,
  LoaderCircle,
  Lock,
  MemoryStick,
  Plug,
  Printer,
  Scissors,
  Settings,
  Smartphone,
  Sun,
  Volume1,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react'
import { Slider } from './slider'
import { useCan, usePlatform } from '../hooks/use-capabilities'
import { useRemote } from '../hooks/use-remote'
import { useNow } from '../hooks/use-now'
import { ControlHeightContext, useReportContent, type ContentValue } from '../hooks/use-control-height'
import { useLaunchNotice, useLaunchOptions } from '../hooks/use-launch-info'
import { AccessoryCell, PhoneBatteryCell } from './accessories'
import { EditSlot, SizedGroup, type ControlEdit } from './control-edit'
import { ButtonAppSheet } from './button-app-sheet'
import { QuickToggles } from './quick-toggles'
import { useConnectionPills } from '../hooks/use-connection-pills'
import { GAP, GroupTitle, StatCell, SYSTEM_ICON } from './system-cells'
import type { Accessory } from '../lib/accessories'
import { newestBattery, type PhoneDevice } from '../lib/phone'
import { toolRows, type ToolId } from '../lib/central'
import { buttonTitle, isButtonTarget, setButtonApp, type ButtonApps, type ButtonApp, type ButtonTarget } from '../lib/button-apps'
import { arrangeGroup, layoutRows, powerKind, type ControlItemId, type ControlLayout } from '../lib/control-layout'
import { GROW, TITLE_H, blockGrid, heightForInner, leftHeight, rightHeight, soloConnection, soloStat } from '../lib/control-size'
import { type AvellMode, type DeviceControls, type LaunchTarget, type PowerMode, type RadioKind, type SystemStats } from '../lib/device'

// Anel de foco do teclado nos botões do painel
const FOCUS = 'focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'

export interface DeviceActions {
  brightness: (value: number) => void
  volume: (value: number) => void
  mute: (on: boolean) => void
  radio: (kind: RadioKind, on: boolean) => void
  gameMode: (on: boolean) => void
  avell: (mode: AvellMode) => void
  powerMode: (mode: PowerMode) => void
  launch: (target: LaunchTarget) => void
  keyboardLayout: (id: string) => void
}

// Aba "Controle" (id `device`): à esquerda o que liga e desliga (sliders, blocos, Conexões); à direita o Sistema (energia, números, ferramentas com nome)
interface DevicePanelProps {
  controls: DeviceControls | null
  system: SystemStats | null
  actions: DeviceActions
  onConfigureGame: () => void
  onOpenSound: () => void
  onOpenNetwork: () => void
  onOpenBluetooth: () => void
  onOpenBackground: () => void
  /** a pílula VPN abre a tela de VPNs; sem ela abre a folha com a lista, na coluna da direita */
  onOpenVpn?: () => void
  /** tela Docker (só com docker.exe instalado) */
  onOpenDocker?: () => void
  /** tela Impressora 3D (módulo ligado; aparece até sem o octoprint.json: é o caminho até "Configurar") */
  onOpenPrinter?: () => void
  /** ponto do botão da impressora (aquecida e parada, imprimindo, erro); null = sem ponto */
  printerDot?: { color: string; label: string } | null
  /** falta configurar a impressora: ícone apagado */
  printerIdle?: boolean
  /** tela Celular (mandar o texto copiado): só com o celular ligado e ao menos um aparelho pareado */
  onOpenPhone?: () => void
  /** ponto do botão do celular (esperando o celular pegar o texto); null = sem ponto */
  phoneDot?: { color: string; label: string } | null
  accessories: Accessory[]
  /** aparelhos pareados do celular: a bateria da leitura mais nova entra no cartão Sistema (sem leitura, nada aparece) */
  phoneDevices?: readonly PhoneDevice[]
  /** desenho da aba (o que fica escondido e a ordem); no celular vem do espelho do PC */
  layout: ControlLayout
  /** modo de edição (lápis do cabeçalho; nunca no celular) */
  editing: boolean
  /** cada mudança já vem pronta para salvar */
  onLayoutChange?: (next: ControlLayout) => void
  /** app que Config., Tarefas e Captura abrem (escolhido no selo "app" da edição) e como trocar; no celular nunca vem */
  buttonApps?: ButtonApps
  onButtonAppsChange?: (next: ButtonApps) => void
  /** arrastando um item: o painel não fecha se o mouse sair */
  onTyping?: (typing: boolean) => void
  /** altura que o painel pede para o que está à mostra (px); null = altura cheia (edição, folha aberta). Só no PC; o notch usa quando o painel abre para baixo */
  onContentHeight?: (height: number | null) => void
}

export function DevicePanel({ controls, system, actions, onConfigureGame, onOpenSound, onOpenNetwork, onOpenBluetooth, onOpenBackground, onOpenVpn, onOpenDocker, onOpenPrinter, printerDot, printerIdle, onOpenPhone, phoneDot, accessories, phoneDevices, layout, editing, onLayoutChange, buttonApps, onButtonAppsChange, onTyping, onContentHeight }: DevicePanelProps) {
  // Celular: uma coluna só, que rola por dentro (a tela é estreita demais para os dois cartões lado a lado)
  const remote = useRemote()
  const edit: ControlEdit = { layout, editing, onLayoutChange, onTyping, buttonApps, onButtonAppsChange }
  // Suporte das folhas (Hotspot, VPN, confirmação do Tailscale): a coluna da direita, por cima do cartão Sistema. Só no PC
  const [sheetHost, setSheetHost] = useState<HTMLElement | null>(null)
  // Altura do que está à mostra: cada coluna (e cada folha aberta, e a edição) conta a sua parte; aqui se junta e sobe para o painel
  const reports = useRef(new Map<string, number | null>())
  const [content, setContent] = useState<{ full: boolean; inner: number; ready: boolean }>({ full: false, inner: 0, ready: false })
  const report = useCallback((key: string, value: ContentValue) => {
    if (value === undefined) reports.current.delete(key)
    else reports.current.set(key, value)
    let full = false
    let inner = 0
    for (const [k, v] of reports.current) {
      if (v === null) full = true
      else if (k === 'left' || k === 'right') inner = Math.max(inner, v)
    }
    const ready = reports.current.has('left') && reports.current.has('right')
    setContent((prev) => (prev.full === full && prev.inner === inner && prev.ready === ready ? prev : { full, inner, ready }))
  }, [])
  useLayoutEffect(() => {
    report('edit', editing ? null : undefined)
    return () => report('edit', undefined)
  }, [editing, report])
  useLayoutEffect(() => {
    if (remote || !onContentHeight) return
    if (content.full) onContentHeight(null)
    else if (content.ready) onContentHeight(heightForInner(content.inner))
  }, [remote, onContentHeight, content])
  const systemCard = (
    <SystemCard system={system} controls={controls} actions={actions} accessories={accessories} phoneDevices={phoneDevices} edit={edit} onOpenBackground={onOpenBackground} onOpenDocker={onOpenDocker} onOpenPrinter={onOpenPrinter} printerDot={printerDot} printerIdle={printerIdle} onOpenPhone={onOpenPhone} phoneDot={phoneDot} sheetHost={sheetHost} />
  )
  return (
    <ControlHeightContext.Provider value={report}>
      <div className={remote ? 'notch-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto' : 'grid min-h-0 flex-1 grid-cols-[1.2fr_1fr] grid-rows-[minmax(0,1fr)] gap-3'}>
        <ControlsCard edit={edit} controls={controls} actions={actions} onConfigureGame={onConfigureGame} onOpenSound={onOpenSound} onOpenNetwork={onOpenNetwork} onOpenBluetooth={onOpenBluetooth} onOpenVpn={onOpenVpn} sheetHost={sheetHost} />
        {remote ? (
          systemCard
        ) : (
          <div className="relative grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)]">
            {systemCard}
            {/* Vazio (sem folha) não pega o mouse: só o que o QuickToggles põe aqui pega */}
            <div ref={setSheetHost} data-part="sheet-host" className="pointer-events-none absolute inset-0 z-20 [&>*]:pointer-events-auto" />
          </div>
        )}
      </div>
    </ControlHeightContext.Provider>
  )
}

interface ControlsCardProps {
  edit: ControlEdit
  controls: DeviceControls | null
  actions: DeviceActions
  onConfigureGame: () => void
  onOpenSound: () => void
  onOpenNetwork: () => void
  onOpenBluetooth: () => void
  onOpenVpn?: () => void
  /** suporte das folhas na coluna da direita (null no celular) */
  sheetHost: HTMLElement | null
}

// Nome e aviso de cada bloco nas dicas da edição
const TILE_NAME: Record<string, { label: string; note?: string }> = {
  wifi: { label: 'Wi-Fi', note: 'esconder também tira a entrada para a tela Rede' },
  bluetooth: { label: 'Bluetooth', note: 'esconder também tira a entrada para a tela Bluetooth' },
  gameMode: { label: 'Modo Jogo', note: 'esconder também tira a entrada para a config do Modo Jogo' },
}

// O que sobra de um bloco escondido na edição: só o ícone, num quadradinho da altura do bloco
const TILE_SQUARE: Record<string, ReactNode> = { wifi: <Wifi size={16} />, bluetooth: <Bluetooth size={16} />, gameMode: <Gamepad2 size={16} /> }

function ControlsCard({ edit, controls, actions, onConfigureGame, onOpenSound, onOpenNetwork, onOpenBluetooth, onOpenVpn, sheetHost }: ControlsCardProps) {
  const c = controls
  const canBluetooth = useCan('bluetooth')
  const canGame = useCan('gameMode')
  const canQuick = useCan('quickSettings') // no celular a capacidade vem desligada (remoteCapabilities): a fileira "Conexões" (Hotspot, Tailscale, VPN) não aparece
  const remote = useRemote()
  const volume = c?.volume ?? null
  const VolumeIcon = c?.muted ? VolumeX : volume !== null && volume < 50 ? Volume1 : Volume2
  // O desenho salvo manda na ordem e no que fica escondido; o que a máquina não tem continua sumindo (não aparece nem na edição)
  const sliders = arrangeGroup('sliders', ['brightness', 'volume'], edit.layout, edit.editing)
  const tileIds: ControlItemId[] = ['wifi']
  if (canBluetooth) tileIds.push('bluetooth')
  if (canGame || c?.gameMode.on) tileIds.push('gameMode') // ligado por fora (pacote Jogos desligado): o bloco fica, para dar como sair
  const tiles = arrangeGroup('tiles', tileIds, edit.layout, edit.editing)
  const sliderIds = sliders.map((i) => i.id)
  const tileOrder = tiles.map((i) => i.id)
  const pending = !c // antes da 1ª leitura do host: "…" e "Lendo…" em vez de "n/d" e "Desligado"
  // Uma conexão só à mostra (e de 1 a 3 blocos) sobe para a grade dos blocos, como bloco; o título "Conexões" some. Com duas ou mais, o grupo continua separado
  const pills = useConnectionPills(edit.layout, edit.editing, onOpenVpn)
  const solo = soloConnection({ remote, editing: edit.editing, tiles: tiles.length, pills: pills.length })
  const soloItem = solo ? pills[0] : null
  const blocks = tiles.length + (solo ? 1 : 0)
  const grid = blockGrid(blocks)
  const connections = solo ? [] : pills
  // Altura do que está à mostra (o painel abre nela): sliders, fileiras de blocos e de pílulas
  const tileRows = solo ? grid.rows : layoutRows('tiles', tiles, edit.layout).length
  const pillRows = connections.length ? layoutRows('connections', connections, edit.layout).length : 0
  useReportContent('left', remote ? undefined : leftHeight({ sliders: sliders.length, tileRows, pillRows, canQuick }))

  const tile = (id: ControlItemId): ReactNode => {
    if (id === 'wifi') {
      return (
        <div className="relative grid min-w-0">
          <Tile
            on={Boolean(c?.wifi.on)}
            // Celular: só liga o Wi-Fi (desligar cortaria a própria conexão do celular com o note)
            disabled={!c?.wifi.available || (remote && Boolean(c?.wifi.on))}
            icon={c?.wifi.on ? <Wifi size={16} /> : <WifiOff size={16} />}
            label="Wi-Fi"
            detail={pending ? 'Lendo…' : c.wifi.on ? (c.wifi.name ?? 'Ligado') : c.cable?.connected ? 'Off · no cabo' : 'Desligado'}
            onClick={() => c && actions.radio('wifi', !c.wifi.on)}
            className={remote ? '' : 'pr-7'}
          />
          {/* Metade direita: abre a tela "Rede" (cabo, ping, Tailscale, trocar de Wi-Fi); no celular a tela Rede não existe */}
          {!remote && (
            <SplitButton title="Rede: cabo, Wi-Fi, ping e Tailscale" on={Boolean(c?.wifi.on)} onClick={onOpenNetwork}>
              <ChevronRight size={16} />
            </SplitButton>
          )}
        </div>
      )
    }
    if (id === 'bluetooth') {
      return (
        <div className="relative grid min-w-0">
          <Tile
            on={Boolean(c?.bluetooth.on)}
            disabled={!c?.bluetooth.available}
            icon={c?.bluetooth.on ? <Bluetooth size={16} /> : <BluetoothOff size={16} />}
            label="Bluetooth"
            detail={pending ? 'Lendo…' : c.bluetooth.on ? 'Ligado' : 'Desligado'}
            onClick={() => c && actions.radio('bluetooth', !c.bluetooth.on)}
            className="pr-7"
          />
          {/* Metade direita: abre a tela "Bluetooth" (aparelhos pareados, bateria, conectar fone) */}
          <SplitButton title="Bluetooth: aparelhos pareados e bateria" on={Boolean(c?.bluetooth.on)} onClick={onOpenBluetooth}>
            <ChevronRight size={16} />
          </SplitButton>
        </div>
      )
    }
    return (
      <div className="relative grid min-w-0">
        <Tile
          on={Boolean(c?.gameMode.on)}
          disabled={!c || c.gameMode.busy}
          busy={c?.gameMode.busy}
          icon={<Gamepad2 size={16} />}
          label="Modo Jogo"
          detail={pending ? 'Lendo…' : c.gameMode.busy ? 'Trocando…' : c.gameMode.on ? 'Ativo' : 'Desligado'}
          onClick={() => c && actions.gameMode(!c.gameMode.on)}
          className={remote || !canGame ? '' : 'pr-7'}
        />
        {/* Metade direita: abre a config do Modo Jogo (só no PC: lista de apps e atalhos) */}
        {!remote && canGame && (
          <SplitButton title="Configurar o Modo Jogo" on={Boolean(c?.gameMode.on)} onClick={onConfigureGame}>
            <ChevronRight size={16} />
          </SplitButton>
        )}
      </div>
    )
  }
  return (
    // Só o que liga e desliga: sliders (62 px), 3 blocos (44) e "Conexões" com Hotspot/Tailscale/VPN (14 + 30). Os grupos ficam juntos, em cima, com o mesmo vão; a sobra de altura (painel que cresce para cima, ou edição) vai para os blocos (44 a 64), as pílulas (30 a 40) e, só o que passar disso, fica embaixo. A energia (Eficiência/Equilíbrio/Turbo, Modo Avell) mora no cartão Sistema. Não rola por dentro: as folhas das pílulas abrem na coluna da direita (PanelSheet), nunca por cima destes controles
    <section className={`card flex min-h-0 min-w-0 flex-col py-2.5 [&:not(:has([data-part=sliders],[data-part=tiles],[data-part=quick-toggles]))>[data-part=empty]]:block ${canQuick ? 'gap-1.5' : 'gap-2'} ${remote ? 'shrink-0 gap-2.5' : ''}`}>
      {sliders.length > 0 && (
        <div className="flex shrink-0 flex-col gap-1.5" data-part="sliders">
          {sliders.map(({ id, hidden }) => (
            <EditSlot key={id} edit={edit} group="sliders" id={id} hidden={hidden} siblings={sliderIds} label={id === 'brightness' ? 'Brilho' : 'Volume'} note={id === 'volume' ? 'esconder também tira a entrada para a tela Som' : undefined} className="rounded-full">
              {id === 'brightness' ? (
                <Slider value={c?.brightness ?? null} pending={pending} label="Brilho" icon={<Sun size={16} />} iconTitle="Brilho da tela" onChange={actions.brightness} compact />
              ) : (
                <div className="flex items-center gap-1">
                  <div className="min-w-0 flex-1">
                    <Slider
                      value={volume}
                      pending={pending}
                      label={c?.muted ? 'Mudo' : 'Volume'}
                      icon={<VolumeIcon size={16} />}
                      iconTitle={c?.muted ? 'Tirar do mudo' : 'Mudo'}
                      onIconClick={() => actions.mute(!c?.muted)}
                      onChange={actions.volume}
                      dimmed={c?.muted}
                      compact
                    />
                  </div>
                  {/* Abre a tela "Som": trocar saída/microfone e volume de cada app */}
                  <button
                    type="button"
                    title="Som: saída, microfone e apps"
                    onClick={onOpenSound}
                    className={`grid size-7 shrink-0 place-items-center rounded-full bg-white/[0.07] text-white/65 transition hover:bg-white/[0.14] hover:text-white ${FOCUS}`}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </EditSlot>
          ))}
        </div>
      )}

      {tiles.length > 0 && !(soloItem && grid.cols === 2 && grid.rows === 2) && (
        // Larguras por coluna: um bloco pode ficar largo (2 de 3 colunas); sem nenhum largo e na edição sem escondido, o mesmo desenho de sempre.
        // A conexão única que subiu entra como o último bloco da fileira (de 1 a 3 blocos à mostra)
        <SizedGroup
          group="tiles"
          items={soloItem ? [...tiles, soloItem] : tiles}
          layout={edit.layout}
          part="tiles"
          grow={GROW.tile}
          render={({ id, hidden }) =>
            soloItem && id === soloItem.id ? (
              <QuickToggles edit={edit} pills={pills} variant="tile" sheetHost={sheetHost} onOpenVpn={onOpenVpn} />
            ) : (
              <EditSlot edit={edit} group="tiles" id={id} hidden={hidden} siblings={tileOrder} label={TILE_NAME[id].label} note={TILE_NAME[id].note} className="rounded-2xl" squareIcon={TILE_SQUARE[id]}>
                {tile(id)}
              </EditSlot>
            )
          }
        />
      )}

      {/* Quatro blocos (3 + a conexão que subiu): grade 2 × 2. O tamanho largo é ignorado aqui (continua salvo) */}
      {soloItem && grid.cols === 2 && grid.rows === 2 && (
        <div className="grid grid-cols-2 gap-2" data-part="tiles" data-solo-grid="" style={{ flex: '2 0 auto', maxHeight: 2 * GROW.tile.max + 8, gridTemplateRows: `repeat(2, minmax(${GROW.tile.min}px, 1fr))` }}>
          {tiles.map(({ id }) => (
            <div key={id} className="grid min-w-0" data-cell={id}>
              {tile(id)}
            </div>
          ))}
          <div className="grid min-w-0" data-cell={soloItem.id}>
            <QuickToggles edit={edit} pills={pills} variant="tile" sheetHost={sheetHost} onOpenVpn={onOpenVpn} />
          </div>
        </div>
      )}

      {/* Conexões: Hotspot, Tailscale, VPN... (só no Windows: capacidade quickSettings; sem ela, e no celular, nem a legenda aparece). As folhas abrem na coluna da direita.
          Tudo escondido: o QuickToggles não desenha a fileira e o título some junto (a caixa só aparece com a fileira dentro) */}
      {canQuick && connections.length > 0 && (
        <div className="flex flex-col" data-part="connections-group" style={{ flex: `${pillRows} 0 auto`, maxHeight: TITLE_H + pillRows * GROW.pill.max + (pillRows - 1) * 8 }}>
          <GroupTitle>Conexões</GroupTitle>
          <QuickToggles edit={edit} pills={connections} sheetHost={sheetHost} onOpenVpn={onOpenVpn} />
        </div>
      )}

      {/* Nada à mostra (tudo escondido): o aviso só aparece quando o cartão não tem nenhum dos três grupos */}
      <p data-part="empty" className="m-auto hidden text-center text-[11.5px] text-white/45">{remote ? 'Nada à mostra aqui (escondido no PC)' : 'Nada à mostra aqui. Use o lápis para mostrar'}</p>
    </section>
  )
}

// Metade direita de um bloco (28 px de largura, altura toda; por cima do botão): abre a tela de detalhe
function SplitButton({ title, on, onClick, children }: { title: string; on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`absolute inset-y-0 right-0 grid w-7 place-items-center rounded-r-2xl border-l transition ${FOCUS} ${
        on ? 'border-black/10 bg-white/90 text-black/55 hover:bg-white hover:text-black' : 'border-white/10 bg-white/[0.06] text-white/55 hover:bg-white/[0.14] hover:text-white'
      }`}
    >
      {children}
    </button>
  )
}

interface TileProps {
  on: boolean
  disabled?: boolean
  busy?: boolean
  icon: ReactNode
  label: string
  detail: string
  onClick: () => void
  className?: string
}

// Botão liga/desliga: aceso (branco) quando ligado
function Tile({ on, disabled, busy, icon, label, detail, onClick, className = '' }: TileProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={`${label}: ${detail}`}
      className={`flex min-h-[44px] min-w-0 items-center gap-1 rounded-2xl pl-1.5 pr-2 text-left transition disabled:cursor-default disabled:opacity-45 ${FOCUS} ${className} ${
        on ? 'bg-white/90 text-black enabled:hover:bg-white' : 'bg-white/[0.06] text-white/85 enabled:hover:bg-white/[0.11]'
      }`}
    >
      <span className="shrink-0">{busy ? <LoaderCircle size={16} className="animate-spin" /> : icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-[11.5px] leading-tight font-semibold tracking-tight">{label}</span>
        <span className={`block truncate text-[11px] leading-tight ${on ? 'text-black/65' : 'text-white/50'}`}>{detail}</span>
      </span>
    </button>
  )
}

interface ModeOption<T extends string> {
  mode: T
  label: string
  icon: ReactNode
}

// Modo de desempenho da Avell (o script abre o app da Avell por uns segundos para trocar)
const AVELL: ModeOption<AvellMode>[] = [
  { mode: 'Office', label: 'Office', icon: <Leaf size={SYSTEM_ICON} /> },
  { mode: 'Balance', label: 'Balance', icon: <Gauge size={SYSTEM_ICON} /> },
  { mode: 'Turbo', label: 'Turbo', icon: <Zap size={SYSTEM_ICON} /> },
]

// Modo de energia do Windows: o mesmo controle em qualquer note sem a Avell
const POWER: ModeOption<PowerMode>[] = [
  { mode: 'efficiency', label: 'Eficiência', icon: <Leaf size={SYSTEM_ICON} /> },
  { mode: 'balanced', label: 'Equilíbrio', icon: <Gauge size={SYSTEM_ICON} /> },
  { mode: 'performance', label: 'Turbo', icon: <Zap size={SYSTEM_ICON} /> },
]

interface SegmentedProps<T extends string> {
  label: string
  options: ModeOption<T>[]
  value: T | 'custom' | null
  busy: boolean
  busyHint?: string
  disabled: boolean
  /** o 1º valor do host ainda não chegou */
  loading?: boolean
  onPick: (mode: T) => void
}

// Fileira de modos (um aceso por vez), no topo do cartão Sistema: o título do grupo (14 px) fica acima e vira "Trocando…" enquanto o modo muda. Pílula de 32 px (botões de 24 px)
function Segmented<T extends string>({ label, options, value, busy, busyHint, disabled, loading = false, onPick }: SegmentedProps<T>) {
  return (
    <div className="flex shrink-0 flex-col" data-part="power">
      <GroupTitle busy={busy}>{busy ? 'Trocando…' : label}</GroupTitle>
      <div className="flex gap-1 rounded-full bg-white/[0.06] p-1" title={busy ? busyHint : loading ? 'Lendo…' : undefined}>
        {options.map((a) => {
          const active = a.mode === value
          return (
            <button
              key={a.mode}
              type="button"
              disabled={disabled || busy}
              onClick={() => onPick(a.mode)}
              className={`flex h-6 flex-1 items-center justify-center gap-1.5 rounded-full text-[11.5px] font-semibold transition disabled:cursor-default ${FOCUS} ${
                active ? 'bg-white/90 text-black' : 'text-white/60 enabled:hover:bg-white/10 enabled:hover:text-white'
              } ${busy && !active ? 'opacity-50' : ''}`}
            >
              {a.icon}
              {a.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface SystemCardProps {
  edit: ControlEdit
  system: SystemStats | null
  controls: DeviceControls | null
  actions: DeviceActions
  accessories: Accessory[]
  /** aparelhos pareados do celular: a bateria da leitura mais nova entra no cartão Sistema (sem leitura, nada aparece) */
  phoneDevices?: readonly PhoneDevice[]
  onOpenBackground: () => void
  onOpenDocker?: () => void
  onOpenPrinter?: () => void
  printerDot?: { color: string; label: string } | null
  printerIdle?: boolean
  onOpenPhone?: () => void
  phoneDot?: { color: string; label: string } | null
  /** suporte das folhas na coluna da direita (null no celular) */
  sheetHost: HTMLElement | null
}

// Cartão Sistema: energia em cima (ao lado de CPU e GPU), números em 2 colunas (os acessórios ocupam as células livres) e, embaixo, as ferramentas com nome.
// Um gap só (GAP = 4 px) entre colunas, fileiras e grupos; ícones de 14 px; células de número de 19 px e de ferramenta de 32 px; títulos de grupo de 14 px.
// Avell com GPU: 46 (energia) + 65 (números) + 46 (Telas) + 46 (Windows) + 12 (3 gaps) = 215 de 262 px de espaço útil (painel de 350); passando disso (6 ou mais fileiras de números) o cartão rola por dentro (card-scroll).
// Os grupos ficam juntos, em cima; a sobra de altura vai para as fileiras de números (19 a 34 px) e o resto fica embaixo
function SystemCard({ edit, system, controls, actions, accessories, phoneDevices, onOpenBackground, onOpenDocker, onOpenPrinter, printerDot, printerIdle, onOpenPhone, phoneDot, sheetHost }: SystemCardProps) {
  const s = system
  const gpu = s?.gpu
  const canGpu = useCan('gpu')
  const showGpu = s?.hasGpu !== false && canGpu
  const remote = useRemote()
  const bat = s?.battery
  const BatIcon = bat?.charging ? BatteryCharging : bat?.plugged ? Plug : Battery
  const statIds: ControlItemId[] = ['cpu', 'ram']
  if (showGpu) statIds.push('gpu')
  statIds.push('battery')
  const stats = arrangeGroup('stats', statIds, edit.layout, edit.editing)
  const statOrder = stats.map((i) => i.id)
  // Altura do que está à mostra (o painel abre nela): energia, células de número (GPU e VRAM são duas; acessórios e o celular entram nas livres) e os grupos de ferramentas
  const canAvell = useCan('avell')
  const platform = usePlatform()
  const powerShown = arrangeGroup('power', powerKind(controls, canAvell, platform) ? ['power'] : [], edit.layout, edit.editing).length > 0
  const phoneNow = useNow(60_000, Boolean(phoneDevices?.some((d) => d.battery)))
  const phoneCell = !remote && phoneDevices && phoneDevices.length > 0 && newestBattery(phoneDevices, phoneNow) !== null
  const cellCount = stats.reduce((n, { id }) => n + (id === 'gpu' ? 2 : 1), 0) + accessories.length + (phoneCell ? 1 : 0)
  const toolGroups = useToolGroups(edit, controls, onOpenDocker, onOpenPrinter, onOpenPhone)
  useReportContent('right', remote ? undefined : rightHeight({ power: powerShown, statCells: cellCount, screens: toolGroups.screens.length > 0, windows: toolGroups.windows.length > 0 }))
  // Cada número numa vaga; GPU e VRAM andam juntas (duas células, a mesma escolha). Na edição a vaga leva a divisória da 2ª coluna (o item de dentro fica sozinho e não a recebe)
  const slot = (key: string, id: ControlItemId, hidden: boolean, label: string, cell: ReactNode) => (
    <EditSlot key={key} edit={edit} group="stats" id={id} hidden={hidden} siblings={statOrder} label={label} badge="left" className="even:border-l even:border-white/[0.07]">
      {cell}
    </EditSlot>
  )
  const statCells = (id: ControlItemId, hidden: boolean): ReactNode => {
    switch (id) {
      case 'cpu':
        return slot(id, id, hidden, 'CPU', <StatCell icon={<Cpu size={SYSTEM_ICON} />} label="CPU" pct={s?.cpu} value={s ? `${s.cpu}%` : '–'} />)
      case 'ram':
        return slot(
          id,
          id,
          hidden,
          'RAM',
          <StatCell
            icon={<MemoryStick size={SYSTEM_ICON} />}
            label="RAM"
            pct={s ? (s.ramUsed / s.ramTotal) * 100 : undefined}
            value={s ? `${s.ramUsed.toFixed(1)} / ${Math.round(s.ramTotal)} GB` : '–'}
          />,
        )
      case 'gpu':
        return (
          <>
            {slot('gpu', id, hidden, 'GPU e VRAM', <StatCell icon={<Gauge size={SYSTEM_ICON} />} label="GPU" pct={gpu?.use} value={gpu ? `${gpu.use}% · ${gpu.temp}°C` : s ? 'n/d' : '–'} />)}
            {slot(
              'vram',
              id,
              hidden,
              'GPU e VRAM',
              <StatCell
                icon={<Layers size={SYSTEM_ICON} />}
                label="VRAM"
                pct={gpu ? (gpu.memUsed / gpu.memTotal) * 100 : undefined}
                value={gpu ? `${(gpu.memUsed / 1024).toFixed(1)} / ${Math.round(gpu.memTotal / 1024)} GB` : s ? 'n/d' : '–'}
              />,
            )}
          </>
        )
      default:
        return slot(
          id,
          id,
          hidden,
          'Bateria',
          <StatCell
            icon={<BatIcon size={SYSTEM_ICON} />}
            label="Bateria"
            title={bat ? `Bateria: ${bat.pct}%${bat.charging ? ' · carregando' : bat.plugged ? ' · na tomada' : ''}` : undefined}
            pct={bat?.pct}
            color={bat ? (bat.pct < 20 ? '#F87171' : '#34D399') : undefined}
            low={Boolean(bat && bat.pct < 20)}
            value={bat ? `${bat.pct}%` : s ? 'sem bateria' : '–'}
          />,
        )
    }
  }

  return (
    <section className={`card flex min-h-0 min-w-0 flex-col py-2.5 ${GAP} ${remote ? 'shrink-0' : 'card-scroll'}`}>
      <PowerSection edit={edit} controls={controls} actions={actions} />
      {(stats.length > 0 || accessories.length > 0) && (
        // A grade cresce com a sobra (números de 19 a 34 px) e o número sozinho na última linha ocupa as duas colunas, sem a divisória. No celular fica como sempre
        <div
          className={`grid shrink-0 grid-cols-2 ${GAP} ${remote ? '' : '[&>:last-child:nth-child(odd)]:col-span-2'}`}
          data-part="stats"
          data-solo-stat={!remote && soloStat(cellCount) ? '' : undefined}
          style={remote ? undefined : statGrowStyle(cellCount)}
        >
          {stats.map(({ id, hidden }) => (
            <Fragment key={id}>{statCells(id, hidden)}</Fragment>
          ))}
          {accessories.map((d) => (
            <AccessoryCell key={d.id} device={d} />
          ))}
          {phoneDevices && phoneDevices.length > 0 && <PhoneBatteryCell devices={phoneDevices} />}
        </div>
      )}
      <Tools
        edit={edit}
        controls={controls}
        actions={actions}
        onOpenBackground={onOpenBackground}
        onOpenDocker={onOpenDocker}
        onOpenPrinter={onOpenPrinter}
        printerDot={printerDot}
        printerIdle={printerIdle}
        onOpenPhone={onOpenPhone}
        phoneDot={phoneDot}
        sheetHost={sheetHost}
      />
    </section>
  )
}

// Energia do Windows (qualquer note) ou Modo Avell (note com o app da Avell). Fora do Windows o host não tem modo de energia: sem valor, a linha some.
// Antes da 1ª leitura do host (`controls` nulo) quem decide é a capacidade `avell`: num note sem a Avell nunca aparece "Modo Avell"
function PowerSection({ edit, controls: c, actions }: { edit: ControlEdit; controls: DeviceControls | null; actions: DeviceActions }) {
  const canAvell = useCan('avell')
  const kind = powerKind(c, canAvell, usePlatform())
  const power = arrangeGroup('power', kind ? ['power'] : [], edit.layout, edit.editing)
  if (!power.length) return null
  const body =
    kind === 'avell' ? (
      <Segmented
        label="Modo Avell"
        options={AVELL}
        value={c?.avell?.mode ?? null}
        busy={Boolean(c?.avell?.busy || c?.gameMode.busy)}
        busyHint="O app da Avell abre rapidinho para trocar o modo"
        onPick={actions.avell}
        disabled={!c}
        loading={!c}
      />
    ) : (
      <Segmented label="Energia" options={POWER} value={c?.powerMode ?? null} busy={false} disabled={!c || c.powerMode === null} loading={!c} onPick={actions.powerMode} />
    )
  return (
    <EditSlot edit={edit} group="power" id="power" hidden={power[0].hidden} siblings={['power']} label={kind === 'avell' ? 'Modo Avell' : 'Energia'} className="shrink-0 rounded-3xl">
      {body}
    </EditSlot>
  )
}

// As ferramentas à mostra em cada grupo: o desenho salvo manda na ordem e no que fica escondido; as listas de `toolRows` são o que a máquina tem.
// O cartão Sistema usa para contar a altura e o Tools para desenhar
function useToolGroups(edit: ControlEdit, controls: DeviceControls | null, onOpenDocker?: () => void, onOpenPrinter?: () => void, onOpenPhone?: () => void) {
  const canAvell = useCan('avell')
  const canBackground = useCan('background')
  const remote = useRemote()
  const rows = toolRows({
    remote,
    hasAvell: Boolean(controls?.avell),
    canAvell,
    canBackground,
    docker: Boolean(onOpenDocker),
    printer: Boolean(onOpenPrinter),
    phone: Boolean(onOpenPhone),
    keyboard: (controls?.keyboard?.layouts ?? []).length > 0,
  })
  return {
    screens: arrangeGroup('screens', rows.notch, edit.layout, edit.editing),
    windows: arrangeGroup('windows', rows.windows, edit.layout, edit.editing),
  }
}

// A grade dos números leva a sobra de altura (uma parte por fileira) até 34 px por fileira; as fileiras dividem igual. Na altura do conteúdo (19 px) não há o que crescer
function statGrowStyle(cells: number) {
  const rows = Math.ceil(cells / 2)
  if (rows === 0) return undefined
  return { flex: `${rows} 0 auto`, maxHeight: rows * GROW.stat.max + (rows - 1) * 4, gridTemplateRows: `repeat(${rows}, minmax(${GROW.stat.min}px, 1fr))` }
}

interface ToolsProps {
  edit: ControlEdit
  controls: DeviceControls | null
  actions: DeviceActions
  onOpenBackground: () => void
  onOpenDocker?: () => void
  onOpenPrinter?: () => void
  printerDot?: { color: string; label: string } | null
  printerIdle?: boolean
  onOpenPhone?: () => void
  phoneDot?: { color: string; label: string } | null
  sheetHost: HTMLElement | null
}

// Ferramentas com nome, em dois grupos de 5 colunas iguais: "Telas" (as telas do próprio notch e o teclado) e "Windows ↗" (o que abre no Windows e o bloqueio).
// A lista de cada grupo vem de `toolRows` (lib/central.ts): no celular só Docker e Impressora em "Telas" e Bloquear em "Windows ↗"
function Tools({ edit, controls, actions, onOpenBackground, onOpenDocker, onOpenPrinter, printerDot, printerIdle, onOpenPhone, phoneDot, sheetHost }: ToolsProps) {
  const platform = usePlatform()
  const remote = useRemote()
  // Fora do Windows o "Config." e o "Bloquear" abrem o sistema da máquina, não o Windows
  const windowsTitle = platform === 'windows' ? 'Windows ↗' : 'Sistema ↗'
  // Selo "app" da edição: qual botão está escolhendo o app (a folha abre na coluna da direita). Só no PC; sair da edição fecha
  const [pickTarget, setPickTarget] = useState<ButtonTarget | null>(null)
  if (pickTarget && (!edit.editing || remote)) setPickTarget(null)
  const launchNotice = useLaunchNotice()
  const launchOptions = useLaunchOptions()
  const buttonApps = edit.buttonApps ?? {}
  const { screens, windows } = useToolGroups(edit, controls, onOpenDocker, onOpenPrinter, onOpenPhone)
  // O selo "app" só existe na edição, no PC e com como salvar
  const canPickApp = !remote && Boolean(edit.onButtonAppsChange)
  const keyboard = controls?.keyboard ?? null
  const layouts = keyboard?.layouts ?? []
  const screenOrder = screens.map((i) => i.id)
  const windowOrder = windows.map((i) => i.id)
  // Teclado: idioma da janela em que você digita (US / ABNT); clique troca para o próximo (como o Win+Espaço)
  const kbIndex = layouts.findIndex((l) => l.id === keyboard?.current)
  const kbCurrent = kbIndex >= 0 ? layouts[kbIndex] : null
  const kbNext = layouts.length > 1 ? layouts[(kbIndex + 1) % layouts.length] : null

  const tool = (id: ToolId): ReactNode => {
    switch (id) {
      case 'background':
        return <ToolButton key={id} icon={<ListChecks size={SYSTEM_ICON} />} label="2º plano" title="Segundo plano: o que abre com o Windows e o que está rodando" onClick={onOpenBackground} />
      case 'docker':
        return <ToolButton key={id} icon={<Container size={SYSTEM_ICON} />} label="Docker" title="Docker: containers e imagens" onClick={() => onOpenDocker?.()} />
      case 'printer':
        // Impressora 3D (OctoPrint): sempre que o módulo está ligado; o ponto mostra aquecida e parada, imprimindo ou erro
        return (
          <ToolButton
            key={id}
            icon={<Printer size={SYSTEM_ICON} className={printerIdle ? 'opacity-45' : undefined} />}
            label="Impressora"
            title={printerDot ? `Impressora 3D: ${printerDot.label}` : printerIdle ? 'Impressora 3D: falta configurar' : 'Impressora 3D'}
            dot={printerDot}
            onClick={() => onOpenPrinter?.()}
          />
        )
      case 'phone':
        // Celular: mandar o texto copiado no PC (só com o celular ligado e um aparelho pareado); o ponto mostra que espera o celular pegar
        return (
          <ToolButton
            key={id}
            icon={<Smartphone size={SYSTEM_ICON} />}
            label="Celular"
            title={phoneDot ? `Celular: ${phoneDot.label}` : 'Celular: mandar o texto copiado'}
            dot={phoneDot}
            phoneOpen
            onClick={() => onOpenPhone?.()}
          />
        )
      case 'keyboard':
        return (
          <ToolButton
            key={id}
            icon={<Keyboard size={SYSTEM_ICON} />}
            label={kbCurrent?.label ?? '–'}
            title={kbCurrent ? `Teclado: ${kbCurrent.label} (${kbCurrent.name})${kbNext ? ` · clique para ${kbNext.label}` : ''}` : 'Teclado'}
            disabled={!kbNext}
            onClick={() => kbNext && actions.keyboardLayout(kbNext.id)}
          />
        )
      case 'settings':
        return <ToolButton key={id} icon={<Settings size={SYSTEM_ICON} />} label="Config." title={buttonTitle('settings', buttonApps.settings)} onClick={() => actions.launch('settings')} />
      case 'taskmgr':
        return <ToolButton key={id} icon={<Activity size={SYSTEM_ICON} />} label="Tarefas" title={buttonTitle('taskmgr', buttonApps.taskmgr)} onClick={() => actions.launch('taskmgr')} />
      case 'snip':
        return <ToolButton key={id} icon={<Scissors size={SYSTEM_ICON} />} label="Captura" title={buttonTitle('snip', buttonApps.snip)} onClick={() => actions.launch('snip')} />
      case 'lock':
        return <ToolButton key={id} icon={<Lock size={SYSTEM_ICON} />} label="Bloquear" title="Bloquear o note" onClick={() => actions.launch('lock')} />
      case 'avell':
        return <ToolButton key={id} icon={<Zap size={SYSTEM_ICON} />} label="Avell" title="Avell Custom Control" onClick={() => actions.launch('avell')} />
    }
  }

  const slot = (group: 'screens' | 'windows', id: ControlItemId, hidden: boolean, siblings: ControlItemId[]) => (
    <EditSlot key={id} edit={edit} group={group} id={id} hidden={hidden} siblings={siblings} label={TOOL_NAME[id as ToolId]} className="rounded-xl" onPickApp={canPickApp && isButtonTarget(id) ? () => setPickTarget(id) : undefined} appChosen={isButtonTarget(id) && Boolean(buttonApps[id])}>
      {tool(id as ToolId)}
    </EditSlot>
  )

  return (
    <div className={`flex shrink-0 flex-col ${GAP}`} data-part="tools">
      {screens.length > 0 && (
        <div className="min-w-0" data-part="tools-notch-group">
          <GroupTitle>Telas</GroupTitle>
          <div className={`grid grid-cols-5 ${GAP}`} data-part="tools-notch">
            {screens.map(({ id, hidden }) => slot('screens', id, hidden, screenOrder))}
          </div>
        </div>
      )}
      {windows.length > 0 && (
        <div className="min-w-0" data-part="tools-windows-group">
          <GroupTitle warn={launchNotice !== null}>{launchNotice ?? windowsTitle}</GroupTitle>
          <div className={`grid grid-cols-5 ${GAP}`} data-part="tools-windows">
            {windows.map(({ id, hidden }) => slot('windows', id, hidden, windowOrder))}
          </div>
        </div>
      )}
      {sheetHost && pickTarget && edit.onButtonAppsChange &&
        createPortal(
          <ButtonAppSheet
            target={pickTarget}
            current={buttonApps[pickTarget] ?? null}
            platform={platform}
            options={launchOptions[pickTarget] ?? []}
            onPick={(app: ButtonApp | null) => edit.onButtonAppsChange?.(setButtonApp(buttonApps, pickTarget, app))}
            onClose={() => setPickTarget(null)}
            onTyping={(typing) => edit.onTyping?.(typing)}
          />,
          sheetHost,
        )}
    </div>
  )
}

// Nome de cada ferramenta nas dicas da edição
const TOOL_NAME: Record<ToolId, string> = {
  background: '2º plano',
  docker: 'Docker',
  printer: 'Impressora',
  phone: 'Celular',
  keyboard: 'Teclado',
  settings: 'Config.',
  taskmgr: 'Tarefas',
  snip: 'Captura',
  lock: 'Bloquear',
  avell: 'Avell',
}

interface ToolButtonProps {
  icon: ReactNode
  /** nome embaixo do ícone (10 px, uma linha: o nome curto cabe; `truncate` é só rede de segurança) */
  label: string
  title: string
  onClick: () => void
  disabled?: boolean
  /** ponto de estado ao lado do ícone (impressora, celular); null = sem ponto */
  dot?: { color: string; label: string } | null
  /** é o botão da tela Celular (as cenas procuram por `data-phone-open`) */
  phoneOpen?: boolean
}

// Botão de ferramenta: 32 px de altura (ícone de 14 px + 1 + nome de 11 px, 3 px de respiro em cima e embaixo), uma das 5 colunas iguais do grupo (~55 px no PC)
function ToolButton({ icon, label, title, onClick, disabled, dot, phoneOpen }: ToolButtonProps) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      data-phone-open={phoneOpen ? '' : undefined}
      className={`relative flex h-8 min-w-0 flex-col items-center justify-center gap-px rounded-xl bg-white/[0.06] px-0.5 text-white/65 transition enabled:hover:bg-white/[0.12] enabled:hover:text-white disabled:opacity-50 ${FOCUS}`}
    >
      {icon}
      <span className="block max-w-full truncate text-[10px] leading-[11px] tracking-tight">{label}</span>
      {dot && <span className="absolute top-[3px] left-1/2 ml-[6px] size-[7px] rounded-full" aria-label={dot.label} style={{ background: dot.color }} />}
    </button>
  )
}
