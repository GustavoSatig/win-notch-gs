import { useEffect, useRef, useState } from 'react'
import { Play, Square } from 'lucide-react'
import { Mascot } from './mascot'
import { demoPaused, earPivot, GESTURE_MS } from '../hooks/use-neko-gesture'
import { demoSteps, demoText, runDemo, type DemoStep } from '../lib/neko-gesture-demo'
import type { Mood } from '../lib/moods'
import { NO_LOOK } from '../lib/neko'
import { useNekoSkin } from '../lib/neko-skins'

const PREVIEW_SIZE = 32

// "Ver os gestos" (Ajustes › Neko › Aparência › Gestos): um Neko de prévia (o bicho e os enfeites escolhidos) e o botão que toca todos
// os gestos em sequência, nele e nos Nekos reais que estiverem à vista (lib/neko-gesture-demo.ts). Termina sozinho; "Parar", sair da
// página e fechar os Ajustes também o param.

/** Botão, prévia e linha de andamento. Trocar de bicho no meio do teste o recomeça (a lista de gestos que tocam depende do bicho) */
export function NekoGesturesDemo({ mood }: { mood: Mood }) {
  const { skin } = useNekoSkin()
  return <GesturesDemo key={skin.id} mood={mood} ears={earPivot(skin) !== null} />
}

function GesturesDemo({ mood, ears }: { mood: Mood; ears: boolean }) {
  const [step, setStep] = useState<DemoStep | null>(null)
  const [blocked, setBlocked] = useState(false)
  const stop = useRef<(() => void) | null>(null)

  // Sair da página (outra aba ou outra página dos Ajustes, Ajustes fechados) ou trocar de bicho: o que falta não toca
  useEffect(() => () => stop.current?.(), [])

  const toggle = () => {
    if (stop.current) {
      stop.current()
      stop.current = null
      setStep(null)
      return
    }
    // menos movimento, Modo Jogo e janela escondida: os gestos não tocam, então nem começa
    const paused = demoPaused()
    setBlocked(paused)
    if (paused) return
    stop.current = runDemo({
      steps: demoSteps({ glasses: true, ears }),
      durationOf: (name) => GESTURE_MS[name],
      onStep: setStep,
      onEnd: () => {
        stop.current = null
        setStep(null)
      },
    })
  }

  const running = step !== null
  return (
    <div className="flex min-w-0 items-center gap-2">
      {/* os óculos de trabalho ficam no rosto durante o teste: sem eles o gesto dos óculos não teria o que mexer */}
      <span className="grid shrink-0 place-items-center" style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }}>
        <Mascot mood={mood} look={{ ...NO_LOOK, glasses: running }} size={PREVIEW_SIZE} animated={false} preview className="block" />
      </span>
      <button
        type="button"
        onClick={toggle}
        className="flex h-6.5 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-3 text-[11.5px] font-semibold text-white/75 transition hover:bg-white/[0.14]"
      >
        {running ? <Square size={11} /> : <Play size={11} />}
        {running ? 'Parar' : 'Ver os gestos'}
      </button>
      <p role="status" className="min-w-0 truncate text-[11px] text-white/50">
        {running ? demoText(step) : blocked ? 'Os gestos estão parados agora (menos movimento no Windows, Modo Jogo ou janela escondida).' : ''}
      </p>
    </div>
  )
}
