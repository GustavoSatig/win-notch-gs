// Subagentes do Claude Code. Encaixe da Fase R: a Fase V preenche o parser e os helpers.

export type RawAgentState = 'rodando' | 'pronto' | 'falhou' | 'interrompido'

// Arquivo gravado pelo hook em %LOCALAPPDATA%\gustavo-notch\agentes\<sessao>\<agente>.json
export interface RawAgent {
  versao: number
  id: string
  sessao: string
  tipo: string
  descricao: string
  prompt: string
  toolUseId?: string | null
  modelo?: string | null
  esforco?: string | null
  segundoPlano: boolean
  estado: RawAgentState
  inicio?: string | null
  fim?: string | null
  ferramentas: number
  atividade?: { tipo: string; texto: string } | null
  resumo: string
  erro?: string | null
  duracaoMs?: number | null
  atualizado: string
}

// Informações da sessão, gravadas pela status line (sessao.json)
export interface RawSessionInfo {
  versao: number
  sessao: string
  nome: string
  /** família do modelo ("Opus") */
  modelo: string
  modeloId: string
  esforco: string
  /** % do contexto usado; null quando não se sabe */
  contexto: number | null
  atualizado: string
}

export interface RawAgentGroup {
  id: string
  info: RawSessionInfo | null
  agents: RawAgent[]
}

export type AgentState = 'running' | 'done' | 'failed' | 'interrupted' | 'stale'

export interface AgentRun {
  id: string
  sessionId: string
  type: string
  description: string
  prompt: string
  model: string
  modelFamily: string
  effort: string
  background: boolean
  state: AgentState
  startedAt: number | null
  finishedAt: number | null
  durationMs: number | null
  tools: number
  activity: string
  summary: string
  error: string
}

export interface SessionInfo {
  name: string
  model: string
  modelId: string
  effort: string
  /** % do contexto usado; null quando não se sabe */
  context: number | null
}

export interface SessionAgents {
  sessionId: string
  info: SessionInfo | null
  agents: AgentRun[]
}

// Fase V: valida os arquivos, ordena (rodando primeiro) e esconde quem terminou há mais de 30 min
export function parseAgentGroups(raw: RawAgentGroup[], now: number): SessionAgents[] {
  void raw
  void now
  return []
}
