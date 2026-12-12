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
export interface RunningItem {
  id: string
  name: string
  windows: number
  /** o pedido de fechar já foi mandado e o app ainda está aberto (talvez perguntando "Salvar?" no PC) */
  closing: boolean
  /** passou o tempo de espera: o "Forçar" aparece */
  canForce: boolean
}
export interface RunningData {
  apps: RunningItem[]
  problem: ListProblem | null
}

const PROBLEMS: readonly string[] = ['fechado', 'desligada', 'sem-resposta', 'host', 'jogo', 'modulo']
const ID_RE = /^[0-9a-f]{12}$/
const NAME_MAX = 60
const APPS_MAX = 500
const PINNED_MAX = 24
const RUNNING_MAX = 40

const problemOf = (value: unknown): ListProblem | null => (typeof value === 'string' && PROBLEMS.includes(value) ? (value as ListProblem) : null)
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
    const windows = typeof a.windows === 'number' && Number.isInteger(a.windows) && a.windows >= 1 && a.windows <= 999 ? a.windows : 1
    apps.push({ id: a.id, name, windows, closing: a.closing === true, canForce: a.closing === true && a.canForce === true })
  }
  return { apps, problem: problemOf(r.problem) }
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

/** Confirmação de fechar: o app pode perguntar "Salvar?" no PC */
export const closeConfirmText = (name: string): string => `Fechar ${name}? Se houver algo sem salvar, o app pode perguntar no PC.`
/** Confirmação de forçar: perde o que não foi salvo */
export const forceConfirmText = (name: string): string => `Forçar o fim de ${name}? O que não foi salvo se perde.`
