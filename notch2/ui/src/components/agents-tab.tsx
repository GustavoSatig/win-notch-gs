import { useState, type ReactNode } from 'react'
import { CircleCheck, CircleSlash, CircleX, Loader, SignalLow, Workflow } from 'lucide-react'
import { effortLabel, modelColor, modelLabel, runningCount, type AgentRun, type AgentState, type SessionAgents, type SessionInfo } from '../lib/agents'
import { formatAgo, formatDuration, type ClaudeSession } from '../lib/claude'
import type { ClaudeSessionOrigin } from '../lib/integration'
import { useNow } from '../hooks/use-now'
import { useRemote } from '../hooks/use-remote'

interface AgentsTabProps {
  groups: SessionAgents[]
  sessions: ClaudeSession[]
  now: number
  /** foca o VS Code do projeto da sessão (ou o app Claude Desktop) */
  onFocus: (project: string, origin: ClaudeSessionOrigin) => void
  /** fica no topo da lista, dentro da mesma rolagem (o resumo das sessões da tela Agentes) */
  lead?: ReactNode
}

// Cor do indicador de uso do contexto da sessão (mesma régua do uso da IA)
const contextColor = (percent: number) => (percent < 50 ? '#34D399' : percent < 75 ? '#FCD34D' : percent < 90 ? '#FB923C' : '#F87171')

const STATE_LABEL: Record<AgentState, string> = {
  running: 'Rodando',
  done: 'Pronto',
  failed: 'Falhou',
  interrupted: 'Interrompido',
  stale: 'Sem sinal',
}

function StateIcon({ agent }: { agent: AgentRun }) {
  const common = { size: 15, 'aria-label': STATE_LABEL[agent.state] }
  switch (agent.state) {
    case 'running':
      return <Loader {...common} className="shrink-0 animate-spin [animation-duration:1.6s]" style={{ color: modelColor(agent.model) }} />
    case 'done':
      return <CircleCheck {...common} className="shrink-0 text-emerald-300" />
    case 'failed':
      return <CircleX {...common} className="shrink-0 text-red-300" />
    case 'interrupted':
      return <CircleSlash {...common} className="shrink-0 text-amber-300/80" />
    default:
      return <SignalLow {...common} className="shrink-0 text-white/35" />
  }
}

// "Opus · alto": modelo (cor da família) e esforço; vazio quando o hook não soube dizer
function ModelChip({ model, effort, title }: { model: string; effort: string; title?: string }) {
  const label = modelLabel(model)
  if (!label) return <span className="w-[112px] shrink-0 text-right text-[11px] text-white/25">modelo ?</span>
  const color = modelColor(model)
  return (
    <span
      className="flex h-[19px] max-w-[132px] shrink-0 items-center gap-1 truncate rounded-full px-2 text-[10.5px] font-semibold"
      style={{ background: `${color}22`, color }}
      title={title ?? `${label}${effort ? ` · esforço ${effortLabel(effort)}` : ''}`}
    >
      <span className="size-[5px] shrink-0 rounded-full" style={{ background: color }} />
      <span className="truncate">
        {label}
        {effort && <span className="font-normal opacity-80"> · {effortLabel(effort)}</span>}
      </span>
    </span>
  )
}

function AgentLine({ agent, now }: { agent: AgentRun; now: number }) {
  switch (agent.state) {
    case 'running':
      return <span className="text-white/55">{agent.activity || 'Começando…'}</span>
    case 'done':
      return <span className="text-white/45">{agent.summary || 'Terminou'}</span>
    case 'failed':
      return <span className="text-red-300/90">{agent.error || 'Falhou antes de terminar'}</span>
    case 'interrupted':
      return <span className="text-amber-300/80">Interrompido antes de terminar</span>
    default:
      return <span className="text-white/35">Sem sinal{agent.startedAt ? ` desde ${formatAgo(now - agent.startedAt)}` : ''} (a sessão pode ter sido fechada)</span>
  }
}

