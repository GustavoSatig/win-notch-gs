import type { ReactNode } from 'react'
import { Circle, Headphones, LoaderCircle, Mic, MicOff, Play, TriangleAlert, Volume2, VolumeX, X } from 'lucide-react'
import { useSoundTest } from '../hooks/use-sound-test'
import { RECORD_S, splitDeviceName, type AudioState } from '../lib/sound'
import type { DeviceControls } from '../lib/device'

interface SoundTestProps {
  state: AudioState | null
  controls: DeviceControls | null
  onUnmute: () => void
  onMicUnmute: () => void
  onClose: () => void
  /** false: sem a parte do microfone (host sem teste de microfone) */
  withMic?: boolean
}

// Painel de teste (no lugar da lista de apps): tom esquerda/direita na saída e medidor + gravação do microfone
export function SoundTest({ state, controls, onUnmute, onMicUnmute, onClose, withMic = true }: SoundTestProps) {
  const { mic, tone, playTone, record, restartMic } = useSoundTest(withMic)
  const output = state?.outputs.find((d) => d.default)
  const input = state?.inputs.find((d) => d.default)
  const soundOff = Boolean(controls?.muted) || controls?.volume === 0
  const micMuted = Boolean(state?.mic?.muted)
  const busy = Boolean(mic?.recording || mic?.playing)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11.5px] font-semibold text-white/60">Teste de som</span>
        <button
          type="button"
          onClick={onClose}
          title="Fechar o teste"
          className="grid size-6 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
        >
          <X size={14} />
        </button>
      </div>

      {/* Saída: tom na esquerda e depois na direita */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={playTone}
          disabled={!output}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-black transition enabled:hover:bg-white enabled:active:scale-95 disabled:opacity-40"
        >
          <Play size={13} fill="currentColor" />
          Tocar som
        </button>
        <div className="flex gap-1">
          <Side label="E" active={tone === 'left'} />
          <Side label="D" active={tone === 'right'} />
        </div>
        <span className="min-w-0 flex-1 truncate text-[11px] text-white/40" title={output?.name}>
          {tone ? (tone === 'left' ? 'tocando na esquerda…' : 'tocando na direita…') : output ? `em ${splitDeviceName(output.name).title}` : ''}
        </span>
      </div>
      {soundOff && (
        <Warning icon={<VolumeX size={13} />} action="Tirar do mudo" onAction={onUnmute}>
          {controls?.muted ? 'O som está mudo.' : 'O volume está no 0.'}
        </Warning>
      )}

      {/* Microfone: medidor ao vivo e "gravar e ouvir" */}
      {withMic && (
        <>
          <div className="mx-1 h-px shrink-0 bg-white/[0.07]" />
          <div className="flex items-center gap-2">
            <span className={micMuted ? 'text-red-300' : 'text-white/55'}>{micMuted ? <MicOff size={15} /> : <Mic size={15} />}</span>
            <Meter level={mic?.on ? mic.level : 0} />
            <button
              type="button"
              onClick={record}
              disabled={!mic?.on || busy}
              title={`Grava ${RECORD_S} s e toca em seguida`}
              className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 text-[11.5px] font-semibold text-white/80 transition enabled:hover:bg-white/[0.14] enabled:hover:text-white disabled:opacity-60"
            >
              {mic?.recording ? (
                <Circle size={10} className="animate-pulse fill-red-400 text-red-400" />
              ) : mic?.playing ? (
                <Headphones size={13} />
              ) : (
                <Circle size={10} className="fill-red-400 text-red-400" />
              )}
              {mic?.recording ? 'Gravando…' : mic?.playing ? 'Ouvindo…' : `Gravar ${RECORD_S} s e ouvir`}
            </button>
          </div>
          <MicStatus mic={mic} micMuted={micMuted} inputName={input ? splitDeviceName(input.name).title : ''} onMicUnmute={onMicUnmute} onRetry={restartMic} />
        </>
      )}
    </div>
  )
}

function Side({ label, active }: { label: string; active: boolean }) {
  return (
    <span
      className={`grid size-6 place-items-center rounded-full text-[10.5px] font-bold transition ${
        active ? 'scale-110 bg-emerald-400 text-emerald-950 shadow-[0_0_10px_rgb(52_211_153/0.6)]' : 'bg-white/[0.07] text-white/40'
      }`}
    >
      {label}
    </span>
  )
}

// Barra do nível do microfone: verde, amarelo perto do máximo, vermelho estourando
function Meter({ level }: { level: number }) {
  const color = level > 92 ? '#F87171' : level > 75 ? '#FBBF24' : '#34D399'
  return (
    <div className="relative h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
      <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-75 ease-out" style={{ width: `${level}%`, background: color }} />
    </div>
  )
}

function MicStatus({
  mic,
  micMuted,
  inputName,
  onMicUnmute,
  onRetry,
}: {
  mic: ReturnType<typeof useSoundTest>['mic']
  micMuted: boolean
  inputName: string
  onMicUnmute: () => void
  onRetry: () => void
}) {
  if (mic?.error === 'denied')
    return (
      <Warning icon={<TriangleAlert size={13} />}>O Windows bloqueou o microfone: Configurações → Privacidade → Microfone → apps da área de trabalho.</Warning>
    )
  if (mic?.error)
    return (
      <Warning icon={<TriangleAlert size={13} />} action="Tentar de novo" onAction={onRetry}>
        Não deu para abrir o microfone.
      </Warning>
    )
  if (micMuted)
    return (
      <Warning icon={<MicOff size={13} />} action="Ligar" onAction={onMicUnmute}>
        Microfone mudo no Windows: a barra fica parada.
      </Warning>
    )
  if (!mic) return <Hint icon={<LoaderCircle size={12} className="animate-spin" />}>Abrindo o microfone…</Hint>
  if (!mic.on)
    return (
      <Warning icon={<Mic size={13} />} action="Abrir de novo" onAction={onRetry}>
        Teste do microfone pausado.
      </Warning>
    )
  if (mic.playing) return <Hint icon={<Volume2 size={12} />}>Tocando o que você gravou…</Hint>
  return <Hint icon={<Mic size={12} />}>Fale algo em {inputName || 'microfone'}. Barra parada falando? Confira o mudo do próprio fone.</Hint>
}

function Hint({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="flex gap-1.5 px-1 text-[10.5px] leading-snug text-white/40">
      <span className="mt-px shrink-0">{icon}</span>
      <span className="min-w-0">{children}</span>
    </p>
  )
}

function Warning({ icon, children, action, onAction }: { icon: ReactNode; children: ReactNode; action?: string; onAction?: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-amber-400/10 px-2 py-1.5 text-[11px] leading-snug text-amber-200">
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
      {action && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="shrink-0 rounded-full bg-amber-300/20 px-2 py-0.5 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-300/30"
        >
          {action}
        </button>
      )}
    </div>
  )
}
