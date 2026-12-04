import { useEffect, useMemo, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { parseAgentGroups, type RawAgentGroup, type SessionAgents } from '../lib/agents'

// Subagentes do Claude Code por sessão (o host manda quando os arquivos da pasta agentes\ mudam)
// Encaixe da Fase R: a Fase V preenche o relógio lento (tira quem envelheceu sem mensagem nova)
export function useAgents(): SessionAgents[] {
  const [raw, setRaw] = useState<RawAgentGroup[]>([])
  const [tick] = useState(() => Date.now())

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'agents') setRaw(message.sessions)
      }),
    [],
  )

  return useMemo(() => parseAgentGroups(raw, tick), [raw, tick])
}
