// Lógica pura de "Apps" na PWA (testada em tools/testes/phone.test.mjs): lista do Iniciar (GET /api/apps), apps abertos (GET /api/running),
// busca sem acento e os textos das confirmações. O celular só escolhe um id que a ponte devolveu (12 hex); nome e caminho nunca vão de volta.

/** Por que a lista não veio: fechado/desligada/sem-resposta/host como no estado do PC; jogo = Modo Jogo; modulo = módulo Apps desligado no PC */
export type ListProblem = 'fechado' | 'desligada' | 'sem-resposta' | 'host' | 'jogo' | 'modulo'
export interface AppItem {
  id: string
  name: string
}
export interface AppsData {
  /** ids dos fixados (na ordem do Iniciar), todos presentes em `apps` */
  pinned: string[]
  apps: AppItem[]
  problem: ListProblem | null
}
/** Onde o app está: com janela, só na bandeja ou em segundo plano (sem janela nem ícone) */
export type RunningWhere = 'window' | 'tray' | 'background'
/** Estado de um pedido de fechar: pedido há pouco, continua aberto, sem permissão (roda como administrador) ou abriu de novo sozinho */
export type RunningState = 'closing' | 'stillOpen' | 'denied' | 'reopened'
export interface RunningItem {
  id: string
  name: string
  /** janelas abertas (0 = só bandeja ou segundo plano) */
  windows: number
  /** o pedido de fechar já foi mandado e o app ainda está aberto (talvez perguntando "Salvar?" no PC) */
  closing: boolean
  /** passou o tempo de espera: o "Fechar de vez" aparece (nunca em app que só fecha pelo menu dele) */
  canForce: boolean
  where: RunningWhere
  /** processos do app (o grupo todo: janelas, bandeja e auxiliares) */
  processes: number
  /** memória em MB, ou null quando o host não mandou */
  ramMb: number | null
  state: RunningState | null
  /** só "Fechar": matar não é o jeito certo (ex.: Docker Desktop) */
  closeOnly: boolean
}
export interface RunningData {
  apps: RunningItem[]
  /** quantos apps ficaram de fora por proteção (notch, Windows, terminais, editores, anti-cheat) */
  hidden: number
  problem: ListProblem | null
}

const PROBLEMS: readonly string[] = ['fechado', 'desligada', 'sem-resposta', 'host', 'jogo', 'modulo']
const ID_RE = /^[0-9a-f]{12}$/
const NAME_MAX = 60
const APPS_MAX = 500
const PINNED_MAX = 24
const RUNNING_MAX = 80
const WHERE: readonly string[] = ['window', 'tray', 'background']
const STATES: readonly string[] = ['closing', 'stillOpen', 'denied', 'reopened']

const problemOf = (value: unknown): ListProblem | null => (typeof value === 'string' && PROBLEMS.includes(value) ? (value as ListProblem) : null)
/** Só número inteiro dentro da faixa (o PowerShell 5.1 pode mandar `{}` no lugar de nulo: objeto nunca vira número) */
const intIn = (value: unknown, min: number, max: number): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null)
const nameOf = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '')

/** Confere o corpo de GET /api/apps (a ponte pode ser de outra versão): id fora do padrão, nome vazio e repetido saem */
export function parseApps(raw: unknown): AppsData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.apps)) return null
  const apps: AppItem[] = []
  const seen = new Set<string>()
  for (const item of r.apps) {
    if (apps.length >= APPS_MAX) break
    if (!item || typeof item !== 'object') continue
    const a = item as Record<string, unknown>
    const name = nameOf(a.name)
    if (typeof a.id !== 'string' || !ID_RE.test(a.id) || !name || seen.has(a.id)) continue
    seen.add(a.id)
    apps.push({ id: a.id, name })
  }
  const pinned = (Array.isArray(r.pinned) ? r.pinned : []).filter((id): id is string => typeof id === 'string' && seen.has(id)).filter((id, i, all) => all.indexOf(id) === i).slice(0, PINNED_MAX)
  return { pinned, apps, problem: problemOf(r.problem) }
}

