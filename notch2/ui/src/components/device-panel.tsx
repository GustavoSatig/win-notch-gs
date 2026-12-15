import { Fragment, useState, type ReactNode } from 'react'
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
import { AccessoryRow } from './accessories'
import { QuickToggles } from './quick-toggles'
import type { Accessory } from '../lib/accessories'
import { usageColor, type AvellMode, type DeviceControls, type KeyboardState, type LaunchTarget, type PowerMode, type RadioKind, type SystemStats } from '../lib/device'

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

// Aba "Note": controles à esquerda, números do sistema e atalhos à direita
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
    <SystemCard system={system} hasAvell={Boolean(controls?.avell)} keyboard={controls?.keyboard ?? null} accessories={accessories} onLaunch={actions.launch} onKeyboard={actions.keyboardLayout} onOpenBackground={onOpenBackground} onOpenDocker={onOpenDocker} onOpenPrinter={onOpenPrinter} printerDot={printerDot} printerIdle={printerIdle} onOpenPhone={onOpenPhone} phoneDot={phoneDot} />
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
  const canAvell = useCan('avell')
  const canQuick = useCan('quickSettings') // no celular a capacidade vem desligada (remoteCapabilities): a fileira "Conexões" (Hotspot, Tailscale, VPN) não aparece
  const remote = useRemote()
  // Fora do Windows o host não tem modo de energia: sem valor, a linha some
  const hasPower = usePlatform() === 'windows'
  const hasAvell = Boolean(c?.avell) && canAvell
  const volume = c?.volume ?? null
  const VolumeIcon = c?.muted ? VolumeX : volume !== null && volume < 50 ? Volume1 : Volume2

  return (
    // Cabe na altura do painel (310 px) com tudo ligado: sliders, 3 blocos, a fileira Hotspot/Tailscale/VPN e o modo Avell. Não rola por dentro: as folhas das pílulas abrem na coluna da direita (PanelSheet), nunca por cima destes controles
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

      {/* Conexões: Hotspot, Tailscale e VPN (só no Windows: capacidade quickSettings). As folhas abrem na coluna da direita */}
      {canQuick && <QuickToggles sheetHost={sheetHost} onOpenVpn={onOpenVpn} />}

      {c && !hasAvell ? (
        (hasPower || c.powerMode !== null) && <Segmented label="Energia" options={POWER} value={c.powerMode} busy={false} disabled={c.powerMode === null} onPick={actions.powerMode} />
      ) : (
        <Segmented
          label="Modo Avell"
          options={AVELL}
          value={c?.avell?.mode ?? null}
          busy={Boolean(c?.avell?.busy || c?.gameMode.busy)}
          busyHint="O app da Avell abre rapidinho para trocar o modo"
          onPick={actions.avell}
          disabled={!c}
        />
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
  { mode: 'Office', label: 'Office', icon: <Leaf size={13} /> },
  { mode: 'Balance', label: 'Balance', icon: <Gauge size={13} /> },
  { mode: 'Turbo', label: 'Turbo', icon: <Zap size={13} /> },
]

// Modo de energia do Windows: o mesmo controle em qualquer note sem a Avell
const POWER: ModeOption<PowerMode>[] = [
  { mode: 'efficiency', label: 'Eficiência', icon: <Leaf size={13} /> },
  { mode: 'balanced', label: 'Equilíbrio', icon: <Gauge size={13} /> },
  { mode: 'performance', label: 'Turbo', icon: <Zap size={13} /> },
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

// Fileira de modos (um aceso por vez)
function Segmented<T extends string>({ label, options, value, busy, busyHint, disabled, onPick }: SegmentedProps<T>) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-[62px] shrink-0 text-[11px] leading-tight text-white/50">{busy ? 'Trocando…' : label}</span>
      <div className="flex flex-1 gap-1 rounded-full bg-white/[0.06] p-1" title={busy ? busyHint : undefined}>
        {options.map((a) => {
          const active = a.mode === value
          return (
            <button
              key={a.mode}
              type="button"
              disabled={disabled || busy}
              onClick={() => onPick(a.mode)}
              className={`flex h-[26px] flex-1 items-center justify-center gap-1.5 rounded-full text-[11.5px] font-semibold transition disabled:cursor-default ${FOCUS} ${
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

const SHORTCUTS: { target: LaunchTarget; title: string; icon: ReactNode }[] = [
  { target: 'avell', title: 'Avell Custom Control', icon: <Zap size={15} /> },
  { target: 'settings', title: 'Configurações', icon: <Settings size={15} /> },
  { target: 'taskmgr', title: 'Gerenciador de Tarefas', icon: <Activity size={15} /> },
  { target: 'snip', title: 'Captura de tela', icon: <Scissors size={15} /> },
  { target: 'lock', title: 'Bloquear o note', icon: <Lock size={15} /> },
]

interface SystemCardProps {
  system: SystemStats | null
  /** app da Avell instalado (atalho para ele) */
  hasAvell: boolean
  keyboard: KeyboardState | null
  accessories: Accessory[]
  onLaunch: (target: LaunchTarget) => void
  onKeyboard: (id: string) => void
  onOpenBackground: () => void
  onOpenDocker?: () => void
  onOpenPrinter?: () => void
  printerDot?: { color: string; label: string } | null
  printerIdle?: boolean
  onOpenPhone?: () => void
  phoneDot?: { color: string; label: string } | null
}

function SystemCard({ system, hasAvell, keyboard, accessories, onLaunch, onKeyboard, onOpenBackground, onOpenDocker, onOpenPrinter, printerDot, printerIdle, onOpenPhone, phoneDot }: SystemCardProps) {
  const s = system
  const gpu = s?.gpu
  const canGpu = useCan('gpu')
  const canAvell = useCan('avell')
  const canBackground = useCan('background')
  const showGpu = s?.hasGpu !== false && canGpu
  const remote = useRemote()
  // Celular: o host só aceita "Bloquear o note" (os outros atalhos abririam janelas na tela do PC)
  const shortcuts = remote ? SHORTCUTS.filter((x) => x.target === 'lock') : hasAvell && canAvell ? SHORTCUTS : SHORTCUTS.filter((x) => x.target !== 'avell')
  const bat = s?.battery
  const BatIcon = bat?.charging ? BatteryCharging : bat?.plugged ? Plug : Battery

  return (
    <section className={`card flex min-h-0 min-w-0 flex-col gap-2.5 py-2.5 ${remote ? 'shrink-0' : 'card-scroll'}`}>
      <div className={`flex flex-1 flex-col justify-around ${remote ? 'gap-2' : ''}`}>
        <Stat icon={<Cpu size={13} />} label="CPU" pct={s?.cpu} value={s ? `${s.cpu}%` : '–'} />
        <Stat
          icon={<MemoryStick size={13} />}
          label="RAM"
          pct={s ? (s.ramUsed / s.ramTotal) * 100 : undefined}
          value={s ? `${s.ramUsed.toFixed(1)} / ${Math.round(s.ramTotal)} GB` : '–'}
        />
        {showGpu && (
          <>
            <Stat icon={<Gauge size={13} />} label="GPU" pct={gpu?.use} value={gpu ? `${gpu.use}% · ${gpu.temp}°C` : s ? 'n/d' : '–'} />
            <Stat
              icon={<Layers size={13} />}
              label="VRAM"
              pct={gpu ? (gpu.memUsed / gpu.memTotal) * 100 : undefined}
              value={gpu ? `${(gpu.memUsed / 1024).toFixed(1)} / ${Math.round(gpu.memTotal / 1024)} GB` : s ? 'n/d' : '–'}
            />
          </>
        )}
        <Stat
          icon={<BatIcon size={13} />}
          label="Bateria"
          pct={bat?.pct}
          color={bat ? (bat.pct < 20 ? '#F87171' : '#34D399') : undefined}
          value={bat ? `${bat.pct}%${bat.charging ? ' · carregando' : bat.plugged ? ' · na tomada' : ''}` : s ? 'sem bateria' : '–'}
        />
      </div>
      <AccessoryRow devices={accessories} />
      <div className="flex justify-between gap-1">
        {!remote && keyboard && keyboard.layouts.length > 0 && <KeyboardChip keyboard={keyboard} onPick={onKeyboard} />}
        {shortcuts.map((sc) => (
          <Fragment key={sc.target}>
            {/* Ao lado do Gerenciador de Tarefas: abre a tela "Segundo plano" (inicialização e apps rodando) */}
            {sc.target === 'taskmgr' && canBackground && (
              <button
                type="button"
                title="Segundo plano: o que abre com o Windows e o que está rodando"
                onClick={onOpenBackground}
                className={`grid h-8 flex-1 place-items-center rounded-xl bg-white/[0.06] text-white/65 transition hover:bg-white/[0.12] hover:text-white ${FOCUS}`}
              >
                <ListChecks size={15} />
              </button>
            )}
            <button
              type="button"
              title={sc.title}
              onClick={() => onLaunch(sc.target)}
              className={`grid h-8 flex-1 place-items-center rounded-xl bg-white/[0.06] text-white/65 transition hover:bg-white/[0.12] hover:text-white ${FOCUS}`}
            >
              {sc.icon}
            </button>
          </Fragment>
        ))}
        {/* Docker: só com o docker.exe instalado */}
        {onOpenDocker && (
          <button
            type="button"
            title="Docker: containers e imagens"
            onClick={onOpenDocker}
            className={`grid h-8 flex-1 place-items-center rounded-xl bg-white/[0.06] text-white/65 transition hover:bg-white/[0.12] hover:text-white ${FOCUS}`}
          >
            <Container size={15} />
          </button>
        )}
        {/* Impressora 3D (OctoPrint): sempre que o módulo está ligado; o ponto mostra aquecida e parada, imprimindo ou erro */}
        {onOpenPrinter && (
          <button
            type="button"
            title={printerDot ? `Impressora 3D: ${printerDot.label}` : printerIdle ? 'Impressora 3D: falta configurar' : 'Impressora 3D'}
            onClick={onOpenPrinter}
            className={`relative grid h-8 flex-1 place-items-center rounded-xl bg-white/[0.06] text-white/65 transition hover:bg-white/[0.12] hover:text-white ${FOCUS}`}
          >
            <Printer size={15} className={printerIdle ? 'opacity-45' : undefined} />
            {printerDot && <span className="absolute top-1.5 right-2 size-[7px] rounded-full" aria-label={printerDot.label} style={{ background: printerDot.color }} />}
          </button>
        )}
        {/* Celular: mandar o texto copiado no PC (só com o celular ligado e um aparelho pareado); o ponto mostra que espera o celular pegar */}
        {onOpenPhone && (
          <button
            type="button"
            title={phoneDot ? `Celular: ${phoneDot.label}` : 'Celular: mandar o texto copiado'}
            onClick={onOpenPhone}
            data-phone-open
            className={`relative grid h-8 flex-1 place-items-center rounded-xl bg-white/[0.06] text-white/65 transition hover:bg-white/[0.12] hover:text-white ${FOCUS}`}
          >
            <Smartphone size={15} />
            {phoneDot && <span className="absolute top-1.5 right-2 size-[7px] rounded-full" aria-label={phoneDot.label} style={{ background: phoneDot.color }} />}
          </button>
        )}
      </div>
    </section>
  )
}

// Idioma do teclado da janela em que você digita (US / ABNT); clique troca para o próximo (como o Win+Espaço)
function KeyboardChip({ keyboard, onPick }: { keyboard: KeyboardState | null; onPick: (id: string) => void }) {
  const layouts = keyboard?.layouts ?? []
  const index = layouts.findIndex((l) => l.id === keyboard?.current)
  const current = index >= 0 ? layouts[index] : null
  const next = layouts.length > 1 ? layouts[(index + 1) % layouts.length] : null
  return (
    <button
      type="button"
      disabled={!next}
      onClick={() => next && onPick(next.id)}
      title={current ? `Teclado: ${current.label} (${current.name})${next ? ` · clique para ${next.label}` : ''}` : 'Teclado'}
      className={`flex h-8 flex-[1.3] items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] text-white/65 transition enabled:hover:bg-white/[0.12] enabled:hover:text-white disabled:opacity-50 ${FOCUS}`}
    >
      <Keyboard size={14} />
      <span className="text-[11px] font-bold tracking-wide">{current?.label ?? '–'}</span>
    </button>
  )
}

// Linha do sistema: ícone, nome, barra fina colorida pelo uso e valor
function Stat({ icon, label, pct, value, color }: { icon: ReactNode; label: string; pct?: number; value: string; color?: string }) {
  const width = pct === undefined ? 0 : Math.max(2, Math.min(100, pct))
  return (
    <div className="grid grid-cols-[14px_52px_1fr_auto] items-center gap-2 text-[11.5px]">
      <span className="text-white/45">{icon}</span>
      <span className="font-medium text-white/70">{label}</span>
      <div className="h-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${width}%`, background: color ?? (pct === undefined ? 'transparent' : usageColor(pct)) }}
        />
      </div>
      <span className="min-w-[78px] text-right font-medium text-white/80 tabular-nums">{value}</span>
    </div>
  )
}
