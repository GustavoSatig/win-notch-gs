import { MicOff } from 'lucide-react'
import { useMic, toggleMic } from '../hooks/use-mic'
import { useMicInUse } from '../hooks/use-privacy'
import { useCan } from '../hooks/use-capabilities'
import { showMicChip } from '../lib/mic'

// Chip vermelho "Mudo" do notch fechado e do dock: aparece enquanto algum app usa o microfone e o sistema está com ele mudo
// (esquecer o mudo numa reunião é o erro de sempre). Clicar tira o mudo; é o único jeito de o notch ligar o microfone, e só a pedido.
// Sem animação em loop (notch fechado não anima); some sozinho quando o uso acaba ou o mudo sai.
export function MicChip() {
  const supported = useCan('micKey')
  const { muted } = useMic()
  const inUse = useMicInUse(useCan('privacyUse'))
  if (!supported || !showMicChip({ inUse, muted })) return null
  return (
    <button
      type="button"
      data-mic-chip
      aria-label="Microfone mudo: clique para ligar"
      title="Microfone mudo: clique para ligar"
      onClick={toggleMic}
      className="flex items-center gap-1 rounded-full bg-rose-500/20 px-1.5 py-[3px] text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/30 active:scale-95"
    >
      <MicOff size={12} />
      Mudo
    </button>
  )
}
