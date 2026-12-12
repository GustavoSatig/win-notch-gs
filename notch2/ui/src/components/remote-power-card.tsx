import { Power, X } from 'lucide-react'
import { REMOTE_POWER_SUBTITLE, remotePowerTitle, type RemotePowerAction } from '../lib/remote-power'

// Contagem de energia pedida pelo celular (460x54): "Desligando em 12 s" e o botão Cancelar.
// O número muda de 1 em 1 s (sem animação em loop: o notch fica parado entre os números). O host é quem executa quando chega a zero
export function RemotePowerCard({ action, seconds, onCancel }: { action: RemotePowerAction; seconds: number; onCancel: () => void }) {
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-4" role="alert" data-remote-power={action}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-rose-400/15 text-rose-300">
        <Power size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white tabular-nums">{remotePowerTitle(action, seconds)}</p>
        <p className="truncate text-[11.5px] text-white/55">{REMOTE_POWER_SUBTITLE}</p>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-[12px] font-semibold text-black transition hover:bg-white/85 active:scale-95"
      >
        <X size={13} />
        Cancelar
      </button>
    </div>
  )
}
