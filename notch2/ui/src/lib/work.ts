// Aba Trabalho: tickets do trabalho (branches do workspace e fixados) com a fase do build, o container, links e o status.
// O host roda um adaptador configurado só na máquina e manda a mensagem work (em inglês); aqui ficam os tipos e as funções puras.
// Puro (sem React): roda no node --test.

export type WorkPhase = 'running' | 'ok' | 'failed' | 'error' | 'none' // andamento | ok | falha | erro | nenhum
export type WorkContainer = 'up' | 'down' | 'offNetwork' | 'none' // no_ar | fora | fora_da_rede | nenhum
export type WorkMark = 'EM_HOMOLOGACAO' | 'CONCLUIDO'
export type WorkPause = 'game' | 'fullscreen' | 'locked' | 'offline'
export type WorkActionError = 'busy' | 'refused' | 'conflict' | 'login' | 'timeout' | 'failed'

export interface WorkLink {
  label: string
  url: string
}

export interface WorkItem {
  id: string
  title: string | null
  status: string | null
  phase: WorkPhase
  phaseText: string
  container: WorkContainer
  done: boolean
  links: WorkLink[]
  marks: WorkMark[]
  /** repositórios do workspace com esta branch (0 = só fixado) */
  repos: number
  pinned: boolean
  /** ISO da última consulta que deu certo */
  checkedAt: string | null
  /** a última consulta falhou (os dados são os de antes) */
  error: 'timeout' | 'adapter' | null
}

export interface WorkAction {
  id: string
  status: WorkMark
  state: 'running' | 'ok' | 'error'
  previous: string | null
  error: WorkActionError | null
  /** ISO */
  at: string
}

export interface WorkState {
  configured: boolean
  items: WorkItem[]
  /** id em consulta agora */
  checking: string | null
  updatedAt: string | null
  paused: WorkPause | null
  error: { code: 'login' | 'config'; message: string; help: string | null } | null
  canMark: boolean
  action: WorkAction | null
}

export const WORK_MARKS: WorkMark[] = ['EM_HOMOLOGACAO', 'CONCLUIDO']
const PHASES: WorkPhase[] = ['running', 'ok', 'failed', 'error', 'none']
const CONTAINERS: WorkContainer[] = ['up', 'down', 'offNetwork', 'none']
const PAUSES: WorkPause[] = ['game', 'fullscreen', 'locked', 'offline']
const ACTION_ERRORS: WorkActionError[] = ['busy', 'refused', 'conflict', 'login', 'timeout', 'failed']

/** Antes da primeira mensagem do host */
export const EMPTY_WORK: WorkState = { configured: false, items: [], checking: null, updatedAt: null, paused: null, error: null, canMark: false, action: null }

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback)
const isWorkMark = (v: unknown): v is WorkMark => typeof v === 'string' && (WORK_MARKS as string[]).includes(v)

function parseItem(raw: unknown): WorkItem | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = str(r.id)
  if (!id) return null
  const links = Array.isArray(r.links)
    ? r.links.flatMap((l: unknown) => {
        const o = (l ?? {}) as Record<string, unknown>
        const url = str(o.url)
        return url && /^https?:\/\//i.test(url) ? [{ label: str(o.label) || 'Link', url }] : []
      })
    : []
  return {
    id,
    title: str(r.title),
    status: str(r.status),
    phase: oneOf(r.phase, PHASES, 'none'),
    phaseText: str(r.phaseText) ?? '',
    container: oneOf(r.container, CONTAINERS, 'none'),
    done: r.done === true,
    links,
    marks: Array.isArray(r.marks) ? r.marks.filter(isWorkMark) : [],
    repos: typeof r.repos === 'number' && Number.isFinite(r.repos) ? Math.max(0, Math.round(r.repos)) : 0,
    pinned: r.pinned === true,
    checkedAt: str(r.checkedAt),
    error: r.error === 'timeout' || r.error === 'adapter' ? r.error : null,
  }
}

function parseAction(raw: unknown): WorkAction | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = str(r.id)
  if (!id || !isWorkMark(r.status)) return null
  const state = r.state === 'running' || r.state === 'ok' || r.state === 'error' ? r.state : 'error'
  return {
    id,
    status: r.status,
    state,
    previous: str(r.previous),
    error: typeof r.error === 'string' && (ACTION_ERRORS as string[]).includes(r.error) ? (r.error as WorkActionError) : state === 'error' ? 'failed' : null,
    at: str(r.at) ?? '',
  }
}

