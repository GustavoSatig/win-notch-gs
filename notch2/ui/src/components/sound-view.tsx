import { useState, type ReactNode } from 'react'
import { AppWindow, AudioLines, Check, ChevronLeft, Headphones, LoaderCircle, Mic, MicOff, Monitor, Speaker, Volume1, Volume2, VolumeX } from 'lucide-react'
import { Slider } from './slider'
import { SoundTest } from './sound-test'
import { useSound } from '../hooks/use-sound'
import { usePlatform } from '../hooks/use-capabilities'
import { useRemote } from '../hooks/use-remote'
import { deviceKind, masterPeakOf, peakOf, shownPeak, splitDeviceName, type AudioApp, type AudioDevice, type DeviceKind } from '../lib/sound'
import type { DeviceControls } from '../lib/device'
import type { DeviceActions } from './device-panel'

const KIND_ICON: Record<DeviceKind, ReactNode> = {
  headset: <Headphones size={15} />,
  monitor: <Monitor size={15} />,
  speaker: <Speaker size={15} />,
  mic: <Mic size={15} />,
}

interface SoundViewProps {
  controls: DeviceControls | null
  actions: DeviceActions
  images: ReadonlyMap<string, string>
  onBack: () => void
}

// Tela "Som": trocar saída e microfone com um clique, mudo do microfone e volume de cada app
export function SoundView({ controls, actions, images, onBack }: SoundViewProps) {
  const { state, peaks, setDefault, setApp, setMicMute } = useSound()
  const [testing, setTesting] = useState(false)
  // No celular: uma coluna que rola por dentro e sem o teste de som e microfone (toca no PC; fica lá)
  const remote = useRemote()
  // O host do Linux não tem teste de microfone: o teste fica só com o tom
  const withMic = usePlatform() === 'windows'
  const volume = controls?.volume ?? null
  const VolumeIcon = controls?.muted ? VolumeX : volume !== null && volume < 50 ? Volume1 : Volume2
  const micMuted = Boolean(state?.mic?.muted)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Som
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40">saída, microfone e volume de cada app</span>
        {!remote && (
          <button
            type="button"
            onClick={() => setTesting(!testing)}
            title={withMic ? 'Tocar um som de teste e testar o microfone' : 'Tocar um som de teste'}
            className={`flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold transition ${
              testing ? 'bg-white/90 text-black hover:bg-white' : 'bg-white/[0.07] text-white/70 hover:bg-white/[0.13] hover:text-white'
            }`}
          >
            <AudioLines size={13} />
            {withMic ? 'Testar som e microfone' : 'Testar som'}
          </button>
        )}
      </div>

      <div className={`grid min-h-0 flex-1 gap-3 ${remote ? 'grid-cols-1 overflow-y-auto' : 'grid-cols-[1fr_1.2fr]'}`}>
        <section className="card flex min-h-0 min-w-0 flex-col py-3">
          <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
            <Heading>Saída</Heading>
            {!state ? <Loading /> : state.outputs.map((d) => <DeviceRow key={d.id} device={d} input={false} onPick={() => setDefault(d.id, false)} />)}
            <Heading
              action={
                state?.mic && (
                  <button
                    type="button"
                    onClick={() => setMicMute(!micMuted)}
                    title={micMuted ? 'Ligar o microfone' : 'Deixar o microfone mudo'}
                    className={`flex h-5 items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold transition ${
                      micMuted ? 'bg-red-400/20 text-red-300 hover:bg-red-400/30' : 'bg-white/[0.07] text-white/60 hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    {micMuted ? <MicOff size={11} /> : <Mic size={11} />}
                    {micMuted ? 'Mudo' : 'Ligado'}
                  </button>
                )
              }
            >
              Microfone
            </Heading>
            {state &&
              (state.inputs.length === 0 ? (
                <p className="px-1.5 py-1 text-[11.5px] text-white/35">Nenhum microfone ligado.</p>
              ) : (
                state.inputs.map((d) => <DeviceRow key={d.id} device={d} input onPick={() => setDefault(d.id, true)} />)
              ))}
          </div>
        </section>

        <section className="card flex min-h-0 min-w-0 flex-col gap-1.5 py-3">
          {testing && !remote ? (
            <SoundTest
              state={state}
              controls={controls}
              onUnmute={() => {
                if (controls?.muted) actions.mute(false)
                else actions.volume(30)
              }}
              onMicUnmute={() => setMicMute(false)}
              onClose={() => setTesting(false)}
              withMic={withMic}
            />
          ) : (
            <>
              <div className="relative">
                <Slider
                  compact
                  value={volume}
                  label={controls?.muted ? 'Mudo' : 'Volume geral'}
                  icon={<VolumeIcon size={16} />}
                  iconTitle={controls?.muted ? 'Tirar do mudo' : 'Mudo'}
                  onIconClick={() => actions.mute(!controls?.muted)}
                  onChange={actions.volume}
                  dimmed={controls?.muted}
                />
                <PeakLine peak={shownPeak(masterPeakOf(peaks), Boolean(controls?.muted))} />
              </div>
              <div className="mx-1 h-px shrink-0 bg-white/[0.07]" />
              <div className="notch-scroll -mr-1.5 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1.5">
                {!state ? (
                  <Loading />
                ) : state.apps.length === 0 ? (
                  <p className="px-1 py-1 text-[11.5px] text-white/35">Nenhum app com som agora.</p>
                ) : (
                  state.apps.map((app) => (
                    <AppVolume
                      key={app.pid}
                      app={app}
                      image={app.icon ? images.get(app.icon) : undefined}
                      peak={shownPeak(peakOf(peaks, app.pid), app.muted)}
                      onVolume={(v) => setApp(app.pid, app.muted ? { volume: v, muted: false } : { volume: v })}
                      onMute={() => setApp(app.pid, { muted: !app.muted })}
                    />
                  ))
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function Heading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <p className="mt-1 flex h-5 items-center justify-between px-1 text-[11.5px] font-semibold text-white/60 first:mt-0">
      {children}
      {action}
    </p>
  )
}

function Loading() {
  return (
    <p className="flex items-center gap-2 px-1.5 py-1 text-[11.5px] text-white/40">
      <LoaderCircle size={13} className="animate-spin" /> Lendo…
    </p>
  )
}

// Dispositivo: clique vira o padrão do Windows (o atual fica marcado)
function DeviceRow({ device, input, onPick }: { device: AudioDevice; input: boolean; onPick: () => void }) {
  const { title, detail } = splitDeviceName(device.name)
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={device.default}
      title={device.default ? `${device.name} (em uso)` : `Usar ${device.name}`}
      className={`flex w-full items-center gap-2.5 rounded-xl px-1.5 py-[3px] text-left transition disabled:cursor-default ${
        device.default ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]'
      }`}
    >
      <span className={`grid size-5 shrink-0 place-items-center ${device.default ? 'text-white' : 'text-white/45'}`}>
        {KIND_ICON[deviceKind(device.name, input)]}
      </span>
      <span className={`min-w-0 flex-1 truncate text-[12px] font-medium ${device.default ? 'text-white' : 'text-white/75'}`}>
        {title}
        {detail && <span className="ml-1.5 text-[10.5px] font-normal text-white/35">{detail}</span>}
      </span>
      {device.default && <Check size={14} className="shrink-0 text-emerald-400" />}
    </button>
  )
}

// Volume de um app: ícone do app (clique = mudo) e barra com o nome
function AppVolume({ app, image, peak, onVolume, onMute }: { app: AudioApp; image?: string; peak: number | null; onVolume: (v: number) => void; onMute: () => void }) {
  const icon = app.muted ? (
    <VolumeX size={15} />
  ) : image ? (
    <img src={image} alt="" className="size-[18px] object-contain" draggable={false} />
  ) : app.system ? (
    <Volume2 size={15} />
  ) : (
    <AppWindow size={15} />
  )
  return (
    <div className="relative">
      <Slider
        compact
        value={app.volume}
        label={app.name}
        icon={icon}
        iconTitle={app.muted ? `Tirar ${app.name} do mudo` : `Deixar ${app.name} mudo`}
        onIconClick={onMute}
        onChange={onVolume}
        dimmed={app.muted}
      />
      <PeakLine peak={peak} />
    </div>
  )
}

// Pico ao vivo (0–100) numa linha fina embaixo da barra de volume, alinhada com a barra (depois do ícone). Sem medidor (null): nada.
// Fica no espaço entre as linhas (posição absoluta, o pai é relative): não aumenta a altura da lista nem empurra nada.
// Só a largura muda (transform), com transição curta; nada anima em loop
function PeakLine({ peak }: { peak: number | null }) {
  if (peak === null) return null
  return (
    <div className="absolute top-full right-0 left-9 mt-px h-0.5 overflow-hidden rounded-full" aria-hidden data-part="peak">
      <div className="h-full w-full origin-left rounded-full bg-white/40 transition-transform duration-100 ease-linear" style={{ transform: `scaleX(${peak / 100})` }} />
    </div>
  )
}
