import { useState } from 'react'
import { AppWindow, ChevronLeft, ChevronRight, CircleCheck, CornerDownRight, Hand, Hourglass, Loader } from 'lucide-react'
import { DiffView } from './diff-view'
import { PermissionActions, type PermissionDecision } from './permission-actions'
import { QuestionForm } from './question-form'
import { QueueAskActions } from './queue-ask'
import type { SettingsPage } from '../lib/settings-pages'
import type { ClaudeSessionOrigin } from '../lib/integration'
import { agentPrefix, effortLabel, modelColor, modelLabel, runningCount, type SessionAgents } from '../lib/agents'
import { formatAgo, formatDuration, formatLimitUntil, type ClaudeLimit, type ClaudeSession, type PermissionRequest, type QuestionAnswers, type SessionState } from '../lib/claude'

interface ClaudeCardProps {
  sessions: ClaudeSession[]
  requests: PermissionRequest[]
  now: number
  onDecide: (request: PermissionRequest, decision: PermissionDecision) => void
  onAnswer: (request: PermissionRequest, answers: QuestionAnswers) => void
  onFocus: (project: string, origin: ClaudeSessionOrigin) => void
  limit?: ClaudeLimit | null
  /** subagentes por sessão: mostra "↳ 3 agentes · 2 rodando" na sessão atual */
  agents?: SessionAgents[]
  /** abre a tela dos Agentes (dentro da aba Agora) */
  onAgents?: () => void
  /** abre os Ajustes (na página dada); usado pelos avisos de "sem sessão" */
  onOpenSettings?: (page?: SettingsPage) => void
}

const STATE_COLOR: Record<SessionState, string> = { working: '#F5A524', waiting: '#38BDF8', done: '#34D399' }

// Card grande do Claude Code: uma sessão por vez (setas quando há mais de uma)
// Faixa vermelha: acabou o limite de uso (vale para todas as sessões)
function LimitBanner({ limit, now }: { limit: ClaudeLimit; now: number }) {
  const until = formatLimitUntil(limit, now)
  return (
    <div className="flex items-center gap-2 rounded-lg bg-red-400/10 px-2.5 py-1.5 text-[11.5px] font-medium text-red-300" title={limit.detail || undefined}>
      <Hourglass size={13} className="shrink-0" />
      <span className="truncate">Limite de uso acabou{until ? ` · volta ${limit.until !== undefined && !until.startsWith('amanhã') ? 'às ' : ''}${until}` : ''}</span>
    </div>
  )
}

