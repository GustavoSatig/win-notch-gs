import { NEED_STATE, overviewParts, overviewText, STATE_COLOR, type SessionOverview, type SessionRow } from '../lib/session-overview'
import type { ClaudeSessionOrigin } from '../lib/integration'
import { useRemote } from '../hooks/use-remote'

// Anel do contexto: 18 px, na cor do estado da sessão
const RING = 18
const STROKE = 2.5
const RADIUS = (RING - STROKE) / 2
const LENGTH = 2 * Math.PI * RADIUS

/** Anel de 18 px: o contexto usado em arco, na cor do estado (parado: nada anima) */
function ContextRing({ percent, color }: { percent: number | null; color: string }) {
  return (
    <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} className="shrink-0 -rotate-90" role="img" aria-label={percent === null ? 'Contexto desconhecido' : `Contexto: ${percent}% usado`}>
      <title>{percent === null ? 'Contexto: não se sabe' : `Contexto: ${percent}% usado`}</title>
      <circle cx={RING / 2} cy={RING / 2} r={RADIUS} fill="none" stroke="rgb(255 255 255 / 0.12)" strokeWidth={STROKE} />
      {percent !== null && <circle cx={RING / 2} cy={RING / 2} r={RADIUS} fill="none" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeDasharray={`${(LENGTH * Math.max(percent, 3)) / 100} ${LENGTH}`} />}
    </svg>
  )
}

/** "1 precisa de você · 2 trabalhando · 1 terminou", cada parte na cor do estado; contagem zero não aparece */
export function OverviewCounts({ overview }: { overview: Pick<SessionOverview, 'needs' | 'working' | 'done'> }) {
  const parts = overviewParts(overview)
  if (!parts.length) return null
  return (
    <p data-part="session-counts" aria-label={overviewText(overview)} className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[12px] font-semibold">
      {parts.map((p, i) => (
        <span key={p.need} className="flex items-center gap-1.5 whitespace-nowrap">
          {i > 0 && <span className="text-white/25">·</span>}
          <span style={{ color: STATE_COLOR[NEED_STATE[p.need]] }}>{p.text}</span>
        </span>
      ))}
    </p>
  )
}

function Row({ row, onFocus }: { row: SessionRow; onFocus?: (project: string, origin: ClaudeSessionOrigin) => void }) {
  const color = STATE_COLOR[NEED_STATE[row.need]]
  const body = (
    <>
      <ContextRing percent={row.context} color={color} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate text-[12.5px] font-semibold text-white">{row.project}</span>
          {row.topic && <span className="min-w-0 truncate text-[11.5px] text-white/45">{row.topic}</span>}
        </span>
        <span className="block truncate text-[11.5px] leading-tight text-white/55">{row.line}</span>
      </span>
    </>
  )
  const className = 'flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1 text-left'
  if (!onFocus) return <div data-session-row={row.id} className={className}>{body}</div>
  return (
    <button type="button" data-session-row={row.id} title={row.origin === 'desktop' ? 'Abrir no Claude Desktop' : `Abrir ${row.project}`} onClick={() => onFocus(row.project, row.origin)} className={`${className} transition hover:bg-white/[0.05] focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none`}>
      {body}
    </button>
  )
}

/**
 * Topo da tela Agentes: o resumo e uma linha por sessão (anel de contexto, projeto, assunto e o que está fazendo).
 * Clicar na linha traz a janela da sessão para a frente; no celular não há clique (trazer janela é coisa do PC)
 */
export function SessionStrip({ overview, onFocus }: { overview: SessionOverview; onFocus: (project: string, origin: ClaudeSessionOrigin) => void }) {
  const remote = useRemote()
  if (!overview.rows.length) return null
  return (
    <div data-part="session-strip" className="flex shrink-0 flex-col gap-1">
      <div className="px-2">
        <OverviewCounts overview={overview} />
      </div>
      <div className="flex flex-col">
        {overview.rows.map((row) => (
          <Row key={row.id} row={row} onFocus={remote ? undefined : onFocus} />
        ))}
      </div>
    </div>
  )
}
