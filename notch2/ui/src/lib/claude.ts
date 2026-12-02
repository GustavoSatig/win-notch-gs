import type { Mood } from './moods'

// Formato gravado pelo notch\claude\hook.js (chaves em português, compatível com o notch v0.6)
export interface RawSession {
  id: string
  estado: 'trabalhando' | 'esperando' | 'pronto'
  projeto: string
  cwd?: string
  mensagem?: string
  resumo?: string
  prompt?: string
  inicio?: string | null
  fim?: string | null
  atualizado: string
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
  ferramenta: string
  titulo: string
  alvo: string
  tipo: string
  diff?: { removido: string[]; adicionado: string[] }
  criado: string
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
  tool: string
  title: string
  target: string
  kind: string
  diff?: Diff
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

export function parseSessions(raw: RawSession[], now = Date.now()): ClaudeSession[] {
  return raw
    .map((s): ClaudeSession => ({
      id: s.id,
      project: s.projeto || 'Claude Code',
      state: STATE[s.estado] ?? 'done',
      message: s.mensagem ?? '',
      summary: s.resumo ?? '',
      prompt: s.prompt ?? '',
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

export function parseRequests(raw: RawRequest[]): PermissionRequest[] {
  return raw
    .map((r) => ({
      id: r.id,
      sessionId: r.sessao,
      project: r.projeto || 'Claude Code',
      tool: r.ferramenta,
      title: r.titulo,
      target: r.alvo,
      kind: r.tipo,
      diff: diff(r.diff),
      createdAt: time(r.criado) ?? 0,
    }))
    .sort((a, b) => a.createdAt - b.createdAt)
}

// Humor do mascote a partir das sessões (pedido de permissão > trabalhando > acabou de terminar > parado)
export function moodFor(sessions: ClaudeSession[], requests: PermissionRequest[], now = Date.now()): Mood {
  if (requests.length || sessions.some((s) => s.state === 'waiting')) return 'waiting'
  if (sessions.some((s) => s.state === 'working')) return 'working'
  if (sessions.some((s) => s.state === 'done' && now - (s.finishedAt ?? s.updatedAt) < DONE_MOOD_MS)) return 'done'
  const hour = new Date(now).getHours()
  return hour < 6 ? 'sleepy' : 'idle'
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