/** Confere o corpo de GET /api/running */
export function parseRunning(raw: unknown): RunningData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.apps)) return null
  const apps: RunningItem[] = []
  const seen = new Set<string>()
  for (const item of r.apps) {
    if (apps.length >= RUNNING_MAX) break
    if (!item || typeof item !== 'object') continue
    const a = item as Record<string, unknown>
    const name = nameOf(a.name)
    if (typeof a.id !== 'string' || !ID_RE.test(a.id) || !name || seen.has(a.id)) continue
    seen.add(a.id)
    const closeOnly = a.closeOnly === true
    apps.push({
      id: a.id,
      name,
      windows: intIn(a.windows, 0, 999) ?? 1,
      closing: a.closing === true,
      canForce: a.closing === true && a.canForce === true && !closeOnly,
      where: typeof a.where === 'string' && WHERE.includes(a.where) ? (a.where as RunningWhere) : 'background',
      processes: intIn(a.processes, 1, 999) ?? 1,
      ramMb: intIn(a.ramMb, 0, 999999),
      state: typeof a.state === 'string' && STATES.includes(a.state) ? (a.state as RunningState) : null,
      closeOnly,
    })
  }
  return { apps, hidden: intIn(r.hidden, 0, 999) ?? 0, problem: problemOf(r.problem) }
}

