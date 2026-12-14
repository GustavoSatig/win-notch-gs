import { useCallback, useState } from 'react'
import { Bluetooth, BluetoothOff, ChevronLeft, ExternalLink, LoaderCircle, Plus } from 'lucide-react'
import { Switch } from './option-row'
import { BluetoothPairView } from './bluetooth-pair-view'
import { KIND_ICON } from './bluetooth-kind-icon'
import { useBluetooth } from '../hooks/use-bluetooth'
import { useCan, useSystemName } from '../hooks/use-capabilities'
import { useRemote } from '../hooks/use-remote'
import { BT_KIND_LABEL, btBatteryColor, sortBluetooth, type BluetoothDevice } from '../lib/bluetooth'
import { LOW_BATTERY } from '../lib/accessories'
import type { DeviceActions } from './device-panel'

interface BluetoothViewProps {
  actions: DeviceActions
  onBack: () => void
  /** campo em uso: segura o painel aberto (o pareamento usa enquanto roda) */
  onTyping: (typing: boolean) => void
}

// Tela "Bluetooth": aparelhos pareados (conectados primeiro) com tipo e bateria; fone conecta/desconecta com um clique.
// "Parear novo" abre a subtela que procura e pareia sem sair do notch (as Configurações ficam como saída de emergência)
export function BluetoothView({ actions, onBack, onTyping }: BluetoothViewProps) {
  const { state, link, setRadio } = useBluetooth()
  const sys = useSystemName()
  const canPair = useCan('btPair')
  const remote = useRemote() // celular: parear e abrir as Configurações do Windows ficam no PC
  const [pairing, setPairing] = useState(false)
  const closePairing = useCallback(() => setPairing(false), [])
  const radioOn = Boolean(state?.radio.on)
  const devices = state ? sortBluetooth(state.devices) : []
  const connected = devices.filter((d) => d.connected).length

  if (pairing && canPair && radioOn) return <BluetoothPairView actions={actions} onBack={closePairing} onTyping={onTyping} />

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
        {canPair && (
          <button
            type="button"
            disabled={!radioOn}
            onClick={() => setPairing(true)}
            title={radioOn ? 'Procurar e parear um aparelho novo' : 'Ligue o Bluetooth primeiro'}
            className="flex h-6 shrink-0 items-center gap-1 rounded-full bg-white/90 px-2.5 text-[11.5px] font-semibold text-black transition hover:bg-white active:scale-95 disabled:cursor-default disabled:bg-white/10 disabled:text-white/35 disabled:hover:bg-white/10 disabled:active:scale-100"
          >
            <Plus size={12} />
            Parear novo
          </button>
        )}
        {!remote && (
          <button
            type="button"
            onClick={() => actions.launch('bluetooth')}
            title={canPair ? `Abrir Bluetooth nas Configurações ${sys} (se parear pelo notch não resolver)` : `Abrir Bluetooth nas Configurações ${sys} (parear aparelho novo)`}
            className="flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            Configurações
            <ExternalLink size={11} />
          </button>
        )}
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
              <p className="px-1.5 py-1 text-[11.5px] text-white/40">
                {canPair ? 'Nenhum aparelho pareado. Use "Parear novo" para procurar um.' : `Nenhum aparelho pareado. Pareie pelas Configurações ${sys}.`}
              </p>
            ) : (
              <div className={`notch-scroll -mr-1.5 grid min-h-0 flex-1 auto-rows-min gap-x-3 gap-y-0.5 overflow-y-auto pr-1.5 ${remote ? 'grid-cols-1' : 'grid-cols-2'}`}>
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
  const remote = useRemote() // celular: aparelho que só conecta pelas Configurações do Windows fica sem ação
  const action = d.canConnect ? (d.connected ? 'Desconectar' : 'Conectar') : 'Configurações'
  const detail = [BT_KIND_LABEL[d.kind], d.connected ? 'conectado' : 'desconectado', d.le ? 'LE' : null].filter(Boolean).join(' · ')
  const title = d.canConnect
    ? `${d.name}: clique para ${d.connected ? 'desconectar' : 'conectar'}`
    : `${d.name}: conectar e desconectar ${BT_KIND_LABEL[d.kind].toLowerCase()} só pelas Configurações ${sys}`
  return (
    <button
      type="button"
      disabled={!radioOn || busy || (remote && !d.canConnect)}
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
        radioOn &&
        (d.canConnect || !remote) && (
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
