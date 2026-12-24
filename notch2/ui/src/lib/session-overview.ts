// Agentes de relance: o resumo das sessões do Claude ("1 precisa de você · 2 trabalhando · 1 terminou") e uma linha por sessão.
// Só leitura de dados que o notch já tem (sessões, pedidos abertos, contexto dos agentes): nada novo vem do host
import type { ClaudeSessionOrigin } from './integration'
import type { SessionAgents } from './agents'
import type { ClaudeSession, PermissionRequest, SessionState } from './claude'

/** Cor de cada estado da sessão (a bolinha do cartão, as bolinhas de troca e o resumo da tela Agentes) */
export const STATE_COLOR: Record<SessionState, string> = { working: '#F5A524', waiting: '#38BDF8', done: '#34D399' }

export type SessionNeed = 'needs' | 'working' | 'done'

export interface SessionRow {
  id: string
  project: string
  topic: string
  origin: ClaudeSessionOrigin
  need: SessionNeed
  /** % do contexto usado; null quando o hook não soube dizer */
  context: number | null
  /** o que a sessão está fazendo (uma linha) */
  line: string
}

export interface SessionOverview {
  needs: number
  working: number
  done: number
  rows: SessionRow[]
}

/** Estado de cor de cada necessidade (a "precisa de você" usa o azul de `waiting`) */
export const NEED_STATE: Record<SessionNeed, SessionState> = { needs: 'waiting', working: 'working', done: 'done' }

const ORDER: Record<SessionNeed, number> = { needs: 0, working: 1, done: 2 }

/**
 * "Precisa de você" = sessão com pedido aberto OU esperando resposta. Ordem: precisa, trabalhando, terminou (dentro de cada grupo, a ordem que veio).
 * Pedido de uma sessão que o notch não conhece (raro) também vira linha, como o cartão do Claude faz
 */
export function sessionOverview(sessions: ClaudeSession[], requests: PermissionRequest[], groups: SessionAgents[]): SessionOverview {
  const contextOf = (id: string) => groups.find((g) => g.sessionId === id)?.info?.context ?? null
  const requestOf = (id: string) => requests.find((r) => r.sessionId === id)
  const rows: SessionRow[] = sessions.map((s) => {
    const request = requestOf(s.id)
    const need: SessionNeed = request || s.state === 'waiting' ? 'needs' : s.state === 'working' ? 'working' : 'done'
    const line = need === 'needs' ? request?.title || s.message || 'Esperando sua resposta' : need === 'working' ? s.activity?.text || 'Trabalhando…' : s.summary || 'Resposta pronta.'
    return { id: s.id, project: s.project, topic: s.topic, origin: s.origin, need, context: contextOf(s.id), line }
  })
  const known = new Set(sessions.map((s) => s.id))
  for (const r of requests) {
    if (known.has(r.sessionId)) continue
    known.add(r.sessionId)
    rows.push({ id: r.sessionId, project: r.project, topic: r.topic, origin: r.origin, need: 'needs', context: contextOf(r.sessionId), line: r.title || 'Esperando sua resposta' })
  }
  // sort estável: o que veio primeiro fica primeiro dentro do mesmo grupo
  rows.sort((a, b) => ORDER[a.need] - ORDER[b.need])
  const count = (need: SessionNeed) => rows.filter((r) => r.need === need).length
  return { needs: count('needs'), working: count('working'), done: count('done'), rows }
}

/** Cada parte do resumo, na ordem e sem as de contagem zero: "1 precisa de você", "2 trabalhando", "2 terminaram" */
export function overviewParts(o: Pick<SessionOverview, 'needs' | 'working' | 'done'>): { need: SessionNeed; count: number; text: string }[] {
  const parts: { need: SessionNeed; count: number; text: string }[] = []
  if (o.needs) parts.push({ need: 'needs', count: o.needs, text: `${o.needs} ${o.needs === 1 ? 'precisa' : 'precisam'} de você` })
  if (o.working) parts.push({ need: 'working', count: o.working, text: `${o.working} trabalhando` })
  if (o.done) parts.push({ need: 'done', count: o.done, text: `${o.done} ${o.done === 1 ? 'terminou' : 'terminaram'}` })
  return parts
}

/** O resumo inteiro numa frase ("1 precisa de você · 2 trabalhando"); vazio quando não há sessão */
export const overviewText = (o: Pick<SessionOverview, 'needs' | 'working' | 'done'>): string => overviewParts(o).map((p) => p.text).join(' · ')

/** Quantas bolinhas de troca de sessão cabem no cartão antes do "+N" */
export const MAX_SESSION_DOTS = 8

/**
 * Bolinhas do cartão do Claude: até 8; se a escolhida está além da 8ª ela toma o lugar da última (nunca fica sem bolinha).
 * `more` = quantas sessões ficaram sem bolinha; `next` = a primeira sessão escondida depois da escolhida (o "+N" leva a ela)
 */
export function sessionDots<T extends { id: string }>(list: T[], currentId: string, max = MAX_SESSION_DOTS): { shown: T[]; more: number; next: T | null } {
  if (list.length <= max) return { shown: list, more: 0, next: null }
  const at = list.findIndex((s) => s.id === currentId)
  const shown = list.slice(0, max)
  if (at >= max) shown[max - 1] = list[at]
  const ids = new Set(shown.map((s) => s.id))
  const hidden = list.filter((s) => !ids.has(s.id))
  const next = hidden.find((s) => list.indexOf(s) > at) ?? hidden[0] ?? null
  return { shown, more: hidden.length, next }
}

/** A sessão escolhida, guardada por id: sem escolha (ou se a escolhida sumiu) vale a primeira, que acompanha a ordem da lista */
export function pickSession<T extends { id: string }>(list: T[], selectedId: string | null): T {
  return list.find((s) => s.id === selectedId) ?? list[0]
}
