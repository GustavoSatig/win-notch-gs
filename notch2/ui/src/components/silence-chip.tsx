import { BellOff } from 'lucide-react'
import { useQuietState } from '../hooks/use-quiet'
import { useClock } from '../hooks/use-clock'
import { chipLabel, REASON_LABEL, untilLabel } from '../lib/quiet'

// Chip do silêncio ao lado da contagem do foco (pílula e dock): ícone e "42 min" (sem prazo, só o ícone). Só aparece no silêncio manual e no Foco do Windows:
// jogo, chamada e foco já têm o chip ou o ícone deles. Clicar abre os Avisos. Redesenha pelo relógio de minuto (nada de timer próprio nem animação)
export function SilenceChip({ onOpen }: { onOpen: () => void }) {
  const quiet = useQuietState()
  const reason = quiet.reasons.includes('manual') ? 'manual' : quiet.reasons.includes('windows') ? 'windows' : null
  if (!reason) return null
  const title = reason === 'manual' ? `Silêncio ${quiet.until === null ? 'até eu desligar' : untilLabel(quiet.until)}: ver os Avisos` : `${REASON_LABEL.windows}: ver os Avisos`
  return (
    <button
      type="button"
      data-silence-chip
      title={title}
      aria-label={title}
      onClick={onOpen}
      className="-m-1 flex items-center gap-1 rounded-lg p-1 text-[11.5px] font-semibold text-sky-200 transition hover:bg-white/10 active:scale-95"
    >
      <BellOff size={12} className="text-sky-200/80" />
      {reason === 'manual' && quiet.until !== null && <Remaining key={quiet.until} until={quiet.until} />}
    </button>
  )
}

// Os minutos que faltam. Só existe com prazo, e o relógio de minuto nasce quando o silêncio começa (a `key` o refaz se o prazo mudar):
// um relógio mais velho que o começo daria "61 min"
function Remaining({ until }: { until: number }) {
  const now = useClock()
  return <span className="tabular-nums">{chipLabel(until, now.getTime())}</span>
}
