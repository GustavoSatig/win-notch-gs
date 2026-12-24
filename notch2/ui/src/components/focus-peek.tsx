import { Timer } from 'lucide-react'
import type { FocusEvent } from '../lib/focus-cycle'

interface FocusPeekProps {
  event: FocusEvent
  text: string
  /** fim do foco: mais 5 min antes da pausa */
  onMore: () => void
  /** fim da pausa: o próximo foco, com as mesmas durações */
  onStart: () => void
  onStop: () => void
  onClose: () => void
}

// Uma fase do foco acabou. Fim do foco: a pausa já começou, dá para emendar 5 min ou parar. Fim da pausa: o próximo foco espera o clique.
// Foco que acabou com o PC dormindo (workLate): só conta quando foi. Clicar no resto dispensa
export function FocusPeek({ event, text, onMore, onStart, onStop, onClose }: FocusPeekProps) {
  return (
    <div data-focus-card={event} className="flex h-full cursor-pointer items-center gap-3 pr-3 pl-4" onClick={onClose} title="Fechar">
      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${event === 'workDone' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-amber-400/15 text-amber-300'}`}>
        <Timer size={17} />
      </span>
      <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white tabular-nums">{text}</p>
      {event === 'workDone' && <Action label="+5 min de foco" onClick={onMore} />}
      {event === 'breakDone' && <Action label="Começar foco" onClick={onStart} />}
      {event !== 'workLate' && <Action label="Parar" onClick={onStop} />}
    </div>
  )
}

function Action({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className="flex h-8 shrink-0 items-center rounded-full bg-white/[0.1] px-3 text-[12px] font-semibold whitespace-nowrap text-white/90 transition hover:bg-white/[0.18] active:scale-95"
    >
      {label}
    </button>
  )
}