/** Texto para comparar na busca: minúsculo e sem acento ("Configurações" casa com "config") */
export function searchKey(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/** Apps cujo nome contém a busca (sem acento nem maiúscula), os que COMEÇAM com ela primeiro, depois a ordem alfabética da lista */
export function filterApps(apps: readonly AppItem[], query: string): AppItem[] {
  const q = searchKey(query)
  if (!q) return [...apps]
  const starts: AppItem[] = []
  const inside: AppItem[] = []
  for (const app of apps) {
    const key = searchKey(app.name)
    if (key.startsWith(q)) starts.push(app)
    else if (key.includes(q)) inside.push(app)
  }
  return [...starts, ...inside]
}

/** Os fixados na ordem do Iniciar */
export function pinnedApps(data: AppsData): AppItem[] {
  const byId = new Map(data.apps.map((a) => [a.id, a]))
  return data.pinned.flatMap((id) => {
    const app = byId.get(id)
    return app ? [app] : []
  })
}

/** O que a pessoa faz a seguir quando a lista não veio */
export const LIST_PROBLEM_TEXT: Record<ListProblem, string> = {
  fechado: 'O notch está fechado no PC. Abra o notch para ver os apps.',
  desligada: 'A API local está desligada. No PC: Ajustes › Sobre › API local (scripts e atalhos).',
  'sem-resposta': 'O notch não respondeu. Veja se o PC está ligado e destravado.',
  host: 'O notch respondeu com erro. Tente de novo.',
  jogo: 'No Modo Jogo não dá para abrir nem fechar apps. Desligue o Modo Jogo primeiro.',
  modulo: 'O módulo Apps está desligado no PC (Ajustes › Módulos).',
}

/** Na tela de abertos o aviso do Modo Jogo é mais largo: também vale com jogo em tela cheia ou anti-cheat aberto */
export const RUNNING_PROBLEM_TEXT: Record<ListProblem, string> = {
  ...LIST_PROBLEM_TEXT,
  jogo: 'Modo Jogo, jogo em tela cheia ou anti-cheat aberto: o notch não mexe em apps agora.',
}

// ---------- tela "Abertos" ----------

/** Confirmação 1 (Fechar): o app pode perguntar "Salvar?" no PC */
export const closeConfirmTitle = (name: string): string => `Fechar ${name}?`
export const CLOSE_CONFIRM_TEXT = 'Pede para o app fechar, como o X da janela. Se tiver algo sem salvar, o app pergunta no PC.'
/** Confirmação 2 (Fechar de vez): encerra o grupo todo e perde o que não foi salvo */
export const killConfirmTitle = (name: string): string => `Fechar ${name} de vez?`
export const killConfirmText = (processes: number): string => `Encerra todos os processos do app (${processes}), inclusive o da bandeja. O que não foi salvo se perde.`
export const CLOSE_ONLY_TEXT = 'Este app só fecha pelo menu dele (Sair).'

/** "23 apps abertos" */
export const runningCountText = (count: number): string => (count === 1 ? '1 app aberto' : `${count} apps abertos`)

/** Rodapé: quantos apps a proteção deixou de fora */
export const hiddenAppsText = (hidden: number): string =>
  `${hidden === 1 ? '1 app protegido não aparece' : `${hidden} apps protegidos não aparecem`} (notch, Windows, terminais, editores, anti-cheat).`

const ramText = (mb: number): string => (mb >= 1024 ? `${(mb / 1024).toFixed(1).replace('.', ',')} GB` : `${mb} MB`)

/** Estado do cartão. Host antigo (sem `state`): "fechando" vira "continua" quando o Forçar já vale */
export function cardState(app: RunningItem): RunningState | null {
  if (app.state) return app.state
  if (!app.closing) return null
  return app.canForce ? 'stillOpen' : 'closing'
}

/** Linha de baixo do cartão: o estado do pedido de fechar ou "2 janelas · 320 MB" / "Na bandeja · 4 processos · 180 MB" */
export function runningLine(app: RunningItem): string {
  const state = cardState(app)
  if (state === 'closing') return 'Fechando… pode estar perguntando no PC'
  if (state === 'stillOpen') return app.where === 'tray' ? 'Continua aberto (foi para a bandeja)' : 'Continua aberto'
  if (state === 'denied') return 'Sem permissão: roda como administrador'
  if (state === 'reopened') return 'Abriu de novo sozinho'
  const parts: string[] = []
  const processes = app.processes === 1 ? '1 processo' : `${app.processes} processos`
  if (app.where === 'window') parts.push(app.windows > 1 ? `${app.windows} janelas` : '1 janela')
  else if (app.where === 'tray') parts.push('Na bandeja', processes)
  else parts.push(processes)
  if (app.ramMb !== null) parts.push(ramText(app.ramMb))
  return parts.join(' · ')
}

/** O que o cartão oferece: esperar ("Fechando…"), Fechar de vez (passou o tempo e o app continua) ou Fechar (inclui o que abriu de novo) */
export function cardAction(app: RunningItem): 'wait' | 'kill' | 'close' {
  const state = cardState(app)
  if (state === 'closing') return 'wait'
  if (app.canForce && !app.closeOnly && (state === 'stillOpen' || state === 'denied')) return 'kill'
  return 'close'
}

export interface RunningGroups {
  window: RunningItem[]
  tray: RunningItem[]
  background: RunningItem[]
}

/** Separa nas três seções mantendo a ordem do host (janela e bandeja de A a Z, segundo plano por memória) */
export function groupRunning(apps: readonly RunningItem[]): RunningGroups {
  const groups: RunningGroups = { window: [], tray: [], background: [] }
  for (const app of apps) groups[app.where].push(app)
  return groups
}

/** Busca por nome, sem acento nem maiúscula; a ordem do host fica como está */
export function filterRunning(apps: readonly RunningItem[], query: string): RunningItem[] {
  const q = searchKey(query)
  if (!q) return [...apps]
  return apps.filter((app) => searchKey(app.name).includes(q))
}

/** Pedido que a tela guarda para dizer "fechou" depois: só id, nome já na tela, etapa e hora */
export interface CloseRequest {
  id: string
  name: string
  step: 'close' | 'kill'
  at: number
}
/** A tela esquece o pedido depois de 2 min */
export const CLOSE_FORGET_MS = 120_000

export type CloseOutcome = { kind: 'pending' } | { kind: 'expired' } | { kind: 'closed'; text: string } | { kind: 'reopened'; text: string }

/** "WhatsApp fechou." / "WhatsApp fechado de vez." */
export const closedText = (name: string, step: 'close' | 'kill'): string => (step === 'kill' ? `${name} fechado de vez.` : `${name} fechou.`)

/**
 * O que a lista nova diz do pedido: o id sumiu = fechou; `reopened` = abriu de novo sozinho; passou de 2 min = esquece.
 * Lista com problema (notch fechado, sem resposta...) vem vazia e não prova nada: o pedido continua esperando.
 */
export function closeOutcome(request: CloseRequest, data: RunningData, now: number): CloseOutcome {
  if (now - request.at > CLOSE_FORGET_MS) return { kind: 'expired' }
  if (data.problem) return { kind: 'pending' }
  const item = data.apps.find((app) => app.id === request.id)
  if (!item) return { kind: 'closed', text: closedText(request.name, request.step) }
  if (item.state === 'reopened') return { kind: 'reopened', text: `${request.name} abriu de novo sozinho.` }
  return { kind: 'pending' }
}
