import { Gauge } from 'lucide-react'
import { alertTitle, formatReturn, levelColor, type UsageAlert } from '../lib/usage'

// Aviso de uso da IA na tela (90% ou mais; 520x54): fonte, janela, % e quando volta. Clicar dispensa
export function UsagePeek({ alert, onClose }: { alert: UsageAlert; onClose: () => void }) {
  const color = levelColor(alert.back ? 0 : alert.percent) // limite voltou: verde
  const back = alert.back ? '' : formatReturn(alert.resetsAt, alert.at)
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-4 pl-4" onClick={onClose} title="Fechar">
      <span className="grid size-8 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in oklab, ${color} 18%, transparent)`, color }}>
        <Gauge size={17} />
      </span>
      <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">
        {alertTitle(alert)}
        {back && <span className="font-normal text-white/50"> · volta {back}</span>}
      </p>
    </div>
  )
}
