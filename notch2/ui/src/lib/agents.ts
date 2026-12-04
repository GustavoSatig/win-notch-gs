// Subagentes do Claude Code: leitura dos arquivos do hook e textos de exibição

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

// Regras de exibição
const STALE_RUNNING_MS = 20 * 60_000 // "rodando" sem nenhuma atualização há 20 min = sem sinal (sessão fechada sem aviso)
const STALE_VISIBLE_MS = 2 * 60 * 60_000 // sem sinal há 2 h: some
const FINISHED_VISIBLE_MS = 30 * 60_000 // terminou há 30 min: some da aba
export const CHIP_FINISHED_MS = 2 * 60_000 // terminou há menos que isso: ainda aparece no notch fechado

const STATE: Record<RawAgentState, AgentState> = { rodando: 'running', pronto: 'done', falhou: 'failed', interrompido: 'interrupted' }
const ID = /^[\w-]+$/

const time = (iso?: string | null) => (iso ? Date.parse(iso) || null : null)
const text = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')

/** Família do modelo por pedaço do nome: o hook pode trazer id completo ("claude-opus-5-5") ou apelido ("opus") */
export function modelFamily(model: string): string {
  const m = model.toLowerCase()
  if (m.includes('opus')) return 'Opus'
  if (m.includes('sonnet')) return 'Sonnet'
  if (m.includes('haiku')) return 'Haiku'
  return ''
}

/** "claude-sonnet-5-5" -> "Sonnet 5.5"; "opus" -> "Opus"; modelo desconhecido -> nome sem o prefixo "claude-" */
export function modelLabel(model: string): string {
  const raw = model.trim()
  if (!raw) return ''
  const family = modelFamily(raw)
  const lower = raw.toLowerCase().replace(/\[.*\]$/, '')
  if (family) {
    const after = lower.match(new RegExp(`${family.toLowerCase()}-(\\d{1,2})(?!\\d)(?:-(\\d{1,2})(?!\\d))?`))
    const before = lower.match(/claude-(\d{1,2})(?:-(\d{1,2}))?-(?:opus|sonnet|haiku)/)
    const v = after ?? before
    return v ? `${family} ${v[2] ? `${v[1]}.${v[2]}` : v[1]}` : family
  }
  const name = lower.replace(/^claude-/, '').replace(/-\d{8}$/, '').replace(/-/g, ' ')
  return name.charAt(0).toUpperCase() + name.slice(1)
}

const MODEL_COLORS: Record<string, string> = { Opus: '#A78BFA', Sonnet: '#60A5FA', Haiku: '#34D399' }
export const modelColor = (model: string) => MODEL_COLORS[modelFamily(model)] ?? '#A1A1AA'

const EFFORTS: Record<string, string> = { low: 'baixo', medium: 'médio', high: 'alto', xhigh: 'muito alto', max: 'máximo' }
export const effortLabel = (effort: string) => EFFORTS[effort.toLowerCase()] ?? effort

/** Prefixo do pedido de permissão feito por um subagente: "Executor S (general-purpose)" */
export function agentPrefix(agent: { type: string; description: string }): string {
  const description = agent.description.length > 44 ? `${agent.description.slice(0, 43)}…` : agent.description
  return description ? `${description} (${agent.type})` : agent.type
}