function elapsed(agent: AgentRun, now: number) {
  if (agent.state === 'running' && agent.startedAt) return formatDuration(now - agent.startedAt)
  if (agent.durationMs !== null) return formatDuration(agent.durationMs)
  return ''
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

function Row({ agent, now, open, onToggle }: { agent: AgentRun; now: number; open: boolean; onToggle: () => void }) {
  const remote = useRemote()
  const time = elapsed(agent, now)
  const timeLabel = (
    <span className="w-[58px] shrink-0 text-right text-[11.5px] text-white/45 tabular-nums" title={agent.finishedAt ? `Terminou ${formatAgo(now - agent.finishedAt)}` : undefined}>
      {time}
    </span>
  )
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        title={open ? 'Recolher' : 'Ver o pedido e o resultado'}
        // celular: modelo e tempo descem para uma segunda linha (a linha inteira não cabe em 360 px)
        className={
          remote
            ? 'grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.05]'
            : 'flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.05]'
        }
      >
        <StateIcon agent={agent} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={`truncate text-[12.5px] font-semibold ${agent.state === 'running' ? 'text-white' : 'text-white/80'}`}>{agent.description || agent.type}</span>
            <span className="max-w-[110px] shrink-0 truncate rounded-md bg-white/[0.07] px-1.5 text-[10px] leading-[16px] text-white/50" title="Tipo do agente">
              {agent.type}
            </span>
            {agent.background && (
              <span className="shrink-0 rounded-md bg-white/[0.07] px-1.5 text-[10px] leading-[16px] text-white/50" title="Roda em segundo plano">
                2º plano
              </span>
            )}
          </span>
          <span className="block truncate text-[11.5px] leading-tight" title={agent.state === 'running' ? agent.activity : agent.summary || agent.error}>
            <AgentLine agent={agent} now={now} />
          </span>
        </span>
        {remote ? (
          <span className="col-start-2 flex min-w-0 items-center gap-2">
            <ModelChip model={agent.model} effort={agent.effort} />
            <span className="flex-1" />
            {timeLabel}
          </span>
        ) : (
          <>
            <ModelChip model={agent.model} effort={agent.effort} />
            {timeLabel}
          </>
        )}
      </button>
      {open && (
        <div className={`mt-0.5 mb-1 ml-[33px] flex flex-col gap-1.5 rounded-lg bg-black/30 px-3 py-2 text-[11.5px] leading-snug shadow-[inset_0_0_0_1px_rgb(255_255_255/0.04)] ${remote ? '[overflow-wrap:anywhere]' : ''}`}>
          {agent.prompt && (
            <p className="text-white/60">
              <span className="mr-1.5 font-semibold text-white/35">Pedido</span>
              {agent.prompt}
            </p>
          )}
          {(agent.summary || agent.error) && (
            <p className={agent.error ? 'text-red-300/90' : 'text-white/75'}>
              <span className="mr-1.5 font-semibold text-white/35">{agent.error ? 'Erro' : 'Resultado'}</span>
              {agent.error || agent.summary}
            </p>
          )}
          <p className="text-[10.5px] text-white/30">
            {STATE_LABEL[agent.state]} · {agent.tools} {agent.tools === 1 ? 'ferramenta' : 'ferramentas'}
            {agent.startedAt ? ` · começou ${clock(agent.startedAt)}` : ''}
            {agent.finishedAt ? ` · terminou ${clock(agent.finishedAt)}` : ''}
          </p>
        </div>
      )}
    </div>
  )
}

