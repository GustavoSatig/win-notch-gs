import { useState } from 'react'
import { AppWindow, CircleCheck, CornerDownRight, Hand, Hourglass, Loader } from 'lucide-react'
import { DiffView } from './diff-view'
import { RequestBody } from './request-body'
import type { SettingsPage } from '../lib/settings-pages'
import type { ClaudeSessionOrigin } from '../lib/integration'
import { effortLabel, modelColor, modelLabel, runningCount, type SessionAgents } from '../lib/agents'
import { formatAgo, formatDuration, formatLimitUntil, type ClaudeLimit, type ClaudeSession, type PermissionRequest, type SessionState } from '../lib/claude'
import { pickSession, sessionDots, STATE_COLOR } from '../lib/session-overview'
import type { AnswerFn, DecideFn } from '../hooks/use-answers'
import { useRemote } from '../hooks/use-remote'

interface ClaudeCardProps {
  sessions: ClaudeSession[]
  requests: PermissionRequest[]
  now: number
  onDecide: DecideFn
  onAnswer: AnswerFn
  /** "Abrir para aprovar" de um plano que o notch não aprova: solta o pedido e traz a janela do projeto (ausente no celular) */
  onOpen?: (request: PermissionRequest) => void
  /** "Sempre" (não perguntar mais nesta sessão): só o notch do PC passa; o celular nunca manda regra */
  onAlways?: (request: PermissionRequest) => void
  /** liga os campos de texto do pedido (motivo, o que mudar no plano, "Outra resposta"): só o notch do PC; o celular nunca manda texto */
  onTyping?: (typing: boolean) => void
  onFocus: (project: string, origin: ClaudeSessionOrigin) => void
  limit?: ClaudeLimit | null
  /** subagentes por sessão: mostra "↳ 3 agentes · 2 rodando" na sessão atual */
  agents?: SessionAgents[]
  /** abre a tela dos Agentes (dentro da aba Agora) */
  onAgents?: () => void
  /** abre os Ajustes (na página dada); usado pelos avisos de "sem sessão" */
  onOpenSettings?: (page?: SettingsPage) => void
}

// Card grande do Claude Code: uma sessão por vez (bolinhas coloridas para trocar quando há mais de uma)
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

export function ClaudeCard({ sessions, requests, now, onDecide, onAnswer, onOpen, onAlways, onTyping, onFocus, limit, agents, onAgents, onOpenSettings }: ClaudeCardProps) {
  // A sessão escolhida é guardada por id (a lista muda de ordem sozinha); sem escolha vale a primeira
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const remote = useRemote()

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
  const current = pickSession(list, selectedId)
  const request = requests.find((r) => r.sessionId === current.id) ?? (sessions.length ? undefined : requests[0])
  const state: SessionState = request ? 'waiting' : current.state
  const color = STATE_COLOR[state]
  const group = agents?.find((g) => g.sessionId === current.id && g.agents.length > 0)
  const desktop = current.origin === 'desktop'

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
        {list.length > 1 && <SessionDots list={list} requests={requests} currentId={current.id} onPick={setSelectedId} large={remote} />}
      </header>

      {limit && <LimitBanner limit={limit} now={now} />}

      <StatusLine session={current} request={request} now={now} />

      {group && <AgentsLine group={group} onOpen={onAgents} />}

      <div className="fade-bottom min-h-0 flex-1 overflow-hidden rounded-xl bg-black/30 px-3 py-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.04)]">
        <Body session={current} request={request} onDecide={onDecide} onAnswer={onAnswer} onOpen={onOpen} onAlways={onAlways} onTyping={onTyping} />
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

// Bolinhas de troca de sessão (até 8, depois "+N"): a cor é o estado, a escolhida é maior e o projeto vem na dica. No celular o alvo de toque é de 32 px
function SessionDots({ list, requests, currentId, onPick, large }: { list: ClaudeSession[]; requests: PermissionRequest[]; currentId: string; onPick: (id: string) => void; large: boolean }) {
  const { shown, more, next } = sessionDots(list, currentId)
  const target = large ? 'size-8' : 'size-5'
  return (
    <div data-part="session-dots" className="ml-auto flex shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
      {shown.map((s) => {
        const state: SessionState = requests.some((r) => r.sessionId === s.id) ? 'waiting' : s.state
        const on = s.id === currentId
        return (
          <button key={s.id} type="button" data-session={s.id} aria-current={on ? 'true' : undefined} title={s.topic ? `${s.project} · ${s.topic}` : s.project} aria-label={s.project} onClick={() => onPick(s.id)} className={`${target} grid place-items-center rounded-full transition hover:bg-white/10 focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none`}>
            <span className={`block rounded-full transition-[width,height] ${on ? 'size-2.5' : 'size-[7px] opacity-70'}`} style={{ background: STATE_COLOR[state] }} />
          </button>
        )
      })}
      {more > 0 && next && (
        <button type="button" data-part="session-more" title={`Mais ${more} ${more === 1 ? 'sessão' : 'sessões'}`} onClick={() => onPick(next.id)} className={`${large ? 'h-8 min-w-8' : 'h-5 min-w-5'} rounded-full px-1 text-[10.5px] text-white/45 tabular-nums transition hover:bg-white/10 hover:text-white`}>
          +{more}
        </button>
      )}
    </div>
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

function Body({ session, request, onDecide, onAnswer, onOpen, onAlways, onTyping }: Pick<ClaudeCardProps, 'onDecide' | 'onAnswer' | 'onOpen' | 'onAlways' | 'onTyping'> & { session: ClaudeSession; request?: PermissionRequest }) {
  if (request) return <RequestBody request={request} onDecide={onDecide} onAnswer={onAnswer} onOpen={onOpen} onAlways={onAlways} onTyping={onTyping} />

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
