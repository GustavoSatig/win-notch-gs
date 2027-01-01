import { CornerDownRight, Gauge, ListTodo, StickyNote } from 'lucide-react'
import { UsageBar } from './usage-chip'
import type { CalendarEvent } from '../lib/ical'
import { clockText, todayEvent, todayHeader } from '../lib/today'
import { forecastColor, forecastText, levelColor, shortLabel, usageTooltip, worstWindow, type UsageSource } from '../lib/usage'

interface TodayCardProps {
  now: Date
  /** próximo evento de hoje (de `nextToday`) */
  next: CalendarEvent | null
  /** módulo Agenda ligado */
  agendaOn: boolean
  /** uso da IA; null = módulo Uso desligado (a linha não mostra uso) */
  usage: UsageSource[] | null
  /** subagentes de todas as sessões; null = nenhum (ou módulo desligado) */
  agents: { total: number; running: number } | null
  /** o cartão inteiro abre a Agenda (ou os Módulos, se a Agenda estiver desligada) */
  onAgenda: () => void
  onUsage: () => void
  onAgents?: () => void
  /** ícone das notas rápidas no topo do cartão (com quantas há); ausente = sem a capacidade `notes`, e o ícone não aparece */
  notes?: { count: number; onOpen: () => void }
  /** lista de hoje (capacidade `tasks`): feitas e total à vista, a próxima tarefa (ou null) e o clique que abre a lista; ausente = sem a capacidade, e nada aparece */
  tasks?: { done: number; total: number; next: string | null; onOpen: () => void }
}

const EVENT_COLOR = { live: 'text-emerald-300', next: 'text-sky-300', none: 'text-white/40', off: 'text-white/40' } as const

// Cartão "Hoje" da aba Agora: data e hora pequena, próximo evento, uso da IA e subagentes (três linhas fixas)
export function TodayCard({ now, next, agendaOn, usage, agents, onAgenda, onUsage, onAgents, notes, tasks }: TodayCardProps) {
  const event = todayEvent(next, now, agendaOn)
  const showRow = usage !== null || agents !== null
  // sem evento (ou com a Agenda desligada) e com tarefa pendente, a linha do evento mostra a próxima tarefa
  const nextTask = tasks && tasks.next && (event.tone === 'none' || event.tone === 'off') ? tasks : null
  return (
    <section
      data-part="today"
      title={agendaOn ? 'Abrir a agenda' : 'Ligar a Agenda em Ajustes › Módulos'}
      onClick={onAgenda}
      className="card flex min-w-0 cursor-pointer flex-col gap-1 px-3 py-2.5 transition hover:bg-white/[0.06]"
    >
      <p className="flex items-baseline gap-1.5 leading-none">
        <span className="text-[12.5px] font-semibold text-white">Hoje</span>
        <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-white/50">{todayHeader(now)}</span>
        {tasks && <TasksButton done={tasks.done} total={tasks.total} onOpen={tasks.onOpen} />}
        {notes && <NotesButton count={notes.count} onOpen={notes.onOpen} />}
        <span data-part="today-time" className="shrink-0 text-[11.5px] font-medium text-white/60 tabular-nums">
          {clockText(now)}
        </span>
      </p>
      {nextTask ? (
        <button
          type="button"
          data-part="today-next-task"
          title="Abrir a lista de hoje"
          onClick={(e) => {
            e.stopPropagation()
            nextTask.onOpen()
          }}
          className="block h-4 w-full truncate text-left text-[12px] leading-[16px] font-medium text-white/75 transition hover:text-white"
        >
          <span className="text-white/40">Falta: </span>
          {nextTask.next}
        </button>
      ) : (
        <p className={`w-full truncate text-[12px] leading-[16px] font-medium ${event.time ? 'text-white/75' : EVENT_COLOR[event.tone]}`} title={event.title}>
          {event.time && <span className={EVENT_COLOR[event.tone]}>{event.time} · </span>}
          {event.title}
        </p>
      )}
      {showRow && (
        <div className="flex h-[18px] min-w-0 items-center gap-2">
          {usage !== null && <UsageLine usage={usage} now={now.getTime()} onUsage={onUsage} />}
          <span className="flex-1" />
          {agents && <AgentsChip agents={agents} short={(usage?.[0]?.windows.length ?? 0) > 0} onAgents={onAgents} />}
        </div>
      )}
    </section>
  )
}

