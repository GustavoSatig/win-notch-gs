import { cleanText, type RawSession } from './claude'
import { originFromRaw } from './claude-origin'
import type { ClaudeSessionOrigin } from './integration'

// Fila de prompts: anotados no notch, usados quando o Claude termina (o host guarda em fila.json no LOCALAPPDATA)
export interface QueueItem {
  id: string
  text: string
  /** sessão de destino do Claude Code; vazio = qualquer sessão */
  session: string
}

/** Sessão que pode receber itens da fila (todas que o host conhece, não só as visíveis na aba Agora) */
export interface QueueTarget {
  id: string
  /** título da conversa ou, sem ele, o projeto */
  label: string
  project: string
  origin: ClaudeSessionOrigin
  working: boolean
}

/** Item mandado sozinho pelo hook Stop (aviso "Fila → sessão") */
export interface QueueSent {
  id: string
  session: string
  text: string
}

// Sessões para o seletor de destino: trabalhando primeiro, depois as mais recentes
export function queueTargets(sessions: RawSession[]): QueueTarget[] {
  return [...sessions]
    .sort((a, b) => Number(b.estado !== 'pronto') - Number(a.estado !== 'pronto') || Date.parse(b.atualizado) - Date.parse(a.atualizado))
    .map((s) => ({ id: s.id, label: cleanText(s.titulo) || s.projeto || 'Claude Code', project: s.projeto || 'Claude Code', origin: originFromRaw(s.origem, s.entrada), working: s.estado !== 'pronto' }))
}

/** Lista de itens como veio do host (ou do espelho do celular): só id e texto em string valem; sessão ausente ou fora do formato vira vazio. Lista que não é lista = vazia */
export function parseQueueItems(raw: unknown): QueueItem[] {
  if (!Array.isArray(raw)) return []
  const items: QueueItem[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const { id, text, session } = entry as Record<string, unknown>
    if (typeof id !== 'string' || typeof text !== 'string') continue
    items.push({ id, text, session: typeof session === 'string' ? session : '' })
  }
  return items
}

/** A ponte corta o texto da fila neste tamanho (phone/mirror.js): o celular compara o que anotou com isto */
export const QUEUE_MIRROR_TEXT_MAX = 1000

/** Quantos itens da fila têm este texto, do jeito que ele volta no espelho (o host tira os espaços das pontas e a ponte corta em 1000). O celular só limpa o campo quando este número sobe */
export function countWithText(items: QueueItem[], text: string): number {
  const wanted = text.replace(/\r\n?/g, '\n').trim().slice(0, QUEUE_MIRROR_TEXT_MAX)
  if (!wanted) return 0
  return items.filter((item) => item.text === wanted).length
}

// Próximo item para uma sessão que terminou: o primeiro dela ou de "qualquer sessão"
export function nextForSession(items: QueueItem[], sessionId: string) {
  return items.find((item) => !item.session || item.session === sessionId)
}

export const ANY_SESSION_LABEL = 'Qualquer sessão'

// Nome curto do destino de um item (vazio ou sessão fechada = qualquer sessão)
export function targetLabel(targets: QueueTarget[], session: string) {
  if (!session) return ANY_SESSION_LABEL
  return targets.find((t) => t.id === session)?.label ?? ANY_SESSION_LABEL
}

/** Seção da aba Fila: uma por sessão aberta e uma de "qualquer sessão" (id vazio), por último */
export interface QueueSection {
  id: string
  label: string
  detail: string
  working: boolean
  items: QueueItem[]
}

// Agrupa a fila por destino, na ordem da fila dentro de cada seção. Item de sessão que fechou cai em "qualquer"
// Com uma sessão aberta só, "qualquer" vale para ela (o host oferece esses itens quando ela termina)
export function groupQueue(items: QueueItem[], targets: QueueTarget[]): QueueSection[] {
  const known = new Set(targets.map((t) => t.id))
  const only = targets.length === 1 ? targets[0] : undefined
  const sections: QueueSection[] = targets.map((t) => ({ id: t.id, label: t.label, detail: t.project, working: t.working, items: [] }))
  const any: QueueSection = { id: '', label: ANY_SESSION_LABEL, detail: only ? `vale para ${only.label} (única aberta)` : 'Copiar e ir quando terminar', working: false, items: [] }
  for (const item of items) {
    const section = known.has(item.session) ? sections.find((s) => s.id === item.session) : undefined
    ;(section ?? any).items.push(item)
  }
  return [...sections, any]
}