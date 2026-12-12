import { useEffect, type ReactNode } from 'react'
import { Bluetooth, Check, ChevronLeft, ExternalLink, LoaderCircle, RefreshCw, TriangleAlert, X } from 'lucide-react'
import { KIND_ICON } from './bluetooth-kind-icon'
import { useBluetoothPair } from '../hooks/use-bluetooth-pair'
import { useCan, useSystemName } from '../hooks/use-capabilities'
import { BT_KIND_LABEL } from '../lib/bluetooth'
import { needsSettings, PAIR_DONE_HOLD_MS, PAIR_REASON_TEXT, pairActive, pairName, pairStageText, signalBars, type FoundDevice, type PairReason, type PairStage } from '../lib/bluetooth-pair'
import type { DeviceActions } from './device-panel'

interface BluetoothPairViewProps {
  actions: DeviceActions
  onBack: () => void
  /** segura o painel aberto enquanto o pareamento roda (o mouse pode sair para olhar o aparelho) */
  onTyping: (typing: boolean) => void
}

const PRIMARY = 'flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95'
const GHOST = 'flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white'

// Subtela "Parear novo": procura aparelhos por 30 s (clássico e LE) e pareia com PIN de confirmação, sem abrir as Configurações
export function BluetoothPairView({ actions, onBack, onTyping }: BluetoothPairViewProps) {
  const { found, pair, scan, start, answer, cancel } = useBluetoothPair()
  const supported = useCan('btPair')
  const sys = useSystemName()
  const active = pair !== null && pairActive(pair.stage)
  const done = pair?.stage === 'paired'

  useEffect(() => {
    onTyping(active)
    return () => onTyping(false)
  }, [active, onTyping])

  // Pareado: mostra a confirmação um instante e volta à lista de pareados (que o host já releu)
  useEffect(() => {
    if (!done) return
    const timer = window.setTimeout(onBack, PAIR_DONE_HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [done, onBack])

  const count = found.devices.length
  const status = pair ? 'pareando' : found.scanning ? 'procurando…' : count ? `${count} aparelho${count === 1 ? '' : 's'} novo${count === 1 ? '' : 's'}` : 'busca parada'

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Parear novo
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40">{supported ? status : 'indisponível aqui'}</span>
        {supported && !pair && !found.scanning && (
          <button type="button" onClick={scan} className="flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold text-white/70 transition hover:bg-white/10 hover:text-white">
            <RefreshCw size={11} />
            Procurar de novo
          </button>
        )}
        <button
          type="button"
          onClick={() => actions.launch('bluetooth')}
          title={`Abrir Bluetooth nas Configurações ${sys} (se o pareamento por aqui não resolver)`}
          className="flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white"
        >
          Configurações
          <ExternalLink size={11} />
        </button>
      </div>

      <section className="card flex min-h-0 flex-1 flex-col py-3">
        {!supported ? (
          <Notice icon={<TriangleAlert size={15} />} text={`Não deu para parear por aqui neste computador. Use as Configurações ${sys}.`} />
        ) : pair ? (
          <PairProgress
            stage={pair.stage}
            pin={pair.pin}
            reason={pair.reason}
            name={pairName(found.devices, pair.id)}
            onYes={() => answer(pair.id, true)}
            onNo={() => answer(pair.id, false)}
            onCancel={cancel}
            onRetry={scan}
            onSettings={() => actions.launch('bluetooth')}
            onDone={onBack}
          />
        ) : count === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
            {found.scanning ? (
              <>
                <LoaderCircle size={20} className="animate-spin text-white/50" />
                <p className="text-[12.5px] font-medium text-white/80">Procurando aparelhos…</p>
                <p className="max-w-[320px] text-[11px] text-white/40">Coloque o fone, mouse ou teclado em modo de pareamento. No celular, deixe o Bluetooth aberto.</p>
              </>
            ) : (
              <>
                <Bluetooth size={20} className="text-white/35" />
                <p className="text-[12.5px] font-medium text-white/80">Nenhum aparelho novo por perto</p>
                <p className="max-w-[320px] text-[11px] text-white/40">Confira se ele está em modo de pareamento e procure de novo. Quem já está pareado fica na outra lista.</p>
                <button type="button" onClick={scan} className={`${PRIMARY} mt-1`}>
                  <RefreshCw size={13} />
                  Procurar de novo
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="notch-scroll -mr-1.5 grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-x-3 gap-y-0.5 overflow-y-auto pr-1.5">
            {found.devices.map((device) => (
              <FoundRow key={device.id} device={device} onPair={() => start(device.id)} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

// Aparelho achado: o card inteiro pareia
function FoundRow({ device: d, onPair }: { device: FoundDevice; onPair: () => void }) {
  const detail = [BT_KIND_LABEL[d.kind], d.le ? 'LE' : null].filter(Boolean).join(' · ')
  return (
    <button
      type="button"
      onClick={onPair}
      title={`Parear com ${d.name}`}
      className="group flex w-full min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-[5px] text-left transition hover:bg-white/[0.06]"
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/[0.06] text-white/55">{KIND_ICON[d.kind]}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-medium text-white/80">{d.name}</span>
        <span className="block truncate text-[10.5px] text-white/40">{detail}</span>
      </span>
      <SignalBars signal={d.signal} />
      <span className="flex shrink-0 items-center rounded-full px-2 text-[10.5px] font-semibold text-white/35 transition group-hover:bg-white/[0.08] group-hover:text-white/80">Parear</span>
    </button>
  )
}

// Quatro barras de sinal (some se o aparelho não informa)
function SignalBars({ signal }: { signal: number | null }) {
  const bars = signalBars(signal)
  if (bars === 0) return null
  return (
    <span className="flex h-3 shrink-0 items-end gap-[2px]" title={`Sinal ${signal}%`} aria-label={`Sinal ${signal}%`}>
      {[1, 2, 3, 4].map((n) => (
        <span key={n} className={`w-[3px] rounded-[1px] ${n <= bars ? 'bg-white/70' : 'bg-white/15'}`} style={{ height: `${n * 25}%` }} />
      ))}
    </span>
  )
}

function Notice({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <p className="flex items-center gap-2 px-1.5 py-1 text-[11.5px] text-white/50">
      <span className="shrink-0 text-white/45">{icon}</span>
      {text}
    </p>
  )
}

interface PairProgressProps {
  stage: PairStage
  pin: string | null
  reason: PairReason | null
  name: string
  onYes: () => void
  onNo: () => void
  onCancel: () => void
  onRetry: () => void
  onSettings: () => void
  onDone: () => void
}

// O pareamento: pareando, PIN para confirmar ("Confere?"), PIN para digitar, pareado ou falha com o motivo
function PairProgress({ stage, pin, reason, name, onYes, onNo, onCancel, onRetry, onSettings, onDone }: PairProgressProps) {
  const { title, hint } = pairStageText(stage, name)
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center" role="status" aria-live="polite">
      {stage === 'pairing' && <LoaderCircle size={20} className="animate-spin text-white/50" />}
      {stage === 'paired' && <Check size={22} className="text-emerald-300" />}
      {stage === 'failed' && <TriangleAlert size={20} className="text-amber-300" />}
      <p className="max-w-[360px] truncate text-[12.5px] font-medium text-white/85">{title}</p>

      {(stage === 'confirmPin' || stage === 'showPin') && pin && (
        <p className="font-mono text-[30px] leading-none font-semibold tracking-[0.28em] text-white tabular-nums" aria-label={`PIN ${pin.split('').join(' ')}`}>
          {pin}
        </p>
      )}
      {stage === 'failed' ? (
        <p className="max-w-[360px] text-[11px] text-white/55">{PAIR_REASON_TEXT[reason ?? 'failed']}</p>
      ) : (
        hint && <p className="max-w-[360px] text-[11px] text-white/40">{hint}</p>
      )}

      <div className="mt-1 flex items-center gap-2">
        {stage === 'confirmPin' && (
          <>
            <button type="button" onClick={onYes} className={PRIMARY}>
              <Check size={13} />
              Sim, confere
            </button>
            <button type="button" onClick={onNo} className={GHOST}>
              <X size={13} />
              Não
            </button>
          </>
        )}
        {(stage === 'pairing' || stage === 'showPin') && (
          <button type="button" onClick={onCancel} className={GHOST}>
            Cancelar
          </button>
        )}
        {stage === 'paired' && (
          <button type="button" onClick={onDone} className={PRIMARY}>
            Concluir
          </button>
        )}
        {stage === 'failed' &&
          (needsSettings(reason) ? (
            <>
              <button type="button" onClick={onSettings} className={PRIMARY}>
                Abrir Configurações
                <ExternalLink size={12} />
              </button>
              <button type="button" onClick={onRetry} className={GHOST}>
                Voltar
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onRetry} className={PRIMARY}>
                <RefreshCw size={13} />
                Procurar de novo
              </button>
              <button type="button" onClick={onSettings} className={GHOST}>
                Configurações
                <ExternalLink size={11} />
              </button>
            </>
          ))}
      </div>
    </div>
  )
}
