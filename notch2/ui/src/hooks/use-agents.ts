import { useEffect, useMemo, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { parseAgentGroups, type RawAgentGroup, type SessionAgents } from '../lib/agents'

// Subagentes do Claude Code por sessão (o host manda quando os arquivos da pasta agentes\ mudam)
// Relógio lento (30 s, só com subagente na lista): tira quem envelheceu ou perdeu o sinal sem mensagem nova
export function useAgents(): SessionAgents[] {
  const [raw, setRaw] = useState<RawAgentGroup[]>([])
  const [tick, setTick] = useState(() => Date.now())
  const hasAny = raw.length > 0

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'agents') return
        setRaw(Array.isArray(message.sessions) ? message.sessions : [])
        setTick(Date.now())
      }),
    [],
  )

  useEffect(() => {
    if (!hasAny) return
    const timer = window.setInterval(() => setTick(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [hasAny])

  return useMemo(() => parseAgentGroups(raw, tick), [raw, tick])
}