function parseAgent(raw: RawAgent, sessionId: string, now: number): AgentRun | null {
  if (!raw || typeof raw.id !== 'string' || !ID.test(raw.id)) return null
  const startedAt = time(raw.inicio)
  const finishedAt = time(raw.fim)
  const updatedAt = time(raw.atualizado) ?? startedAt ?? now
  let state: AgentState = STATE[raw.estado] ?? 'done'
  if (state === 'running' && now - updatedAt > STALE_RUNNING_MS) state = 'stale'
  const model = text(raw.modelo)
  const durationMs = typeof raw.duracaoMs === 'number' && raw.duracaoMs >= 0 ? raw.duracaoMs : startedAt && finishedAt ? Math.max(0, finishedAt - startedAt) : null
  return {
    id: raw.id,
    sessionId,
    type: text(raw.tipo) || 'general-purpose',
    description: text(raw.descricao),
    prompt: text(raw.prompt),
    model,
    modelFamily: modelFamily(model),
    effort: text(raw.esforco),
    background: Boolean(raw.segundoPlano),
    state,
    startedAt,
    // sem hora de fim gravada (ex.: some no meio): usa a última atualização
    finishedAt: state === 'running' || state === 'stale' ? null : (finishedAt ?? updatedAt),
    durationMs,
    tools: Number(raw.ferramentas) || 0,
    activity: text(raw.atividade?.texto),
    summary: text(raw.resumo),
    error: text(raw.erro),
  }
}

// Quando o agente deixou de mexer (usado para esconder e ordenar)
const lastSeen = (a: AgentRun) => a.finishedAt ?? a.startedAt ?? 0

/** Valida os arquivos, esconde quem terminou há mais de 30 min e ordena (rodando primeiro) */
export function parseAgentGroups(raw: RawAgentGroup[], now: number): SessionAgents[] {
  const groups: SessionAgents[] = []
  for (const group of Array.isArray(raw) ? raw : []) {
    if (!group || typeof group.id !== 'string' || !ID.test(group.id)) continue
    const seen = new Set<string>()
    const agents: AgentRun[] = []
    for (const item of Array.isArray(group.agents) ? group.agents : []) {
      const agent = parseAgent(item, group.id, now)
      if (!agent || seen.has(agent.id)) continue
      seen.add(agent.id)
      if (agent.state === 'done' || agent.state === 'failed' || agent.state === 'interrupted') {
        if (now - lastSeen(agent) > FINISHED_VISIBLE_MS) continue
      } else if (agent.state === 'stale') {
        const updated = time(item.atualizado) ?? agent.startedAt ?? now
        if (now - updated > STALE_VISIBLE_MS) continue
      }
      agents.push(agent)
    }
    if (!agents.length) continue
    agents.sort((a, b) => {
      const ra = a.state === 'running' ? 0 : 1
      const rb = b.state === 'running' ? 0 : 1
      return ra - rb || (a.startedAt ?? 0) - (b.startedAt ?? 0)
    })
    const i = group.info
    groups.push({
      sessionId: group.id,
      info: i && typeof i === 'object'
        ? {
            name: text(i.nome),
            model: text(i.modelo),
            modelId: text(i.modeloId),
            effort: text(i.esforco),
            context: typeof i.contexto === 'number' ? Math.max(0, Math.min(100, Math.round(i.contexto))) : null,
          }
        : null,
      agents,
    })
  }
  // Sessão com agente rodando primeiro; depois a mais mexida
  const active = (g: SessionAgents) => (g.agents.some((a) => a.state === 'running') ? 0 : 1)
  const recent = (g: SessionAgents) => Math.max(...g.agents.map((a) => (a.state === 'running' ? now : lastSeen(a))))
  return groups.sort((a, b) => active(a) - active(b) || recent(b) - recent(a))
}

/** Agentes que o notch fechado mostra: rodando ou terminados há menos de 2 min */
export function chipAgents(groups: SessionAgents[], now: number): AgentRun[] {
  // Falha logo depois dos que rodam: sobra para o "+N" só o que importa menos
  const order: Record<AgentState, number> = { running: 0, failed: 1, done: 2, interrupted: 3, stale: 4 }
  return groups
    .flatMap((g) => g.agents)
    .filter((a) => a.state === 'running' || (a.state !== 'stale' && now - lastSeen(a) < CHIP_FINISHED_MS))
    .sort((a, b) => order[a.state] - order[b.state])
}

export const runningCount = (group: SessionAgents) => group.agents.filter((a) => a.state === 'running').length
