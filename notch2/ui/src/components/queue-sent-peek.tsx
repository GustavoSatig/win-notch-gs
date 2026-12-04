import { SendHorizontal } from 'lucide-react'
import type { QueueSent } from '../lib/queue'

// Item da fila mandado sozinho para a sessão que ia parar: "Fila → sessão: texto"; clique fecha
export function QueueSentPeek({ sent, label, onClose }: { sent: QueueSent; label: string; onClose: () => void }) {
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-5 pl-4" onClick={onClose} title="Fechar">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sky-400/15 text-sky-300">
        <SendHorizontal size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white">
          Fila <span className="font-normal text-sky-300">→</span> {label}
        </p>
        <p className="truncate text-[11.5px] text-white/55" title={sent.text}>
          {sent.text}
        </p>
      </div>
    </div>
  )
}
