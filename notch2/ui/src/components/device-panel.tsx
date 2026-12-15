import { useState, type ReactNode } from 'react'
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
import { AccessoryCell } from './accessories'
import { QuickToggles } from './quick-toggles'
import { GAP, GroupTitle, StatCell, SYSTEM_ICON } from './system-cells'
import type { Accessory } from '../lib/accessories'
import { toolRows, type ToolId } from '../lib/central'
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
}

export function DevicePanel({ controls, system, actions, onConfigureGame, onOpenSound, onOpenNetwork, onOpenBluetooth, onOpenBackground, onOpenVpn, onOpenDocker, onOpenPrinter, printerDot, printerIdle, onOpenPhone, phoneDot, accessories }: DevicePanelProps) {
  // Celular: uma coluna só, que rola por dentro (a tela é estreita demais para os dois cartões lado a lado)
  const remote = useRemote()
  // Suporte das folhas (Hotspot, VPN, confirmação do Tailscale): a coluna da direita, por cima do cartão Sistema. Só no PC
  const [sheetHost, setSheetHost] = useState<HTMLElement | null>(null)
  const systemCard = (
    <SystemCard system={system} controls={controls} actions={actions} accessories={accessories} onOpenBackground={onOpenBackground} onOpenDocker={onOpenDocker} onOpenPrinter={onOpenPrinter} printerDot={printerDot} printerIdle={printerIdle} onOpenPhone={onOpenPhone} phoneDot={phoneDot} />
  )
  return (
    <div className={remote ? 'notch-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto' : 'grid min-h-0 flex-1 grid-cols-[1.2fr_1fr] grid-rows-[minmax(0,1fr)] gap-3'}>
      <ControlsCard controls={controls} actions={actions} onConfigureGame={onConfigureGame} onOpenSound={onOpenSound} onOpenNetwork={onOpenNetwork} onOpenBluetooth={onOpenBluetooth} onOpenVpn={onOpenVpn} sheetHost={sheetHost} />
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
  )
}

