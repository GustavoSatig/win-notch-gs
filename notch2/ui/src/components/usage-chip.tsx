import { Gauge } from 'lucide-react'
import { useNow } from '../hooks/use-now'
import { levelColor, shortLabel, usageTooltip, worstWindow, type UsageSource } from '../lib/usage'

interface UsageChipProps {
  sources: UsageSource[]
  /** pill: no notch fechado; header: no cabeçalho do painel aberto */
  variant: 'pill' | 'header'
  /** clique abre Ajustes › Claude › Uso da IA */
  onClick?: () => void
  /** notch fechado no modo dock (altura de 40) */
  docked?: boolean
}

const MAX_BARS = 2 // 5 h em cima, semana embaixo
const EMPTY_HINT = 'Uso da IA: sem leitura. Clique para ver por quê'

// Trilho com a parte usada colorida pelo nível (sem animação: o notch fechado não pode ficar redesenhando)
export function UsageBar({ percent, width, className = '' }: { percent: number; width: number; className?: string }) {
  return (
    <span className={`block h-[3px] shrink-0 overflow-hidden rounded-full bg-white/12 ${className}`} style={{ width }}>
      <span className="block h-full rounded-full" style={{ width: `${Math.min(100, percent)}%`, background: levelColor(percent) }} />
    </span>
  )
}

// Sem leitura: um medidor apagado na pílula e "Uso: sem leitura" no cabeçalho; os dois levam aos Ajustes (nada em loop)
function EmptyUsage({ variant, onClick }: Pick<UsageChipProps, 'variant' | 'onClick'>) {
  if (variant === 'pill') {
    // sem clique (faixa com "Painel: passar"): o mesmo medidor, sem botão
    if (!onClick)
      return (
        <span className="grid size-[18px] place-items-center text-white/30" title="Uso da IA: sem leitura">
          <Gauge size={12} />
        </span>
      )
    return (
      <button
        type="button"
        data-no-drag
        title={EMPTY_HINT}
        aria-label={EMPTY_HINT}
        onClick={onClick}
        className="grid size-[18px] place-items-center rounded-full text-white/30 transition hover:text-white/70"
      >
        <Gauge size={12} />
      </button>
    )
  }
  return (
    <button
      type="button"
      title={EMPTY_HINT}
      onClick={onClick}
      className="mr-1 flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold text-white/40 transition hover:bg-white/10 hover:text-white/70"
    >
      <Gauge size={12} />
      Uso: sem leitura
    </button>
  )
}

// Chip com o uso da IA. Fechado: uma barrinha por janela e o % da pior. Aberto (cabeçalho): "5h 42% · sem 18%" e clique abre Ajustes › Claude › Uso da IA
export function UsageChip({ sources, variant, onClick }: UsageChipProps) {
  const now = useNow(60_000, sources.length > 0)
  const primary = sources.find((s) => !s.stale) ?? sources[0]
  const worst = worstWindow(sources)
  if (!primary || !worst) return <EmptyUsage variant={variant} onClick={onClick} />
  const windows = primary.windows.slice(0, MAX_BARS)
  const title = usageTooltip(sources, now)
  const color = levelColor(worst.window.percent)
  const faded = sources.every((s) => s.stale) ? 'opacity-45' : ''

  if (variant === 'pill') {
    const content = (
      <>
        <span className="flex flex-col gap-[2px]">
          {windows.map((w) => (
            <UsageBar key={w.id} percent={w.percent} width={26} />
          ))}
        </span>
        <span className="text-[11px] font-semibold tabular-nums" style={{ color }}>
          {worst.window.percent}%
        </span>
      </>
    )
    // com clique (dock e faixa com "Painel: clicar"): botão do mesmo tamanho (a margem negativa compensa o realce)
    if (onClick)
      return (
        <button type="button" data-no-drag title={title} aria-label="Uso da IA: abrir os Ajustes" onClick={onClick} className={`-m-1 flex items-center gap-1.5 rounded-md p-1 transition hover:bg-white/10 active:scale-95 ${faded}`}>
          {content}
        </button>
      )
    return (
      <span className={`flex items-center gap-1.5 ${faded}`} title={title}>
        {content}
      </span>
    )
  }

  return (
    <button
      type="button"
      title={`${title}\n\nClique para abrir os Ajustes`}
      onClick={onClick}
      className={`mr-1 flex h-7 items-center gap-3 rounded-full px-2.5 text-[11.5px] font-semibold transition hover:bg-white/10 ${faded}`}
    >
      {windows.map((w) => (
        <span key={w.id} className="flex items-center gap-1.5 tabular-nums">
          <span className="text-white/50">{shortLabel(w)}</span>
          <UsageBar percent={w.percent} width={40} />
          <span className="w-[26px] text-right" style={{ color: levelColor(w.percent) }}>
            {w.percent}%
          </span>
        </span>
      ))}
    </button>
  )
}
