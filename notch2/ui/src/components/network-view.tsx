import type { ReactNode } from 'react'
import {
  Check,
  ChevronLeft,
  EthernetPort,
  ExternalLink,
  LoaderCircle,
  TriangleAlert,
  Waypoints,
  Wifi,
  WifiHigh,
  WifiLow,
  WifiOff,
  WifiZero,
} from 'lucide-react'
import { Switch } from './option-row'
import { useNetwork } from '../hooks/use-network'
import { cableMaxSpeed, formatSpeed, pingColor, type NetworkState } from '../lib/network'
import type { DeviceActions } from './device-panel'

interface NetworkViewProps {
  actions: DeviceActions
  onBack: () => void
}

// Tela "Rede": cabo, Wi-Fi, Tailscale e ping à esquerda; redes Wi-Fi para trocar com um clique à direita
export function NetworkView({ actions, onBack }: NetworkViewProps) {
  const { state, connecting, connect } = useNetwork()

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
          <p className="mb-1 flex h-5 items-center justify-between px-1 text-[11.5px] font-semibold text-white/60">
            Redes Wi-Fi
            <button
              type="button"
              onClick={() => actions.launch('wifi')}
              title="Abrir a lista de redes do Windows (rede nova, com senha)"
              className="flex h-5 items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              Windows
              <ExternalLink size={11} />
            </button>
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
              <WifiList state={state} connecting={connecting} onConnect={connect} onOpenWindows={() => actions.launch('wifi')} />
            )}
          </div>
        </section>
      </div>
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

// Redes por perto (salvas conectam com um clique; novas abrem a lista do Windows); sem busca recente: as salvas
function WifiList({
  state,
  connecting,
  onConnect,
  onOpenWindows,
}: {
  state: NetworkState
  connecting: string | null
  onConnect: (name: string) => void
  onOpenWindows: () => void
}) {
  const current = state.wifi.connected ? state.wifi.ssid : null
  const list = state.nearby.length ? state.nearby : state.saved.map((ssid) => ({ ssid, signal: null as number | null, saved: true }))
  if (!list.length) return <p className="px-1.5 py-1 text-[11.5px] text-white/40">Nenhuma rede por perto.</p>

  return (
    <>
      {!state.nearby.length && <p className="px-1.5 pb-1 text-[10.5px] text-white/35">Sem busca recente: mostrando as redes salvas.</p>}
      {list.map((n) => {
        const isCurrent = n.ssid === current
        const isConnecting = n.ssid === connecting
        return (
          <button
            key={n.ssid}
            type="button"
            disabled={isCurrent || Boolean(connecting)}
            onClick={() => (n.saved ? onConnect(n.ssid) : onOpenWindows())}
            title={isCurrent ? 'Conectado' : n.saved ? `Conectar em ${n.ssid}` : `${n.ssid}: rede nova, abre a lista do Windows para pôr a senha`}
            className={`flex w-full items-center gap-2.5 rounded-xl px-1.5 py-[5px] text-left transition disabled:cursor-default ${
              isCurrent ? 'bg-white/[0.09]' : 'enabled:hover:bg-white/[0.05]'
            }`}
          >
            <span className={`grid size-5 shrink-0 place-items-center ${isCurrent ? 'text-white' : 'text-white/45'}`}>
              <SignalIcon signal={n.signal} size={14} />
            </span>
            <span className={`min-w-0 flex-1 truncate text-[12px] font-medium ${isCurrent ? 'text-white' : 'text-white/75'}`}>{n.ssid}</span>
            {isConnecting ? (
              <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-white/50">
                <LoaderCircle size={12} className="animate-spin" /> Conectando…
              </span>
            ) : isCurrent ? (
              <Check size={14} className="shrink-0 text-emerald-400" />
            ) : n.saved ? (
              <span className="shrink-0 text-[10.5px] text-white/30">{n.signal !== null ? `${n.signal}%` : 'salva'}</span>
            ) : (
              <ExternalLink size={12} className="shrink-0 text-white/30" />
            )}
          </button>
        )
      })}
    </>
  )
}