// Sessão (orquestradora): título, modelo e esforço, contexto e quantos agentes rodam
function SessionHeader({ group, session, running }: { group: SessionAgents; session?: ClaudeSession; running: number }) {
  const remote = useRemote()
  const info: SessionInfo | null = group.info
  const title = session?.topic || info?.name || session?.project || 'Sessão do Claude Code'
  const sub = session && session.topic ? session.project : ''
  const total = group.agents.length
  if (remote) {
    // celular: duas linhas (título; depois modelo, contexto e quantos rodam), sem rolagem lateral em 360 px
    return (
      <div className="flex min-w-0 flex-col gap-1 px-2 pb-1.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Workflow size={15} className={`shrink-0 ${running ? 'text-violet-300' : 'text-white/35'}`} />
          <span className="min-w-0 truncate text-[13px] font-semibold text-white">{title}</span>
          {sub && <span className="max-w-[35%] shrink-0 truncate text-[11.5px] text-white/35">{sub}</span>}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 pl-[25px]">
          {info && (info.modelId || info.model) && <ModelChip model={info.modelId || info.model} effort={info.effort} title={`Sessão principal: ${modelLabel(info.modelId || info.model)}${info.effort ? ` · esforço ${effortLabel(info.effort)}` : ''}`} />}
          {info && info.context !== null && (
            <span className="flex shrink-0 items-center gap-1.5 text-[10.5px] text-white/40 tabular-nums">
              <span className="h-[3px] w-[60px] overflow-hidden rounded-full bg-white/12">
                <span className="block h-full rounded-full" style={{ width: `${info.context}%`, background: contextColor(info.context) }} />
              </span>
              {info.context}%
            </span>
          )}
          <span className={`ml-auto shrink-0 text-right text-[11.5px] font-semibold tabular-nums ${running ? 'text-violet-300' : 'text-white/40'}`}>
            {running ? `${running}/${total} rodando` : `${total} ${total === 1 ? 'agente' : 'agentes'}`}
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className="flex min-w-0 items-center gap-2.5 px-2 pb-1.5">
      <Workflow size={15} className={`shrink-0 ${running ? 'text-violet-300' : 'text-white/35'}`} />
      <span className="truncate text-[13px] font-semibold text-white" title={title}>
        {title}
      </span>
      {sub && <span className="max-w-[28%] shrink-0 truncate text-[11.5px] text-white/35">{sub}</span>}
      <span className="flex-1" />
      {info && (info.modelId || info.model) && <ModelChip model={info.modelId || info.model} effort={info.effort} title={`Sessão principal: ${modelLabel(info.modelId || info.model)}${info.effort ? ` · esforço ${effortLabel(info.effort)}` : ''}`} />}
      {info && info.context !== null && (
        <span className="flex shrink-0 items-center gap-1.5 text-[10.5px] text-white/40 tabular-nums" title={`Contexto da sessão: ${info.context}% usado`}>
          <span className="h-[3px] w-[60px] overflow-hidden rounded-full bg-white/12">
            <span className="block h-full rounded-full" style={{ width: `${info.context}%`, background: contextColor(info.context) }} />
          </span>
          {info.context}%
        </span>
      )}
      <span className={`w-[78px] shrink-0 text-right text-[11.5px] font-semibold tabular-nums ${running ? 'text-violet-300' : 'text-white/40'}`}>
        {running ? `${running}/${total} rodando` : `${total} ${total === 1 ? 'agente' : 'agentes'}`}
      </span>
    </div>
  )
}

// Aba Agentes do painel: subagentes por sessão (quem é quem, modelo, o que faz, tempo e como terminou)
export function AgentsTab({ groups, sessions, now, onFocus, lead }: AgentsTabProps) {
  const remote = useRemote()
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const anyRunning = groups.some((g) => g.agents.some((a) => a.state === 'running'))
  // Cronômetro dos agentes: relógio próprio só com a aba na tela e agente rodando (o `now` do painel só anda com sessão trabalhando)
  const live = useNow(1000, anyRunning)
  const clockNow = Math.max(now, live)

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const empty = (
    <section className={`card flex flex-col items-center justify-center gap-1 text-center ${lead ? 'shrink-0 py-3' : 'min-h-0 flex-1'}`}>
      <p className="text-[13px] font-semibold text-white/80">Nenhum subagente agora.</p>
      <p className="max-w-64 text-[11.5px] text-white/40">Quando o Claude chamar um subagente, ele aparece aqui com modelo, tempo e o que está fazendo.</p>
    </section>
  )
  if (!groups.length && !lead) return empty

  return (
    <div className="notch-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
      {lead}
      {!groups.length && empty}
      {groups.map((group) => {
        const session = sessions.find((s) => s.id === group.sessionId)
        const running = runningCount(group)
        const header = <SessionHeader group={group} session={session} running={running} />
        return (
          <section key={group.sessionId} className="card shrink-0 px-2 py-2.5">
            {session && !remote ? (
              <div className="cursor-pointer rounded-lg transition hover:bg-white/[0.04]" title={session.origin === 'desktop' ? 'Abrir no Claude Desktop' : `Abrir ${session.project}`} onClick={() => onFocus(session.project, session.origin)}>
                {header}
              </div>
            ) : (
              header
            )}
            <div className="mt-0.5 ml-[15px] flex flex-col gap-px border-l border-white/10 pl-2">
              {group.agents.map((agent) => (
                <Row key={agent.id} agent={agent} now={clockNow} open={open.has(agent.id)} onToggle={() => toggle(agent.id)} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
