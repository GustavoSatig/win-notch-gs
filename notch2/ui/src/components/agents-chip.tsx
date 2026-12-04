import { useEffect, useMemo, useState } from 'react'
import { Workflow } from 'lucide-react'
import { CHIP_FINISHED_MS, agentPrefix, chipAgents, modelColor, type AgentRun, type SessionAgents } from '../lib/agents'

const MAX_DOTS = 5

// Bolinha de um agente: rodando cheia na cor do modelo, pronto só o anel, falhou vermelha, interrompido anel cinza
function Dot({ agent }: { agent: AgentRun }) {
  const color = modelColor(agent.model)
  if (agent.state === 'running') return <span className="size-[5px] shrink-0 rounded-full" style={{ background: color }} />
  if (agent.state === 'failed') return <span className="size-[5px] shrink-0 rounded-full bg-red-400" />
  if (agent.state === 'done') return <span className="size-[5px] shrink-0 rounded-full" style={{ boxShadow: `inset 0 0 0 1.25px ${color}` }} />
  return <span className="size-[5px] shrink-0 rounded-full" style={{ boxShadow: 'inset 0 0 0 1.25px rgb(255 255 255 / 0.4)' }} />
}

const STATE_TEXT = { running: 'rodando', done: 'pronto', failed: 'falhou', interrupted: 'interrompido', stale: 'sem sinal' }

// Chip dos subagentes no notch fechado (uma bolinha por agente, sem animação em loop).
// Aparece com agente rodando ou terminado há menos de 2 min; ao expirar, um único temporizador tira o chip.
export function AgentsChip({ groups }: { groups: SessionAgents[] }) {
  const [now, setNow] = useState(() => Date.now())
  const agents = useMemo(() => chipAgents(groups, now), [groups, now])

  // Chegou lista nova: atualiza a hora de referência
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), 0)
    return () => window.clearTimeout(timer)
  }, [groups])

  // Sem nada rodando: acorda uma vez quando o mais novo dos terminados completar 2 min
  const running = agents.some((a) => a.state === 'running')
  const nextExpiry = running ? null : Math.min(...agents.map((a) => (a.finishedAt ?? 0) + CHIP_FINISHED_MS))
  useEffect(() => {
    if (nextExpiry === null || !Number.isFinite(nextExpiry)) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(1000, nextExpiry - Date.now() + 200))
    return () => window.clearTimeout(timer)
  }, [nextExpiry])

  if (!agents.length) return null
  const shown = agents.slice(0, MAX_DOTS)
  const extra = agents.length - shown.length
  const active = agents.filter((a) => a.state === 'running').length
  const tip = [
    `${agents.length} ${agents.length === 1 ? 'subagente' : 'subagentes'}${active ? ` · ${active} rodando` : ''}`,
    ...agents.slice(0, 6).map((a) => `${agentPrefix(a)} · ${STATE_TEXT[a.state]}`),
  ].join('\n')

  return (
    <span className="flex items-center gap-1 text-white/45" title={tip}>
      <Workflow size={12} className={active ? 'text-violet-300/80' : undefined} />
      <span className="flex items-center gap-[3px]">
        {shown.map((a) => (
          <Dot key={a.id} agent={a} />
        ))}
      </span>
      {extra > 0 && <span className="text-[10px] font-semibold text-white/55 tabular-nums">+{extra}</span>}
    </span>
  )
}
