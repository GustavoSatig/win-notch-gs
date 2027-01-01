import { Minus, Plus } from 'lucide-react'

/** "− 25 min +": anda de `step` em `step`, sempre em múltiplos dele, sem sair da faixa */
export function MinuteStepper({ name, value, range, step, onChange }: { name: string; value: number; range: { min: number; max: number }; step: number; onChange: (minutes: number) => void }) {
  const less = Math.max(range.min, Math.ceil(value / step) * step - step)
  const more = Math.min(range.max, Math.floor(value / step) * step + step)
  const button = 'grid size-6.5 place-items-center rounded-full text-white/70 transition enabled:hover:bg-white/[0.12] enabled:hover:text-white disabled:opacity-30'
  return (
    <div role="group" aria-label={`Minutos de ${name}`} className="flex w-fit items-center rounded-full bg-white/[0.05] p-0.5">
      <button type="button" aria-label={`Menos ${name}`} disabled={value <= range.min} onClick={() => onChange(less)} className={button}>
        <Minus size={13} />
      </button>
      <span className="w-[56px] text-center text-[12px] font-semibold text-white tabular-nums">{value} min</span>
      <button type="button" aria-label={`Mais ${name}`} disabled={value >= range.max} onClick={() => onChange(more)} className={button}>
        <Plus size={13} />
      </button>
    </div>
  )
}
