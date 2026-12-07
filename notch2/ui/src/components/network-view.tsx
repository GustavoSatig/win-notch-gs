import { useEffect, useState, type ReactNode } from 'react'
import {
  Check,
  ChevronLeft,
  EthernetPort,
  ExternalLink,
  EyeOff,
  LoaderCircle,
  Lock,
  MapPinOff,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Waypoints,
  Wifi,
  WifiHigh,
  WifiLow,
  WifiOff,
  WifiZero,
} from 'lucide-react'
import { Switch } from './option-row'
import { WifiJoinForm } from './wifi-join-form'
import { useNetwork } from '../hooks/use-network'
import { useSystemName } from '../hooks/use-capabilities'
import { cableMaxSpeed, formatSpeed, joinErrorText, pingColor, SECURITY_LABEL, type NearbyNetwork, type NetworkState } from '../lib/network'
import type { DeviceActions } from './device-panel'

interface NetworkViewProps {
  actions: DeviceActions
  onBack: () => void
  /** campo de texto em uso: segura o painel aberto */
  onTyping: (typing: boolean) => void
}

// Lado direito: lista de redes, formulário de uma rede nova ou formulário de rede oculta
type WifiMode = { kind: 'list' } | { kind: 'join'; ssid: string } | { kind: 'hidden' }