// Ícone da lista de hoje com "2/7" (sem tarefa, só o ícone; todas feitas, em verde). Mesma área de clique do ícone das notas: a altura do cartão não muda
function TasksButton({ done, total, onOpen }: { done: number; total: number; onOpen: () => void }) {
  const allDone = total > 0 && done === total
  return (
    <button
      type="button"
      data-part="today-tasks"
      title="Lista de hoje"
      aria-label={total > 0 ? `Lista de hoje (${done} de ${total})` : 'Lista de hoje'}
      onClick={(e) => {
        e.stopPropagation()
        onOpen()
      }}
      className={`-my-[5px] flex h-5 shrink-0 items-center gap-0.5 self-center rounded-md px-1 transition hover:bg-white/10 hover:text-white ${allDone ? 'text-emerald-300' : 'text-white/45'}`}
    >
      <ListTodo size={12} />
      {total > 0 && (
        <span className="text-[10.5px] leading-none font-semibold tabular-nums">
          {done}/{total}
        </span>
      )}
    </button>
  )
}

// Ícone das notas rápidas: 20 px de área de clique com margem negativa, para a linha não crescer (a altura do cartão não muda)
function NotesButton({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      data-part="today-notes"
      title="Notas"
      aria-label={count > 0 ? `Notas (${count})` : 'Notas'}
      onClick={(e) => {
        e.stopPropagation()
        onOpen()
      }}
      className="-my-[5px] flex h-5 shrink-0 items-center gap-0.5 self-center rounded-md px-1 text-white/45 transition hover:bg-white/10 hover:text-white"
    >
      <StickyNote size={12} />
      {count > 0 && <span className="text-[10.5px] leading-none font-semibold tabular-nums">{count}</span>}
    </button>
  )
}

// Uso compacto: até 2 janelas (barra + %) e a previsão da pior; sem leitura, o aviso clicável
function UsageLine({ usage, now, onUsage }: { usage: UsageSource[]; now: number; onUsage: () => void }) {
  const primary = usage.find((s) => !s.stale) ?? usage[0]
  const worst = worstWindow(usage)
  const open = (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    onUsage()
  }
  if (!primary || !worst) {
    return (
      <button type="button" title="Uso da IA: sem leitura. Clique para ver por quê" onClick={open} className="flex min-w-0 items-center gap-1.5 rounded-md text-[11.5px] text-white/40 transition hover:text-white/70">
        <Gauge size={12} className="shrink-0" />
        <span className="truncate">Uso da IA: sem leitura</span>
      </button>
    )
  }
  const forecast = forecastText(worst.window, now)
  const faded = usage.every((s) => s.stale) ? 'opacity-45' : ''
  return (
    <button type="button" data-part="today-usage" title={`${usageTooltip(usage, now)}\n\nClique para abrir os Ajustes`} onClick={open} className={`flex min-w-0 items-center gap-2 overflow-hidden rounded-md text-[11.5px] font-semibold transition hover:text-white ${faded}`}>
      {primary.windows.slice(0, 2).map((w) => (
        <span key={w.id} className="flex shrink-0 items-center gap-1 tabular-nums">
          <span className="text-white/45">{shortLabel(w)}</span>
          <UsageBar percent={w.percent} width={26} />
          <span style={{ color: levelColor(w.percent) }}>{w.percent}%</span>
        </span>
      ))}
      {forecast && (
        <span className="min-w-0 truncate font-normal" style={{ color: forecastColor(worst.window, now) ?? 'rgb(255 255 255 / 0.45)' }}>
          {forecast}
        </span>
      )}
    </button>
  )
}

// Chip violeta com os subagentes (mesmo estilo da linha do cartão do Claude). Ao lado do uso da IA só cabem os números ("3/14" = rodando/total)
function AgentsChip({ agents, short, onAgents }: { agents: { total: number; running: number }; short: boolean; onAgents?: () => void }) {
  const full = `${agents.total} ${agents.total === 1 ? 'agente' : 'agentes'}${agents.running ? ` · ${agents.running} rodando` : ''}`
  const text = !short ? full : agents.running ? `${agents.running}/${agents.total}` : `${agents.total}`
  const className = 'flex shrink-0 items-center gap-1.5 rounded-full bg-violet-400/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-violet-300'
  if (!onAgents)
    return (
      <span data-part="today-agents" title={full} className={`${className} tabular-nums`}>
        <CornerDownRight size={12} />
        {text}
      </span>
    )
  return (
    <button
      type="button"
      data-part="today-agents"
      title={`${full}\nVer os agentes`}
      aria-label={`Ver os agentes: ${full}`}
      onClick={(e) => {
        e.stopPropagation()
        onAgents()
      }}
      className={`${className} tabular-nums transition hover:bg-violet-400/20`}
    >
      <CornerDownRight size={12} />
      {text}
    </button>
  )
}