interface ControlsCardProps {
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

function ControlsCard({ controls, actions, onConfigureGame, onOpenSound, onOpenNetwork, onOpenBluetooth, onOpenVpn, sheetHost }: ControlsCardProps) {
  const c = controls
  const canBluetooth = useCan('bluetooth')
  const canGame = useCan('gameMode')
  const canQuick = useCan('quickSettings') // no celular a capacidade vem desligada (remoteCapabilities): a fileira "Conexões" (Hotspot, Tailscale, VPN) não aparece
  const remote = useRemote()
  const volume = c?.volume ?? null
  const VolumeIcon = c?.muted ? VolumeX : volume !== null && volume < 50 ? Volume1 : Volume2

  return (
    // Só o que liga e desliga: sliders (62 px), 3 blocos (44) e "Conexões" com Hotspot/Tailscale/VPN (14 + 30). Sobram ~54 de 226 px de folga. A energia (Eficiência/Equilíbrio/Turbo, Modo Avell) mora no cartão Sistema. Não rola por dentro: as folhas das pílulas abrem na coluna da direita (PanelSheet), nunca por cima destes controles
    <section className={`card flex min-h-0 min-w-0 flex-col justify-between py-2.5 ${canQuick ? 'gap-1.5' : 'gap-2'} ${remote ? 'shrink-0 gap-2.5' : ''}`}>
      <div className="flex flex-col gap-1.5">
        <Slider value={c?.brightness ?? null} label="Brilho" icon={<Sun size={16} />} iconTitle="Brilho da tela" onChange={actions.brightness} compact />
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <Slider
              value={volume}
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
      </div>

      <div className={`grid gap-2 ${canBluetooth && canGame ? 'grid-cols-3' : canBluetooth || canGame ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <div className="relative grid min-w-0">
          <Tile
            on={Boolean(c?.wifi.on)}
            // Celular: só liga o Wi-Fi (desligar cortaria a própria conexão do celular com o note)
            disabled={!c?.wifi.available || (remote && Boolean(c?.wifi.on))}
            icon={c?.wifi.on ? <Wifi size={16} /> : <WifiOff size={16} />}
            label="Wi-Fi"
            detail={c?.wifi.on ? (c.wifi.name ?? 'Ligado') : c?.cable?.connected ? 'Off · no cabo' : 'Desligado'}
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
        {canBluetooth && (
          <div className="relative grid min-w-0">
            <Tile
              on={Boolean(c?.bluetooth.on)}
              disabled={!c?.bluetooth.available}
              icon={c?.bluetooth.on ? <Bluetooth size={16} /> : <BluetoothOff size={16} />}
              label="Bluetooth"
              detail={c?.bluetooth.on ? 'Ligado' : 'Desligado'}
              onClick={() => c && actions.radio('bluetooth', !c.bluetooth.on)}
              className="pr-7"
            />
            {/* Metade direita: abre a tela "Bluetooth" (aparelhos pareados, bateria, conectar fone) */}
            <SplitButton title="Bluetooth: aparelhos pareados e bateria" on={Boolean(c?.bluetooth.on)} onClick={onOpenBluetooth}>
              <ChevronRight size={16} />
            </SplitButton>
          </div>
        )}
        {canGame && (
          <div className="relative grid min-w-0">
            <Tile
              on={Boolean(c?.gameMode.on)}
              disabled={!c || c.gameMode.busy}
              busy={c?.gameMode.busy}
              icon={<Gamepad2 size={16} />}
              label="Modo Jogo"
              detail={c?.gameMode.busy ? 'Trocando…' : c?.gameMode.on ? 'Ativo' : 'Desligado'}
              onClick={() => c && actions.gameMode(!c.gameMode.on)}
              className={remote ? '' : 'pr-7'}
            />
            {/* Metade direita: abre a config do Modo Jogo (só no PC: lista de apps e atalhos) */}
            {!remote && (
              <SplitButton title="Configurar o Modo Jogo" on={Boolean(c?.gameMode.on)} onClick={onConfigureGame}>
                <ChevronRight size={16} />
              </SplitButton>
            )}
          </div>
        )}
      </div>

      {/* Conexões: Hotspot, Tailscale e VPN (só no Windows: capacidade quickSettings; sem ela, e no celular, nem a legenda aparece). As folhas abrem na coluna da direita */}
      {canQuick && (
        <div className="flex flex-col">
          <GroupTitle>Conexões</GroupTitle>
          <QuickToggles sheetHost={sheetHost} onOpenVpn={onOpenVpn} />
        </div>
      )}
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
      className={`flex h-[44px] min-w-0 items-center gap-1 rounded-2xl pl-1.5 pr-2 text-left transition disabled:cursor-default disabled:opacity-45 ${FOCUS} ${className} ${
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
  onPick: (mode: T) => void
}

// Fileira de modos (um aceso por vez), no topo do cartão Sistema: o título do grupo (14 px) fica acima e vira "Trocando…" enquanto o modo muda. Pílula de 32 px (botões de 24 px)
function Segmented<T extends string>({ label, options, value, busy, busyHint, disabled, onPick }: SegmentedProps<T>) {
  return (
    <div className="flex shrink-0 flex-col" data-part="power">
      <GroupTitle busy={busy}>{busy ? 'Trocando…' : label}</GroupTitle>
      <div className="flex gap-1 rounded-full bg-white/[0.06] p-1" title={busy ? busyHint : undefined}>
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
  system: SystemStats | null
  controls: DeviceControls | null
  actions: DeviceActions
  accessories: Accessory[]
  onOpenBackground: () => void
  onOpenDocker?: () => void
  onOpenPrinter?: () => void
  printerDot?: { color: string; label: string } | null
  printerIdle?: boolean
  onOpenPhone?: () => void
  phoneDot?: { color: string; label: string } | null
}

// Cartão Sistema: energia em cima (ao lado de CPU e GPU), números em 2 colunas (os acessórios ocupam as células livres) e, embaixo, as ferramentas com nome.
// Um gap só (GAP = 4 px) entre colunas, fileiras e grupos; ícones de 14 px; células de número de 19 px e de ferramenta de 32 px; títulos de grupo de 14 px.
// Avell com GPU: 46 (energia) + 65 (números) + 46 (Telas) + 46 (Windows) + 12 (3 gaps) = 215 de 226 px com 0 ou 1 acessório; com 2 ou mais o cartão rola por dentro (card-scroll)
function SystemCard({ system, controls, actions, accessories, onOpenBackground, onOpenDocker, onOpenPrinter, printerDot, printerIdle, onOpenPhone, phoneDot }: SystemCardProps) {
  const s = system
  const gpu = s?.gpu
  const canGpu = useCan('gpu')
  const showGpu = s?.hasGpu !== false && canGpu
  const remote = useRemote()
  const bat = s?.battery
  const BatIcon = bat?.charging ? BatteryCharging : bat?.plugged ? Plug : Battery

  return (
    <section className={`card flex min-h-0 min-w-0 flex-col py-2.5 ${GAP} ${remote ? 'shrink-0' : 'card-scroll'}`}>
      <PowerSection controls={controls} actions={actions} />
      <div className={`grid shrink-0 grid-cols-2 ${GAP}`} data-part="stats">
        <StatCell icon={<Cpu size={SYSTEM_ICON} />} label="CPU" pct={s?.cpu} value={s ? `${s.cpu}%` : '–'} />
        <StatCell
          icon={<MemoryStick size={SYSTEM_ICON} />}
          label="RAM"
          pct={s ? (s.ramUsed / s.ramTotal) * 100 : undefined}
          value={s ? `${s.ramUsed.toFixed(1)} / ${Math.round(s.ramTotal)} GB` : '–'}
        />
        {showGpu && (
          <>
            <StatCell icon={<Gauge size={SYSTEM_ICON} />} label="GPU" pct={gpu?.use} value={gpu ? `${gpu.use}% · ${gpu.temp}°C` : s ? 'n/d' : '–'} />
            <StatCell
              icon={<Layers size={SYSTEM_ICON} />}
              label="VRAM"
              pct={gpu ? (gpu.memUsed / gpu.memTotal) * 100 : undefined}
              value={gpu ? `${(gpu.memUsed / 1024).toFixed(1)} / ${Math.round(gpu.memTotal / 1024)} GB` : s ? 'n/d' : '–'}
            />
          </>
        )}
        <StatCell
          icon={<BatIcon size={SYSTEM_ICON} />}
          label="Bateria"
          title={bat ? `Bateria: ${bat.pct}%${bat.charging ? ' · carregando' : bat.plugged ? ' · na tomada' : ''}` : undefined}
          pct={bat?.pct}
          color={bat ? (bat.pct < 20 ? '#F87171' : '#34D399') : undefined}
          low={Boolean(bat && bat.pct < 20)}
          value={bat ? `${bat.pct}%` : s ? 'sem bateria' : '–'}
        />
        {accessories.map((d) => (
          <AccessoryCell key={d.id} device={d} />
        ))}
      </div>
      <Tools
        controls={controls}
        actions={actions}
        onOpenBackground={onOpenBackground}
        onOpenDocker={onOpenDocker}
        onOpenPrinter={onOpenPrinter}
        printerDot={printerDot}
        printerIdle={printerIdle}
        onOpenPhone={onOpenPhone}
        phoneDot={phoneDot}
      />
    </section>
  )
}

// Energia do Windows (qualquer note) ou Modo Avell (note com o app da Avell). Fora do Windows o host não tem modo de energia: sem valor, a linha some
function PowerSection({ controls: c, actions }: { controls: DeviceControls | null; actions: DeviceActions }) {
  const canAvell = useCan('avell')
  const hasPower = usePlatform() === 'windows'
  const hasAvell = Boolean(c?.avell) && canAvell
  if (c && !hasAvell) {
    if (!hasPower && c.powerMode === null) return null
    return <Segmented label="Energia" options={POWER} value={c.powerMode} busy={false} disabled={c.powerMode === null} onPick={actions.powerMode} />
  }
  return (
    <Segmented
      label="Modo Avell"
      options={AVELL}
      value={c?.avell?.mode ?? null}
      busy={Boolean(c?.avell?.busy || c?.gameMode.busy)}
      busyHint="O app da Avell abre rapidinho para trocar o modo"
      onPick={actions.avell}
      disabled={!c}
    />
  )
}

interface ToolsProps {
  controls: DeviceControls | null
  actions: DeviceActions
  onOpenBackground: () => void
  onOpenDocker?: () => void
  onOpenPrinter?: () => void
  printerDot?: { color: string; label: string } | null
  printerIdle?: boolean
  onOpenPhone?: () => void
  phoneDot?: { color: string; label: string } | null
}

// Ferramentas com nome, em dois grupos de 5 colunas iguais: "Telas" (as telas do próprio notch e o teclado) e "Windows ↗" (o que abre no Windows e o bloqueio).
// A lista de cada grupo vem de `toolRows` (lib/central.ts): no celular só Docker e Impressora em "Telas" e Bloquear em "Windows ↗"
function Tools({ controls, actions, onOpenBackground, onOpenDocker, onOpenPrinter, printerDot, printerIdle, onOpenPhone, phoneDot }: ToolsProps) {
  const canAvell = useCan('avell')
  const canBackground = useCan('background')
  const remote = useRemote()
  // Fora do Windows o "Config." e o "Bloquear" abrem o sistema da máquina, não o Windows
  const windowsTitle = usePlatform() === 'windows' ? 'Windows ↗' : 'Sistema ↗'
  const keyboard = controls?.keyboard ?? null
  const layouts = keyboard?.layouts ?? []
  const rows = toolRows({
    remote,
    hasAvell: Boolean(controls?.avell),
    canAvell,
    canBackground,
    docker: Boolean(onOpenDocker),
    printer: Boolean(onOpenPrinter),
    phone: Boolean(onOpenPhone),
    keyboard: layouts.length > 0,
  })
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
        return <ToolButton key={id} icon={<Settings size={SYSTEM_ICON} />} label="Config." title="Configurações" onClick={() => actions.launch('settings')} />
      case 'taskmgr':
        return <ToolButton key={id} icon={<Activity size={SYSTEM_ICON} />} label="Tarefas" title="Gerenciador de Tarefas" onClick={() => actions.launch('taskmgr')} />
      case 'snip':
        return <ToolButton key={id} icon={<Scissors size={SYSTEM_ICON} />} label="Captura" title="Captura de tela" onClick={() => actions.launch('snip')} />
      case 'lock':
        return <ToolButton key={id} icon={<Lock size={SYSTEM_ICON} />} label="Bloquear" title="Bloquear o note" onClick={() => actions.launch('lock')} />
      case 'avell':
        return <ToolButton key={id} icon={<Zap size={SYSTEM_ICON} />} label="Avell" title="Avell Custom Control" onClick={() => actions.launch('avell')} />
    }
  }

  return (
    <div className={`mt-auto flex shrink-0 flex-col ${GAP}`} data-part="tools">
      {rows.notch.length > 0 && (
        <div className="min-w-0" data-part="tools-notch-group">
          <GroupTitle>Telas</GroupTitle>
          <div className={`grid grid-cols-5 ${GAP}`} data-part="tools-notch">
            {rows.notch.map(tool)}
          </div>
        </div>
      )}
      <div className="min-w-0" data-part="tools-windows-group">
        <GroupTitle>{windowsTitle}</GroupTitle>
        <div className={`grid grid-cols-5 ${GAP}`} data-part="tools-windows">
          {rows.windows.map(tool)}
        </div>
      </div>
    </div>
  )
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
