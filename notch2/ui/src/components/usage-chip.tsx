import { Gauge, Hourglass } from 'lucide-react'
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
  /** limite do Claude acabado: na pílula o % vira ampulheta + "volta 17h" em rosa (um assunto, um chip); title = detalhe do aviso */
  limit?: { text: string; title: string }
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

// Limite acabado dentro do chip: ampulheta e "volta 17h" em rosa (no lugar do %)
function LimitText({ text }: { text: string }) {
  return (
    <span className="flex items-center gap-1 whitespace-nowrap rounded-full bg-pink-400/15 px-1.5 py-[2px] text-[11px] font-semibold text-pink-300 tabular-nums">
      <Hourglass size={11} />
      {text}
    </span>
  )
}

// Sem leitura: só o medidor apagado, com a dica (na pílula e no cabeçalho); com clique leva aos Ajustes (nada em loop)
function EmptyUsage({ variant, onClick }: Pick<UsageChipProps, 'variant' | 'onClick'>) {
  const gauge = <Gauge size={12} />
  // sem clique (faixa com "Painel: passar"): o mesmo medidor, sem botão
  if (!onClick)
    return (
      <span className="grid size-[18px] place-items-center text-white/30" title="Uso da IA: sem leitura">
        {gauge}
      </span>
    )
  return (
    <button
      type="button"
      data-no-drag={variant === 'pill' ? true : undefined}
      title={EMPTY_HINT}
      aria-label={EMPTY_HINT}
      onClick={onClick}
      className={`grid size-[18px] place-items-center rounded-full text-white/30 transition hover:text-white/70 ${variant === 'header' ? 'mr-1' : ''}`}
    >
      {gauge}
    </button>
  )
}

// Chip com o uso da IA. Fechado: uma barrinha por janela e o % da pior. Aberto (cabeçalho): "5h 42% · sem 18%" e clique abre Ajustes › Claude › Uso da IA
export function UsageChip({ sources, variant, onClick, limit }: UsageChipProps) {
  const now = useNow(60_000, sources.length > 0)
  const primary = sources.find((s) => !s.stale) ?? sources[0]
  const worst = worstWindow(sources)
  const pillLimit = variant === 'pill' ? limit : undefined
  if (!primary || !worst) {
    // sem leitura mas com o limite acabado: o medidor apagado e o limite no mesmo chip (o limite não pode sumir)
    if (!pillLimit) return <EmptyUsage variant={variant} onClick={onClick} />
    const empty = (
      <>
        <Gauge size={12} className="text-white/30" />
        <LimitText text={pillLimit.text} />
      </>
    )
    return onClick ? (
      <button type="button" data-no-drag title={pillLimit.title} aria-label="Limite do Claude: abrir a aba Agora" onClick={onClick} className="-m-1 flex items-center gap-1.5 rounded-md p-1 transition hover:bg-white/10 active:scale-95">
        {empty}
      </button>
    ) : (
      <span className="flex items-center gap-1.5" title={pillLimit.title}>
        {empty}
      </span>
    )
  }
  const windows = primary.windows.slice(0, MAX_BARS)
  const title = pillLimit ? `${pillLimit.title}\n\n${usageTooltip(sources, now)}` : usageTooltip(sources, now)
  const color = levelColor(worst.window.percent)
  // com o limite acabado o chip não esmaece: o aviso é o que importa
  const faded = !pillLimit && sources.every((s) => s.stale) ? 'opacity-45' : ''

  if (variant === 'pill') {
    const content = (
      <>
        <span className="flex flex-col gap-[2px]">
          {windows.map((w) => (
            <UsageBar key={w.id} percent={w.percent} width={26} />
          ))}
        </span>
        {pillLimit ? (
          <LimitText text={pillLimit.text} />
        ) : (
          <span className="text-[11px] font-semibold tabular-nums" style={{ color }}>
            {worst.window.percent}%
          </span>
        )}
      </>
    )
    // com clique (dock e faixa com "Painel: clicar"): botão do mesmo tamanho (a margem negativa compensa o realce)
    if (onClick)
      return (
        <button type="button" data-no-drag title={title} aria-label={pillLimit ? 'Limite do Claude: abrir a aba Agora' : 'Uso da IA: abrir os Ajustes'} onClick={onClick} className={`-m-1 flex items-center gap-1.5 rounded-md p-1 transition hover:bg-white/10 active:scale-95 ${faded}`}>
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
