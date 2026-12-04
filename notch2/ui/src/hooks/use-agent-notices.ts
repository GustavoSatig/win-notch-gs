import { useEffect, useRef } from 'react'
import type { ClaudeSession } from '../lib/claude'
import { agentPrefix, type AgentState, type SessionAgents } from '../lib/agents'
import { pushNotice } from '../lib/notices'

// Avisos dos subagentes na central: um falhou (prioridade alta) ou a sessão com vários agentes rodando terminou todos.
// A primeira leitura só vira referência (o que já existia antes do notch abrir não avisa).
export function useAgentNotices(groups: SessionAgents[], sessions: ClaudeSession[]): void {
  const initial = useRef(groups)
  const before = useRef<Map<string, AgentState> | null>(null)
  const sessionsRef = useRef(sessions)
  useEffect(() => {
    sessionsRef.current = sessions
  }, [sessions])

  useEffect(() => {
    const states = new Map<string, AgentState>()
    for (const g of groups) for (const a of g.agents) states.set(a.id, a.state)
    // Antes da 1ª mensagem do host a lista é a mesma de quando o hook montou
    if (!before.current) {
      if (groups !== initial.current) before.current = states
      return
    }
    const prev = before.current
    before.current = states

    const sessionName = (id: string) => {
      const s = sessionsRef.current.find((x) => x.id === id)
      return s ? s.topic || s.project : ''
    }

    for (const g of groups) {
      const where = sessionName(g.sessionId)
      for (const a of g.agents) {
        if (a.state !== 'failed' || prev.get(a.id) === 'failed') continue
        pushNotice({
          id: `agent-failed:${a.id}`,
          source: 'agent',
          priority: 'high',
          title: where ? `Subagente falhou · ${where}` : 'Subagente falhou',
          text: `${agentPrefix(a)}${a.error ? `: ${a.error}` : ''}`,
          actions: [],
          at: Date.now(),
          color: '#F87171',
        })
      }
      // Eram 2 ou mais rodando e agora nenhum: todos terminaram (sem contar quem só perdeu o sinal)
      const wasRunning = g.agents.filter((a) => prev.get(a.id) === 'running')
      if (wasRunning.length >= 2 && wasRunning.every((a) => a.state === 'done' || a.state === 'failed' || a.state === 'interrupted')) {
        const failed = wasRunning.filter((a) => a.state === 'failed').length
        pushNotice({
          id: `agents-done:${g.sessionId}:${Date.now()}`,
          source: 'agent',
          priority: 'normal',
          title: where ? `Subagentes terminaram · ${where}` : 'Subagentes terminaram',
          text: failed ? `${wasRunning.length} subagentes terminaram, ${failed} com falha` : `Os ${wasRunning.length} subagentes terminaram`,
          actions: [],
          at: Date.now(),
          color: '#A78BFA',
        })
      }
    }
  }, [groups])
}
