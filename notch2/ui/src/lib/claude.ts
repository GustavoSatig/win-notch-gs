import type { Mood } from './moods'
import type { NekoSettings } from './settings'
import { isMoodOn } from './neko-style'
import type { ClaudeSessionOrigin } from './integration'
import { originFromRaw } from './claude-origin'

// Formato gravado pelo notch\claude\hook.js (chaves em português, compatível com o notch v0.6)
export interface RawSession {
  id: string
  estado: 'trabalhando' | 'esperando' | 'pronto'
  projeto: string
  cwd?: string
  /** título da conversa (o mesmo da lista do Claude Code) */
  titulo?: string
  mensagem?: string
  resumo?: string
  prompt?: string
  inicio?: string | null
  fim?: string | null
  atualizado: string
  /** de onde veio: painel | terminal-vscode | terminal | sdk | desktop | outro | desconhecido */
  origem?: string
  /** valor bruto de CLAUDE_CODE_ENTRYPOINT */
  entrada?: string
  ferramentas?: number
  atividade?: RawActivity | null
}

interface RawActivity {
  tipo: string
  texto: string
  arquivo?: string
  comando?: string
  diff?: { removido: string[]; adicionado: string[] }
}

export interface RawRequest {
  id: string
  sessao: string
  projeto: string
  /** título da conversa */
  conversa?: string
  /** origem da sessão que pediu (o hook grava; o pedido lido do app Claude Desktop traz desktop) */
  origem?: string
  ferramenta: string
  titulo: string
  alvo: string
  tipo: string
  diff?: { removido: string[]; adicionado: string[] }
  perguntas?: RawQuestion[]
  /** presente quando quem pede é um subagente */
  agente?: { id: string; tipo?: string; descricao?: string }
  criado: string
}

// Pergunta do AskUserQuestion (só nos pedidos dessa ferramenta)
interface RawQuestion {
  pergunta: string
  cabecalho?: string
  multipla?: boolean
  opcoes: { rotulo: string; descricao?: string }[]
}

export interface Question {
  text: string
  header: string
  multi: boolean
  options: { label: string; description: string }[]
}

/** Respostas do AskUserQuestion: texto da pergunta -> rótulo escolhido (múltipla: rótulos separados por ", ") */
export type QuestionAnswers = Record<string, string>

// Limite de uso atingido (claude-limite.json, gravado pelo hook no StopFailure com rate_limit)
export interface RawLimit {
  desde: string
  volta: string | null
  voltaTexto?: string
  detalhe?: string
}

export interface ClaudeLimit {
  since: number
  /** quando o limite volta (ms); undefined se o aviso não trouxe horário */
  until?: number
  /** horário em outro formato (ex.: "Aug 8") */
  untilText: string
  detail: string
}

export type SessionState = 'working' | 'waiting' | 'done'

export interface Diff {
  removed: string[]
  added: string[]
}

export interface Activity {
  kind: string
  text: string
  file?: string
  command?: string
  diff?: Diff
}

export interface ClaudeSession {
  id: string
  project: string
  /** título da conversa; vazio até o Claude Code gerar */
  topic: string
  origin: ClaudeSessionOrigin
  state: SessionState
  message: string
  summary: string
  prompt: string
  startedAt?: number
  finishedAt?: number
  updatedAt: number
  tools: number
  activity?: Activity
}

export interface PermissionRequest {
  id: string
  sessionId: string
  project: string
  topic: string
  origin: ClaudeSessionOrigin
  tool: string
  title: string
  target: string
  kind: string
  diff?: Diff
  /** AskUserQuestion: perguntas com opções para responder no notch */
  questions?: Question[]
  /** fila: a sessão terminou e o hook pergunta se roda o próximo item (target = texto do item); Sim = permitir */
  queue: boolean
  /** subagente que fez o pedido (a sessão principal não tem) */
  agent?: { id: string; type: string; description: string }
  createdAt: number
}

// Regras de exibição
const STALE_WORKING_MS = 30 * 60_000 // "trabalhando" sem novidade há 30 min = sessão travada/fechada sem aviso
const DONE_VISIBLE_MS = 30 * 60_000 // sessão pronta some do notch depois de 30 min
const DONE_MOOD_MS = 3 * 60_000 // mascote fica "feliz" por 3 min depois que termina

const PRIORITY: Record<SessionState, number> = { waiting: 3, working: 2, done: 1 }
const STATE: Record<RawSession['estado'], SessionState> = { trabalhando: 'working', esperando: 'waiting', pronto: 'done' }

const time = (iso?: string | null) => (iso ? Date.parse(iso) || undefined : undefined)
const diff = (d?: RawActivity['diff']): Diff | undefined =>
  d && (d.removido?.length || d.adicionado?.length) ? { removed: d.removido ?? [], added: d.adicionado ?? [] } : undefined