// Tela "Rede": cabo, Wi-Fi, Tailscale e ping à esquerda; redes Wi-Fi (buscar, entrar com senha, oculta, esquecer) à direita
export function NetworkView({ actions, onBack, onTyping }: NetworkViewProps) {
  const sys = useSystemName()
  const { state, connecting, connect, scanning, scan, join, forget, joinResult, clearJoinResult } = useNetwork()
  const [pickedMode, setMode] = useState<WifiMode>({ kind: 'list' })
  const toList = () => {
    clearJoinResult()
    setMode({ kind: 'list' })
  }

  // Entrou na rede: o formulário fecha sozinho (o resultado some quando se abre outro formulário)
  const mode: WifiMode = joinResult?.ok ? { kind: 'list' } : pickedMode

  const joinTarget = mode.kind === 'join' ? (state?.nearby.find((n) => n.ssid === mode.ssid) ?? null) : null
  const formBusy = Boolean(connecting) && (mode.kind === 'hidden' || connecting === (mode.kind === 'join' ? mode.ssid : null))
  const formError = joinResult && !joinResult.ok && (mode.kind === 'hidden' || (mode.kind === 'join' && joinResult.ssid === mode.ssid)) ? joinErrorText(joinResult.reason) : null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Rede
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40">cabo, Wi-Fi, ping e Tailscale</span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[1.1fr_1fr] gap-3">
        <section className="card flex min-h-0 min-w-0 flex-col gap-0.5 py-3">
          {!state ? <Loading /> : <Links state={state} onWifi={(on) => actions.radio('wifi', on)} />}
        </section>

        <section className="card flex min-h-0 min-w-0 flex-col py-3">
          {mode.kind !== 'list' && state ? (
            <WifiJoinForm
              key={mode.kind === 'join' ? mode.ssid : 'hidden'}
              network={mode.kind === 'join' ? joinTarget : null}
              busy={formBusy}
              error={formError}
              onTyping={onTyping}
              onSubmit={join}
              onBack={toList}
            />
          ) : (
            <>
              <p className="mb-1 flex h-5 items-center justify-between gap-1 px-1 text-[11.5px] font-semibold text-white/60">
                <span className="truncate">Redes Wi-Fi</span>
                <span className="flex shrink-0 items-center gap-0.5">
                  <HeaderButton title="Buscar redes agora" onClick={scan} disabled={scanning || !state?.wifi.on}>
                    <RefreshCw size={11} className={scanning ? 'animate-spin' : ''} />
                    Buscar
                  </HeaderButton>
                  <HeaderButton title="Entrar numa rede oculta (que não aparece na lista)" onClick={() => {
                      clearJoinResult()
                      setMode({ kind: 'hidden' })
                    }} disabled={!state?.wifi.on}>
                    <EyeOff size={11} />
                    Oculta
                  </HeaderButton>
                  <HeaderButton title={`Abrir a lista de redes ${sys} (rede corporativa e outros casos)`} onClick={() => actions.launch('wifi')}>
                    {sys === 'do Windows' ? 'Windows' : 'Sistema'}
                    <ExternalLink size={11} />
                  </HeaderButton>
                </span>
              </p>
              <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
                {!state ? (
                  <Loading />
                ) : !state.wifi.on ? (
                  <div className="flex flex-col items-start gap-2 px-1.5 py-1">
                    <p className="text-[11.5px] text-white/40">O Wi-Fi está desligado.</p>
                    <button
                      type="button"
                      onClick={() => actions.radio('wifi', true)}
                      className="flex h-7 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95"
                    >
                      <Wifi size={13} />
                      Ligar o Wi-Fi
                    </button>
                  </div>
                ) : (
                  <>
                    {state.scanError === 'location' && <LocationNotice onOpen={() => actions.launch('location')} />}
                    <WifiList
                      state={state}
                      connecting={connecting}
                      onConnect={connect}
                      onJoin={(ssid) => {
                        clearJoinResult()
                        setMode({ kind: 'join', ssid })
                      }}
                      onForget={forget}
                      onOpenWindows={() => actions.launch('wifi')}
                    />
                  </>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function HeaderButton({ title, onClick, disabled, children }: { title: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="flex h-5 items-center gap-1 rounded-full px-1.5 text-[10.5px] font-semibold text-white/50 transition enabled:hover:bg-white/10 enabled:hover:text-white disabled:opacity-40"
    >
      {children}
    </button>
  )
}

// Windows com a Localização desligada não deixa nenhum app ver as redes
function LocationNotice({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="mb-1 flex flex-col items-start gap-1.5 rounded-xl bg-amber-300/[0.08] px-2 py-1.5">
      <p className="flex gap-1.5 text-[11px] leading-snug text-amber-200/90">
        <MapPinOff size={13} className="mt-px shrink-0" />O Windows está com a Localização desligada e por isso não deixa o notch ver as redes por perto.
      </p>
      <button
        type="button"
        onClick={onOpen}
        className="flex h-6 items-center gap-1.5 rounded-full bg-white/90 px-2.5 text-[11.5px] font-semibold text-black transition hover:bg-white active:scale-95"
      >
        Abrir ajustes de localização
        <ExternalLink size={11} />
      </button>
    </div>
  )
}

function Loading() {
  return (
    <p className="flex items-center gap-2 px-1.5 py-1 text-[11.5px] text-white/40">
      <LoaderCircle size={13} className="animate-spin" /> Lendo…
    </p>
  )
}

// Ícone do Wi-Fi pela força do sinal
function SignalIcon({ signal, size = 15 }: { signal: number | null; size?: number }) {
  if (signal === null) return <Wifi size={size} />
  if (signal >= 75) return <Wifi size={size} />
  if (signal >= 50) return <WifiHigh size={size} />
  if (signal >= 25) return <WifiLow size={size} />
  return <WifiZero size={size} />
}

function Links({ state, onWifi }: { state: NetworkState; onWifi: (on: boolean) => void }) {
  const { cable, wifi, tailscale, ping } = state
  const cableMax = cable ? cableMaxSpeed(cable.name) : null
  const slowCable = Boolean(cable?.connected && cable.speed && cableMax && cable.speed < cableMax && cable.speed <= 100)
  const viaCable = Boolean(cable?.connected)

  return (
    <>
      <LinkRow
        icon={<EthernetPort size={15} />}
        on={viaCable}
        title="Cabo"
        badge={viaCable ? 'em uso' : undefined}
        detail={
          cable?.connected ? [cable.speed ? formatSpeed(cable.speed) : null, cable.ip].filter(Boolean).join(' · ') : cable ? 'Sem cabo' : 'Sem placa de rede'
        }
        warn={slowCable}
      />
      {slowCable && cable && cableMax && (
        <p className="-mt-1 ml-[38px] flex gap-1 truncate text-[10.5px] leading-snug text-amber-200/90">
          <TriangleAlert size={11} className="mt-px shrink-0" />
          Placa vai até {formatSpeed(cableMax)}: cabo ou porta do roteador limitando.
        </p>
      )}
      <LinkRow
        icon={wifi.on ? <SignalIcon signal={wifi.signal} /> : <WifiOff size={15} />}
        on={wifi.connected}
        title={wifi.connected && wifi.ssid ? wifi.ssid : 'Wi-Fi'}
        badge={!viaCable && wifi.connected ? 'em uso' : undefined}
        detail={
          wifi.connected
            ? [wifi.signal !== null ? `${wifi.signal}%` : null, wifi.band, wifi.speed ? formatSpeed(wifi.speed) : null, wifi.ip].filter(Boolean).join(' · ')
            : wifi.on
              ? 'Ligado, sem rede'
              : 'Desligado'
        }
        action={
          wifi.available && (
            <button type="button" role="switch" aria-checked={wifi.on} title={wifi.on ? 'Desligar o Wi-Fi' : 'Ligar o Wi-Fi'} onClick={() => onWifi(!wifi.on)} className="flex shrink-0">
              <Switch on={wifi.on} />
            </button>
          )
        }
      />
      {tailscale.installed && (
        <LinkRow
          icon={<Waypoints size={15} />}
          on={tailscale.connected}
          title="Tailscale"
          detail={tailscale.connected ? (tailscale.ip ?? 'Conectado') : 'Desconectado'}
        />
      )}
      <div className="mt-auto flex gap-1.5 pt-1">
        <Ping label="Internet" ms={ping.internet} />
        <Ping label="Roteador" ms={ping.router} />
      </div>
    </>
  )
}

function LinkRow({
  icon,
  on,
  title,
  detail,
  badge,
  warn,
  action,
}: {
  icon: ReactNode
  on: boolean
  title: string
  detail: string
  badge?: string
  warn?: boolean
  action?: ReactNode
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl px-1.5 py-[3px]">
      <span className={`grid size-6 shrink-0 place-items-center rounded-full ${on ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.06] text-white/40'}`}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={`truncate text-[12.5px] font-medium ${on ? 'text-white' : 'text-white/60'}`}>{title}</span>
          {badge && (
            <span className="shrink-0 rounded-full bg-white/[0.08] px-1.5 text-[9.5px] font-semibold tracking-wide text-white/55 uppercase">{badge}</span>
          )}
        </span>
        <span className={`block truncate text-[10.5px] tabular-nums ${warn ? 'text-amber-200/90' : 'text-white/40'}`} title={detail}>
          {detail}
        </span>
      </span>
      {action}
    </div>
  )
}

function Ping({ label, ms }: { label: string; ms: number | null }) {
  const text = ms === null ? '…' : ms < 0 ? 'sem resposta' : `${ms} ms`
  return (
    <div
      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl bg-white/[0.05] px-2.5 py-1.5"
      title={label === 'Internet' ? 'Ping até 1.1.1.1 (Cloudflare)' : 'Ping até o roteador'}
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: pingColor(ms), boxShadow: `0 0 6px ${pingColor(ms)}` }} />
      <span className="truncate text-[11px] text-white/45">{label}</span>
      <span className="ml-auto shrink-0 text-[11.5px] font-semibold text-white/85 tabular-nums">{text}</span>
    </div>
  )
}

type Row = { ssid: string; signal: number | null; saved: boolean; security: NearbyNetwork['security'] | null; connectable: boolean }

const FORGET_CONFIRM_MS = 4000

// Redes por perto: salvas conectam com um clique; novas conectáveis abrem o formulário (senha); as demais abrem a lista do Windows.
// Sem busca recente: as salvas
function WifiList({
  state,
  connecting,
  onConnect,
  onJoin,
  onForget,
  onOpenWindows,
}: {
  state: NetworkState
  connecting: string | null
  onConnect: (name: string) => void
  onJoin: (ssid: string) => void
  onForget: (ssid: string) => void
  onOpenWindows: () => void
}) {
  const sys = useSystemName()
  const [confirming, setConfirming] = useState<string | null>(null)
  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(null), FORGET_CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [confirming])

  const current = state.wifi.connected ? state.wifi.ssid : null
  const fallback = !state.nearby.length
  const list: Row[] = fallback ? state.saved.map((ssid) => ({ ssid, signal: null, saved: true, security: null, connectable: false })) : state.nearby
  if (!list.length) return <p className="px-1.5 py-1 text-[11.5px] text-white/40">{state.scanning ? 'Buscando redes…' : 'Nenhuma rede por perto.'}</p>

  return (
    <>
      {fallback && !state.scanError && <p className="px-1.5 pb-1 text-[10.5px] text-white/50">Sem busca recente: mostrando as redes salvas. Toque em Buscar.</p>}
      {list.map((n) => {
        const isCurrent = n.ssid === current
        const isConnecting = n.ssid === connecting
        const locked = n.security !== null && n.security !== 'open'
        const newAndConnectable = !n.saved && n.connectable
        const title = isCurrent
          ? 'Conectado'
          : n.saved
            ? `Conectar em ${n.ssid}`
            : newAndConnectable
              ? `${n.ssid}: rede nova (${n.security ? SECURITY_LABEL[n.security] : ''}), abre o formulário`
              : `${n.ssid}: precisa da lista ${sys}`
        return (
          <div key={n.ssid} className={`group flex items-center rounded-xl transition ${isCurrent ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]'}`}>
            <button
              type="button"
              disabled={isCurrent || Boolean(connecting)}
              onClick={() => (n.saved ? onConnect(n.ssid) : newAndConnectable ? onJoin(n.ssid) : onOpenWindows())}
              title={title}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 py-[5px] text-left focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none disabled:cursor-default"
            >
              <span className={`grid size-5 shrink-0 place-items-center ${isCurrent ? 'text-white' : 'text-white/45'}`}>
                <SignalIcon signal={n.signal} size={14} />
              </span>
              <span className={`min-w-0 flex-1 truncate text-[12px] font-medium ${isCurrent ? 'text-white' : 'text-white/75'}`}>{n.ssid}</span>
              {locked && <Lock size={11} className="shrink-0 text-white/35" aria-label="Rede protegida" />}
              {isConnecting ? (
                <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-white/50">
                  <LoaderCircle size={12} className="animate-spin" /> Conectando…
                </span>
              ) : isCurrent ? (
                <Check size={14} className="shrink-0 text-emerald-400" />
              ) : n.saved ? (
                <span className="shrink-0 text-[10.5px] text-white/40">{n.signal !== null ? `${n.signal}%` : 'salva'}</span>
              ) : newAndConnectable ? (
                <span className="shrink-0 text-[10.5px] text-white/40">{n.signal}%</span>
              ) : (
                <ExternalLink size={12} className="shrink-0 text-white/30" />
              )}
            </button>
            {n.saved &&
              !isConnecting &&
              (confirming === n.ssid ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(null)
                    onForget(n.ssid)
                  }}
                  title={`Apagar a rede ${n.ssid} do Windows (a senha salva some)`}
                  className="mr-1 h-6 shrink-0 rounded-full bg-rose-500/20 px-2.5 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/30"
                >
                  Esquecer?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(n.ssid)}
                  title={`Esquecer ${n.ssid}`}
                  aria-label={`Esquecer ${n.ssid}`}
                  className="mr-1 grid size-6 shrink-0 place-items-center rounded-full text-white/30 transition hover:bg-white/10 hover:text-rose-200 focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
                >
                  <Trash2 size={12} />
                </button>
              ))}
          </div>
        )
      })}
    </>
  )
}