export function ClaudeCard({ sessions, requests, now, onDecide, onAnswer, onFocus, limit, agents, onAgents, onOpenSettings }: ClaudeCardProps) {
  const [index, setIndex] = useState(0)

  if (!sessions.length && !requests.length) {
    return (
      <section className="card flex flex-col items-center justify-center gap-1 text-center">
        {limit && <LimitBanner limit={limit} now={now} />}
        <p className="text-[13px] font-semibold text-white/80">Nenhuma sessão do Claude Code</p>
        <p className="max-w-80 text-[11.5px] text-white/50">Abra o Claude Code e, quando ele estiver trabalhando, aparece aqui o que ele está fazendo.</p>
        {onOpenSettings ? (
          <button
            type="button"
            onClick={() => onOpenSettings('claude')}
            className="mt-1 max-w-80 rounded-md px-1.5 py-0.5 text-[11.5px] text-sky-300/90 underline-offset-2 transition hover:bg-white/[0.06] hover:underline focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
          >
            Já está aberto? Veja Ajustes › Claude › Integração
          </button>
        ) : (
          <p className="max-w-80 text-[11.5px] text-white/50">Já está aberto? Veja Ajustes › Claude › Integração</p>
        )}
      </section>
    )
  }

  // Pedido de permissão sem sessão conhecida (raro): mostra uma sessão "fantasma" só com o pedido
  const list: ClaudeSession[] = sessions.length
    ? sessions
    : [{ id: requests[0].sessionId, project: requests[0].project, topic: requests[0].topic, origin: requests[0].origin, state: 'waiting', message: '', summary: '', prompt: '', updatedAt: now, tools: 0 }]
  const current = list[Math.min(index, list.length - 1)]
  const request = requests.find((r) => r.sessionId === current.id) ?? (sessions.length ? undefined : requests[0])
  const state: SessionState = request ? 'waiting' : current.state
  const color = STATE_COLOR[state]
  const group = agents?.find((g) => g.sessionId === current.id && g.agents.length > 0)
  const desktop = current.origin === 'desktop'

  const step = (delta: number) => setIndex((i) => (Math.min(i, list.length - 1) + delta + list.length) % list.length)

  return (
    <section
      className="card group flex min-h-0 min-w-0 cursor-pointer flex-col gap-2 overflow-hidden transition hover:bg-white/[0.05]"
      title={desktop ? 'Abrir no Claude Desktop' : `Abrir ${current.project}`}
      onClick={() => onFocus(current.project, current.origin)}
    >
      <header className="flex items-center gap-2">
        <span className="size-2 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
        {desktop && (
          <span className="shrink-0" title="Sessão do Claude Desktop">
            <AppWindow size={12} className="text-white/45" />
          </span>
        )}
        {/* Título da conversa (o mesmo da lista do Claude Code) e o projeto; sem título ainda: só o projeto */}
        <span className="truncate text-[13.5px] font-semibold text-white" title={current.topic || current.project}>
          {current.topic || current.project}
        </span>
        <span className="max-w-[40%] shrink-0 truncate text-[11.5px] text-white/50">{current.topic ? current.project : desktop ? 'Claude Desktop' : 'Claude Code'}</span>
        {list.length > 1 && (
          <div className="ml-auto flex shrink-0 items-center gap-0.5 text-[11px] text-white/45 tabular-nums" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => step(-1)} className="grid size-5 place-items-center rounded-full hover:bg-white/10 hover:text-white">
              <ChevronLeft size={13} />
            </button>
            {Math.min(index, list.length - 1) + 1}/{list.length}
            <button type="button" onClick={() => step(1)} className="grid size-5 place-items-center rounded-full hover:bg-white/10 hover:text-white">
              <ChevronRight size={13} />
            </button>
          </div>
        )}
      </header>

      {limit && <LimitBanner limit={limit} now={now} />}

      <StatusLine session={current} request={request} now={now} />

      {group && <AgentsLine group={group} onOpen={onAgents} />}

      <div className="fade-bottom min-h-0 flex-1 overflow-hidden rounded-xl bg-black/30 px-3 py-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.04)]">
        <Body session={current} request={request} onDecide={onDecide} onAnswer={onAnswer} />
      </div>

      {current.prompt && (
        <p className="truncate text-[11px] text-white/50">
          <span className="mr-1 text-white/35">›</span>
          {current.prompt}
        </p>
      )}
    </section>
  )
}

// Resumo dos subagentes da sessão: abre a tela dos Agentes; ao lado, o modelo e o esforço da sessão principal quando se sabe
function AgentsLine({ group, onOpen }: { group: SessionAgents; onOpen?: () => void }) {
  const total = group.agents.length
  const running = runningCount(group)
  const info = group.info
  const model = info ? info.modelId || info.model : ''
  const text = `${total} ${total === 1 ? 'agente' : 'agentes'}${running ? ` · ${running} rodando` : ''}`
  const className = 'flex items-center gap-1.5 rounded-full bg-violet-400/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-violet-300'
  return (
    <div className="flex min-w-0 items-center gap-2">
      {onOpen ? (
        <button type="button" title="Ver os agentes" onClick={(e) => { e.stopPropagation(); onOpen() }} className={`${className} transition hover:bg-violet-400/20`}>
          <CornerDownRight size={12} />
          {text}
        </button>
      ) : (
        <span className={className}>
          <CornerDownRight size={12} />
          {text}
        </span>
      )}
      {model && (
        <span className="truncate text-[11px] font-semibold" style={{ color: modelColor(model) }} title="Modelo da sessão principal">
          {modelLabel(model)}
          {info?.effort && <span className="font-normal opacity-75"> · {effortLabel(info.effort)}</span>}
        </span>
      )}
    </div>
  )
}