/** Mensagem work do host -> estado (defensivo: listas sempre arrays, valor desconhecido vira o padrão) */
export function parseWorkMessage(raw: unknown): WorkState {
  if (!raw || typeof raw !== 'object') return EMPTY_WORK
  const r = raw as Record<string, unknown>
  const err = (r.error ?? null) as Record<string, unknown> | null
  return {
    configured: r.configured === true,
    items: Array.isArray(r.items) ? r.items.map(parseItem).filter((x): x is WorkItem => x !== null) : [],
    checking: str(r.checking),
    updatedAt: str(r.updatedAt),
    paused: typeof r.paused === 'string' && (PAUSES as string[]).includes(r.paused) ? (r.paused as WorkPause) : null,
    error:
      err && typeof err === 'object' && (err.code === 'login' || err.code === 'config')
        ? { code: err.code, message: str(err.message) ?? '', help: str(err.help) }
        : null,
    canMark: r.canMark === true,
    action: parseAction(r.action),
  }
}

/** Fim de build: tickets que estavam rodando e passaram para pronto, falhou ou erro (o primeiro estado só serve de referência) */
export function finishedItems(prev: WorkItem[], next: WorkItem[]): WorkItem[] {
  const before = new Map(prev.map((i) => [i.id, i.phase]))
  return next.filter((i) => before.get(i.id) === 'running' && (i.phase === 'ok' || i.phase === 'failed' || i.phase === 'error'))
}

/** Botões de status da linha: só com canMark, os que o adaptador oferece e diferentes do status já conhecido */
export function markOptions(item: WorkItem, canMark: boolean): WorkMark[] {
  if (!canMark) return []
  return item.marks.filter((m) => m !== item.status)
}

const PHASE_LABEL: Record<WorkPhase, string> = { running: 'rodando', ok: 'pronto', failed: 'falhou', error: 'erro', none: 'sem build' }
const CONTAINER_LABEL: Record<WorkContainer, string> = { up: 'no ar', down: 'fora do ar', offNetwork: 'fora da rede', none: '' }
const STATUS_LABEL: Record<string, string> = { A_FAZER: 'A fazer', EM_ANDAMENTO: 'Em andamento', EM_HOMOLOGACAO: 'Em homologação', CONCLUIDO: 'Concluído' }
const PAUSE_LABEL: Record<WorkPause, string> = { game: 'pausado no Modo Jogo', fullscreen: 'pausado com tela cheia', locked: 'pausado com a tela bloqueada', offline: 'pausado sem rede' }
const ACTION_ERROR_LABEL: Record<WorkActionError, string> = {
  busy: 'Outra ação está rodando: espere terminar',
  refused: 'Ação não permitida para este ticket',
  conflict: 'Alguém salvou no meio: tente de novo',
  login: 'Sem login no serviço do trabalho',
  timeout: 'O serviço não respondeu a tempo',
  failed: 'Não deu para marcar',
}

export const phaseLabel = (p: WorkPhase): string => PHASE_LABEL[p] ?? PHASE_LABEL.none
/** '' com container 'none' (o chip some) */
export const containerLabel = (c: WorkContainer): string => CONTAINER_LABEL[c] ?? ''
/** Status conhecido em português; outro valor aparece cru */
export const statusLabel = (s: string): string => STATUS_LABEL[s] ?? s
export const pauseLabel = (p: WorkPause): string => PAUSE_LABEL[p] ?? 'pausado'
export const actionErrorLabel = (e: WorkActionError): string => ACTION_ERROR_LABEL[e] ?? ACTION_ERROR_LABEL.failed
/** Botão de status (curto) */
export const markButtonLabel = (m: WorkMark): string => (m === 'EM_HOMOLOGACAO' ? 'Homologação' : 'Concluído')

/** "no workspace · 2 repos" ou "fixado" */
export function whereLabel(item: WorkItem): string {
  if (item.repos > 0) return `no workspace · ${item.repos} ${item.repos === 1 ? 'repo' : 'repos'}`
  return item.pinned ? 'fixado' : ''
}

/** "atualizado agora", "atualizado há 2 min", "atualizado há 1 h" */
export function updatedLabel(iso: string | null, now: number): string {
  if (!iso) return 'ainda sem leitura'
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return 'ainda sem leitura'
  const min = Math.floor(Math.max(0, now - at) / 60_000)
  if (min < 1) return 'atualizado agora'
  if (min < 60) return `atualizado há ${min} min`
  return `atualizado há ${Math.floor(min / 60)} h`
}

/** Algum build rodando (ponto âmbar no rótulo da aba) */
export const anyRunning = (s: WorkState): boolean => s.items.some((i) => i.phase === 'running')
