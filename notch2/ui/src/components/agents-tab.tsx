import type { SessionAgents } from '../lib/agents'
import type { ClaudeSession } from '../lib/claude'

interface AgentsTabProps {
  groups: SessionAgents[]
  sessions: ClaudeSession[]
  now: number
  /** foca o VS Code do projeto da sessão */
  onFocus: (project: string) => void
}

// Aba Agentes do painel: subagentes por sessão. Encaixe da Fase R: a Fase V desenha
export function AgentsTab({ groups, sessions, now, onFocus }: AgentsTabProps) {
  void groups
  void sessions
  void now
  void onFocus
  return null
}
