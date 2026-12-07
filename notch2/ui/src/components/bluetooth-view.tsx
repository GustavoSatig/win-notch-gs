import type { ReactNode } from 'react'
import { Bluetooth, BluetoothOff, ChevronLeft, ExternalLink, Gamepad2, Headphones, Keyboard, LoaderCircle, Mouse, Smartphone } from 'lucide-react'
import { Switch } from './option-row'
import { useBluetooth } from '../hooks/use-bluetooth'
import { useSystemName } from '../hooks/use-capabilities'
import { BT_KIND_LABEL, btBatteryColor, sortBluetooth, type BluetoothDevice, type BluetoothKind } from '../lib/bluetooth'
import { LOW_BATTERY } from '../lib/accessories'
import type { DeviceActions } from './device-panel'

const KIND_ICON: Record<BluetoothKind, ReactNode> = {
  mouse: <Mouse size={15} />,
  keyboard: <Keyboard size={15} />,
  headset: <Headphones size={15} />,
  controller: <Gamepad2 size={15} />,
  phone: <Smartphone size={15} />,
  other: <Bluetooth size={15} />,
}

interface BluetoothViewProps {
  actions: DeviceActions
  onBack: () => void
}

// Tela "Bluetooth": aparelhos pareados (conectados primeiro) com tipo e bateria; fone conecta/desconecta com um clique
export function BluetoothView({ actions, onBack }: BluetoothViewProps) {
  const { state, link, setRadio } = useBluetooth()
  const sys = useSystemName()
  const radioOn = Boolean(state?.radio.on)
  const devices = state ? sortBluetooth(state.devices) : []
  const connected = devices.filter((d) => d.connected).length

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Bluetooth
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40">
          {!state ? 'aparelhos pareados' : `${devices.length} pareado${devices.length === 1 ? '' : 's'}${connected ? ` · ${connected} conectado${connected === 1 ? '' : 's'}` : ''}`}
        </span>
        {state?.radio.available && (
          <button
            type="button"
            role="switch"
            aria-checked={radioOn}
            onClick={() => setRadio(!radioOn)}
            title={radioOn ? 'Desligar o Bluetooth' : 'Ligar o Bluetooth'}
            className="flex h-6 shrink-0 items-center gap-2 rounded-full pr-1 pl-2.5 text-[11.5px] font-semibold text-white/70 transition hover:bg-white/[0.07] hover:text-white"
          >
            {radioOn ? 'Ligado' : 'Desligado'}
            <Switch on={radioOn} />
          </button>
        )}
        <button
          type="button"
          onClick={() => actions.launch('bluetooth')}
          title={`Abrir Bluetooth nas Configurações ${sys} (parear aparelho novo)`}
          className="flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white"
        >
          Configurações
          <ExternalLink size={11} />
        </button>
      </div>

      <section className="card flex min-h-0 flex-1 flex-col py-3">
        {!state ? (
          <p className="flex items-center gap-2 px-1.5 py-1 text-[11.5px] text-white/40">
            <LoaderCircle size={13} className="animate-spin" /> Lendo…
          </p>
        ) : (
          <>
            {!radioOn && (
              <div className="mb-2 flex items-center gap-3 rounded-xl bg-white/[0.04] px-2.5 py-2">
                <BluetoothOff size={15} className="shrink-0 text-white/45" />
                <p className="min-w-0 flex-1 text-[11.5px] text-white/50">
                  {state.radio.available ? 'O Bluetooth está desligado: nada conecta até ligar.' : 'Este note não tem Bluetooth (ou o adaptador está desativado).'}
                </p>
                {state.radio.available && (
                  <button
                    type="button"
                    onClick={() => setRadio(true)}
                    className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95"
                  >
                    <Bluetooth size={13} />
                    Ligar o Bluetooth
                  </button>
                )}
              </div>
            )}
            {devices.length === 0 ? (
              <p className="px-1.5 py-1 text-[11.5px] text-white/40">Nenhum aparelho pareado. Pareie pelas Configurações {sys}.</p>
            ) : (
              <div className="notch-scroll -mr-1.5 grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-x-3 gap-y-0.5 overflow-y-auto pr-1.5">
                {devices.map((d) => (
                  <DeviceRow
                    key={d.id}
                    device={d}
                    radioOn={radioOn}
                    onClick={() => (d.canConnect ? link(d.id, !d.connected) : actions.launch('bluetooth'))}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}

// Aparelho: o card inteiro conecta/desconecta (fone) ou abre as Configurações (os outros: o Windows não deixa sem admin)
function DeviceRow({ device: d, radioOn, onClick }: { device: BluetoothDevice; radioOn: boolean; onClick: () => void }) {
  const busy = d.busy !== null
  const sys = useSystemName()
  const action = d.canConnect ? (d.connected ? 'Desconectar' : 'Conectar') : 'Configurações'
  const detail = [BT_KIND_LABEL[d.kind], d.connected ? 'conectado' : 'desconectado', d.le ? 'LE' : null].filter(Boolean).join(' · ')
  const title = d.canConnect
    ? `${d.name}: clique para ${d.connected ? 'desconectar' : 'conectar'}`
    : `${d.name}: conectar e desconectar ${BT_KIND_LABEL[d.kind].toLowerCase()} só pelas Configurações ${sys}`
  return (
    <button
      type="button"
      disabled={!radioOn || busy}
      onClick={onClick}
      title={radioOn ? title : 'Ligue o Bluetooth primeiro'}
      className="group flex w-full min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-[5px] text-left transition enabled:hover:bg-white/[0.06] disabled:cursor-default"
    >
      <span className={`grid size-7 shrink-0 place-items-center rounded-full ${d.connected ? 'bg-sky-400/15 text-sky-300' : 'bg-white/[0.06] text-white/40'}`}>
        {KIND_ICON[d.kind]}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[12.5px] font-medium ${d.connected ? 'text-white' : 'text-white/65'}`}>{d.name}</span>
        <span className="block truncate text-[10.5px] text-white/40">{detail}</span>
      </span>
      {d.level !== null && <BatteryChip level={d.level} />}
      {busy ? (
        <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-white/50">
          <LoaderCircle size={12} className="animate-spin" />
          {d.busy === 'connect' ? 'Conectando…' : 'Desconectando…'}
        </span>
      ) : (
        radioOn && (
          <span className="flex shrink-0 items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold text-white/35 transition group-hover:bg-white/[0.08] group-hover:text-white/80">
            {action}
            {!d.canConnect && <ExternalLink size={10} />}
          </span>
        )
      )}
    </button>
  )
}

function BatteryChip({ level }: { level: number }) {
  const color = btBatteryColor(level)
  return (
    <span
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
        level < LOW_BATTERY ? 'bg-rose-500/15 text-rose-200' : 'bg-white/[0.06] text-white/75'
      }`}
    >
      <span className="relative h-[7px] w-4 shrink-0 rounded-[2px] ring-1 ring-white/35">
        <span className="absolute inset-y-px left-px rounded-[1px]" style={{ width: `max(2px, calc(${level}% - 2px))`, background: color }} />
      </span>
      {level}%
    </span>
  )
}