// Tira ícones de fontes especiais (prompt do terminal colado: Nerd Font / oh-my-posh) que viram quadradinhos, e junta espaços
const ICON_CHARS = /[\uE000-\uF8FF\uFFFD\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu
export const cleanText = (text?: string) => (text ?? '').replace(ICON_CHARS, '').replace(/\s+/g, ' ').trim()

export function parseSessions(raw: RawSession[], now = Date.now()): ClaudeSession[] {
  return raw
    .map((s): ClaudeSession => ({
      id: s.id,
      project: s.projeto || 'Claude Code',
      topic: cleanText(s.titulo),
      origin: originFromRaw(s.origem, s.entrada),
      state: STATE[s.estado] ?? 'done',
      message: cleanText(s.mensagem),
      summary: cleanText(s.resumo),
      prompt: cleanText(s.prompt),
      startedAt: time(s.inicio),
      finishedAt: time(s.fim),
      updatedAt: time(s.atualizado) ?? now,
      tools: s.ferramentas ?? 0,
      activity: s.atividade
        ? { kind: s.atividade.tipo, text: s.atividade.texto, file: s.atividade.arquivo, command: s.atividade.comando, diff: diff(s.atividade.diff) }
        : undefined,
    }))
    .filter((s) => {
      const age = now - s.updatedAt
      if (s.state === 'working' || s.state === 'waiting') return age < STALE_WORKING_MS
      return age < DONE_VISIBLE_MS
    })
    .sort((a, b) => PRIORITY[b.state] - PRIORITY[a.state] || b.updatedAt - a.updatedAt)
}

// Origem do pedido: a que o hook gravou nele; sem ela, a da sessão (pedido antigo); sem sessão, desconhecida
export function parseRequests(raw: RawRequest[], rawSessions: RawSession[] = []): PermissionRequest[] {
  const sessionOrigin = new Map(rawSessions.map((s) => [s.id, originFromRaw(s.origem, s.entrada)]))
  return raw
    .map((r) => ({
      id: r.id,
      sessionId: r.sessao,
      project: r.projeto || 'Claude Code',
      topic: cleanText(r.conversa),
      origin: r.origem ? originFromRaw(r.origem) : (sessionOrigin.get(r.sessao) ?? 'unknown'),
      tool: r.ferramenta,
      title: r.titulo,
      target: r.alvo,
      kind: r.tipo,
      diff: diff(r.diff),
      questions: r.perguntas?.length
        ? r.perguntas.map((q) => ({
            text: q.pergunta,
            header: q.cabecalho ?? '',
            multi: Boolean(q.multipla),
            options: q.opcoes.map((o) => ({ label: o.rotulo, description: o.descricao ?? '' })),
          }))
        : undefined,
      queue: r.tipo === 'fila',
      agent: r.agente && r.agente.id ? { id: String(r.agente.id), type: cleanText(r.agente.tipo), description: cleanText(r.agente.descricao) } : undefined,
      createdAt: time(r.criado) ?? 0,
    }))
    .sort((a, b) => a.createdAt - b.createdAt)
}

// Altura (px) do aviso com a pergunta: cabe a pergunta com mais opções (2 por linha), sem mudar entre os passos
export function questionPeekHeight(questions: Question[]) {
  const rows = Math.ceil(Math.max(...questions.map((q) => q.options.length)) / 2)
  return 98 + rows * 48
}

const LIMIT_NO_TIME_MS = 5 * 60 * 60_000 // aviso sem horário: some depois de 5 h (janela do limite)

// Limite ainda valendo? Some quando passa do horário de volta (ou 5 h sem horário)
export function parseLimit(raw: RawLimit | null | undefined, now = Date.now()): ClaudeLimit | null {
  if (!raw) return null
  const since = time(raw.desde) ?? now
  const until = time(raw.volta)
  if (until !== undefined ? until <= now : now - since > LIMIT_NO_TIME_MS) return null
  return { since, until, untilText: raw.voltaTexto ?? '', detail: raw.detalhe ?? '' }
}

// Horário curto de volta: "17h", "17:30", "amanhã 9h", "Aug 8"; vazio se não tem horário
export function formatLimitUntil(limit: ClaudeLimit, now = Date.now()) {
  if (limit.until === undefined) return limit.untilText
  const d = new Date(limit.until)
  const hour = d.getMinutes() ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : `${d.getHours()}h`
  return d.toDateString() === new Date(now).toDateString() ? hour : `amanhã ${hour}`
}

// Humores possíveis agora, do mais ao menos importante (pedido de permissão > sem limite > perto do limite > trabalhando > acabou de terminar > parado). Sempre termina em "idle"
export function moodCandidates(sessions: ClaudeSession[], requests: PermissionRequest[], now = Date.now(), limit: ClaudeLimit | null = null, nearLimit = false): Mood[] {
  const list: Mood[] = []
  if (requests.length || sessions.some((s) => s.state === 'waiting')) list.push('waiting')
  if (limit) list.push('limit')
  if (nearLimit) list.push('tired')
  if (sessions.some((s) => s.state === 'working')) list.push('working')
  if (sessions.some((s) => s.state === 'done' && now - (s.finishedAt ?? s.updatedAt) < DONE_MOOD_MS)) list.push('done')
  if (new Date(now).getHours() < 6) list.push('sleepy')
  list.push('idle')
  return list
}

// Humor do Neko: o primeiro candidato que não está desligado nos ajustes ("De boa" nunca desliga)
export function moodFor(sessions: ClaudeSession[], requests: PermissionRequest[], now = Date.now(), limit: ClaudeLimit | null = null, nearLimit = false, neko?: NekoSettings): Mood {
  const list = moodCandidates(sessions, requests, now, limit, nearLimit)
  return (neko ? list.find((m) => isMoodOn(m, neko)) : list[0]) ?? 'idle'
}

// "2m 13s", "45s", "1h 05m"
export function formatDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

// "agora", "há 3 min", "há 2 h"
export function formatAgo(ms: number) {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return 'agora'
  if (m < 60) return `há ${m} min`
  return `há ${Math.floor(m / 60)} h`
}
