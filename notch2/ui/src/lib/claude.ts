import type { Mood } from './moods'
import type { NekoSettings } from './settings'
import { isMoodOn } from './neko-style'
import type { ClaudeSessionOrigin } from './integration'
import { originFromRaw } from './claude-origin'

// Formato dos arquivos do hook (chaves em português, compatível com o notch v0.6): src/contracts/files.ts
import type { RawActivity, RawLimit, RawRequest, RawSession } from '../contracts/files'
export type { RawLimit, RawRequest, RawSession }

export interface Question {
  text: string
  header: string
  multi: boolean
  options: { label: string; description: string }[]
}

/** Respostas do AskUserQuestion: texto da pergunta -> rótulo escolhido (múltipla: rótulos separados por ", ") */
export type QuestionAnswers = Record<string, string>

// Limite de uso atingido (claude-limite.json, gravado pelo hook no StopFailure com rate_limit): RawLimit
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
  /** o turno acabou por erro da API (StopFailure, como o limite de uso); some quando a sessão volta a trabalhar */
  failed?: boolean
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
  /** ExitPlanMode: o plano em markdown (`text` vazio = o texto não chegou, ex.: no espelho do celular); `cut` = passou de 20.000 caracteres; `approvable` = aprovar pelo notch funciona nesta origem e o plano veio inteiro */
  plan?: { text: string; cut: boolean; approvable: boolean }
  /** o hook aceita motivo ao negar e texto livre nas perguntas (hook novo, formato 2). Sem isso o texto se perderia calado: a interface não oferece campo */
  writable: boolean
  /** conferido pelo hook no comando inteiro: o motivo ("pode perder trabalho do git") quando parece perigoso (cartão vermelho, permitir só segurando);
   *  null = conferido e normal; ausente = não conferido (hook antigo, pedido do Desktop, celular antigo) */
  danger?: string | null
  /** regras (em texto) que o botão "Sempre" grava só para esta sessão; vazio ou ausente = sem botão. Só com o hook novo (formato 2) */
  always?: string[]
  /** `target` não mostra tudo (comando cortado): "Comando cortado · ver inteiro" abre o painel, onde está `fullTarget` */
  cut?: boolean
  /** o texto inteiro do pedido cortado (até 4000 caracteres, com as quebras de linha); só no notch do PC */
  fullTarget?: string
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
      failed: Boolean(s.erro),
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

// Perigo, "Sempre" e comando cortado (hook de CC3). Perigo malformado (não é objeto) vale como perigoso: na dúvida o cartão fica vermelho
function dangerFields(r: RawRequest): Pick<PermissionRequest, 'danger' | 'always' | 'cut' | 'fullTarget'> {
  const out: Pick<PermissionRequest, 'danger' | 'always' | 'cut' | 'fullTarget'> = {}
  if (r.perigo === null) out.danger = null
  else if (r.perigo !== undefined) out.danger = (typeof r.perigo === 'object' && typeof r.perigo.motivo === 'string' && cleanText(r.perigo.motivo)) || 'parece perigoso'
  if (r.formato === 2 && Array.isArray(r.sempre)) {
    const rules = r.sempre.filter((x): x is string => typeof x === 'string').map(cleanText).filter(Boolean).slice(0, 4)
    if (rules.length) out.always = rules
  }
  if (r.alvoCortado === true) {
    out.cut = true
    if (typeof r.alvoInteiro === 'string' && r.alvoInteiro) out.fullTarget = r.alvoInteiro
  }
  return out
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
      plan: r.tipo === 'plano' ? { text: typeof r.plano?.texto === 'string' ? r.plano.texto : '', cut: r.plano?.cortado === true, approvable: r.plano?.aprovar === true } : undefined,
      writable: r.formato === 2,
      ...dangerFields(r),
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

// Quanto durou o último trabalho que terminou e ainda deixa o Neko Feliz (do pedido ao fim, ms); 0 se não há ou falta o horário de início.
// A mesma regra do humor "done": sessão pronta há menos de DONE_MOOD_MS. O Neko faz o pulinho duplo nos trabalhos longos
export function finishedWorkMs(sessions: ClaudeSession[], now = Date.now()): number {
  let last: ClaudeSession | null = null
  for (const s of sessions) {
    if (s.state !== 'done' || now - (s.finishedAt ?? s.updatedAt) >= DONE_MOOD_MS) continue
    if (!last || (s.finishedAt ?? s.updatedAt) > (last.finishedAt ?? last.updatedAt)) last = s
  }
  return last?.startedAt && last.finishedAt ? Math.max(0, last.finishedAt - last.startedAt) : 0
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