function StatusLine({ session, request, now }: { session: ClaudeSession; request?: PermissionRequest; now: number }) {
  if (request || session.state === 'waiting') {
    return (
      <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-sky-300">
        <Hand size={14} />
        Precisa de você
      </p>
    )
  }
  if (session.state === 'working') {
    return (
      <p className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-semibold text-amber-300">
        <Loader size={14} className="shrink-0 animate-spin [animation-duration:1.6s]" />
        <span className="truncate">{session.activity?.text ?? 'Trabalhando…'}</span>
        {session.startedAt && <span className="ml-auto shrink-0 font-normal text-white/35 tabular-nums">{formatDuration(now - session.startedAt)}</span>}
      </p>
    )
  }
  const took = session.startedAt && session.finishedAt ? ` em ${formatDuration(session.finishedAt - session.startedAt)}` : ''
  return (
    <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-emerald-300">
      <CircleCheck size={14} />
      Pronto{took}
      <span className="ml-auto font-normal text-white/35">{formatAgo(now - (session.finishedAt ?? session.updatedAt))}</span>
    </p>
  )
}

function Body({ session, request, onDecide, onAnswer }: Pick<ClaudeCardProps, 'onDecide' | 'onAnswer'> & { session: ClaudeSession; request?: PermissionRequest }) {
  if (request?.questions) {
    return (
      <QuestionForm key={request.id} compact where={request.origin === 'desktop' ? 'app' : 'terminal'} questions={request.questions} onAnswer={(a) => onAnswer(request, a)} onTerminal={() => onDecide(request, 'terminal')} />
    )
  }
  if (request?.queue) {
    return (
      <div className="flex h-full flex-col gap-2">
        <p className="text-[12px] text-white/60">Terminou. {request.title}</p>
        <p className="line-clamp-3 text-[12.5px] break-words text-white/90">{request.target}</p>
        <div className="mt-auto">
          <QueueAskActions size="sm" onAnswer={(yes) => onDecide(request, yes ? 'permitir' : 'negar')} />
        </div>
      </div>
    )
  }
  if (request) {
    return (
      <div className="flex h-full flex-col gap-2">
        <p className="text-[12px] text-white/60">
          {request.agent && <span className="font-semibold text-violet-300">{agentPrefix(request.agent)} · </span>}
          {request.title}
        </p>
        {request.diff ? (
          <DiffView file={request.target} diff={request.diff} />
        ) : (
          <p className="line-clamp-2 font-mono text-[12px] break-all text-white/90">{request.target}</p>
        )}
        <div className="mt-auto">
          <PermissionActions size="sm" where={request.origin === 'desktop' ? 'app' : 'terminal'} onDecide={(decision) => onDecide(request, decision)} />
        </div>
      </div>
    )
  }

  if (session.state === 'working') {
    const a = session.activity
    if (a?.diff) return <DiffView file={a.file} diff={a.diff} />
    if (a?.command)
      return (
        <p className="line-clamp-4 font-mono text-[12px] break-all text-white/85">
          <span className="mr-1.5 text-amber-300/70 select-none">$</span>
          {a.command}
        </p>
      )
    return <p className="text-[12px] text-white/45">{session.tools ? `${session.tools} ferramentas usadas neste pedido` : 'Pensando na resposta…'}</p>
  }

  if (session.state === 'waiting') return <p className="text-[12.5px] text-white/80">{session.message || 'O Claude está esperando sua resposta.'}</p>

  return <p className="line-clamp-5 text-[12.5px] leading-relaxed text-white/80">{session.summary || 'Resposta pronta.'}</p>
}
