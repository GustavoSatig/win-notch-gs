// Tela "Docker" da aba Note, como o host manda (só com a tela aberta). Textos do docker vêm em inglês: traduzidos aqui

export type ContainerAction = 'start' | 'stop' | 'restart'

export interface DockerContainer {
  id: string
  name: string
  image: string
  /** running | exited | created | paused | restarting | dead | removing */
  state: string
  /** "Up 3 hours", "Exited (0) 2 days ago" */
  status: string
  /** "0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp" */
  ports: string
  /** "2 weeks ago" */
  created: string
  /** projeto do compose (rótulo com.docker.compose.project); null = container avulso */
  project: string | null
}

export interface DockerImage {
  id: string
  repository: string
  tag: string
  size: string
  created: string
}

export interface DockerState {
  installed: boolean
  /** engine respondeu */
  running: boolean
  /** docker não respondeu no tempo (engine iniciando) */
  timedOut: boolean
  error: string | null
  /** primeira leitura ainda não voltou */
  loading: boolean
  version: string | null
  /** Docker Desktop instalado (botão para abrir) */
  desktop: boolean
  containers: DockerContainer[]
  images: DockerImage[]
  /** ids com ação em andamento */
  busy: string[]
}

const UNITS: Record<string, [string, string]> = {
  second: ['segundo', 'segundos'],
  minute: ['minuto', 'minutos'],
  hour: ['hora', 'horas'],
  day: ['dia', 'dias'],
  week: ['semana', 'semanas'],
  month: ['mês', 'meses'],
  year: ['ano', 'anos'],
}

// "3 hours" -> "3 horas"; "About a minute" -> "1 minuto"; "Less than a second" -> "menos de 1 segundo"
export function translateDuration(text: string) {
  const t = text.trim()
  if (/^less than a second$/i.test(t)) return 'menos de 1 segundo'
  const about = t.match(/^(?:about )?an? (second|minute|hour|day|week|month|year)$/i)
  if (about) return `1 ${UNITS[about[1].toLowerCase()][0]}`
  const m = t.match(/^(\d+) (second|minute|hour|day|week|month|year)s?$/i)
  if (m) {
    const n = Number(m[1])
    const [one, many] = UNITS[m[2].toLowerCase()]
    return `${n} ${n === 1 ? one : many}`
  }
  return t
}

// "2 weeks ago" -> "há 2 semanas"
export function translateAgo(text: string) {
  const m = text.trim().match(/^(.*) ago$/i)
  return m ? `há ${translateDuration(m[1])}` : text
}

// Status do container em português: "rodando há 3 horas · saudável", "parou há 2 dias (código 0)"
export function formatStatus(c: DockerContainer) {
  const s = c.status.trim()
  const health = /\(healthy\)/i.test(s) ? ' · saudável' : /\(unhealthy\)/i.test(s) ? ' · com problema' : /\(health: starting\)/i.test(s) ? ' · iniciando' : ''
  if (c.state === 'paused' || /\(paused\)/i.test(s)) return 'pausado'
  const up = s.match(/^Up (.+?)(?: \(.*\))?$/i)
  if (up) return `rodando há ${translateDuration(up[1])}${health}`
  const exited = s.match(/^Exited \((-?\d+)\) (.+)$/i)
  if (exited) return `parou ${translateAgo(exited[2])}${exited[1] === '0' ? '' : ` (código ${exited[1]})`}`
  if (/^Restarting/i.test(s)) return 'reiniciando'
  if (/^Created/i.test(s) || c.state === 'created') return 'criado, nunca rodou'
  if (/^Removal/i.test(s) || c.state === 'removing') return 'removendo'
  if (c.state === 'dead') return 'com erro (dead)'
  return s || c.state
}

// Portas publicadas: "5432→5432" (sem repetir IPv4/IPv6); portas só expostas ficam de fora
export function formatPorts(ports: string, max = 3) {
  const seen: string[] = []
  for (const part of ports.split(',')) {
    const m = part.trim().match(/:(\d+(?:-\d+)?)->(\d+(?:-\d+)?)\/(tcp|udp|sctp)/)
    if (!m) continue
    const label = `${m[1]}→${m[2]}${m[3] === 'tcp' ? '' : `/${m[3]}`}`
    if (!seen.includes(label)) seen.push(label)
  }
  if (seen.length <= max) return seen.join(', ')
  return `${seen.slice(0, max).join(', ')} +${seen.length - max}`
}

// Portas de web conhecidas, na ordem de preferência (443 abre em https)
const WEB_PORTS = [80, 443, 3000, 5173, 8080, 4200, 8000]

// URL do container no navegador: http://localhost:<porta do host> pela primeira porta TCP publicada,
// preferindo as de web conhecidas (pela porta do host ou a interna); null sem porta publicada no host
export function containerUrl(ports: string): string | null {
  const tcp: { host: number; inner: number }[] = []
  for (const part of ports.split(',')) {
    const m = part.trim().match(/:(\d+)(?:-\d+)?->(\d+)(?:-\d+)?\/(tcp|udp|sctp)$/)
    if (!m || m[3] !== 'tcp') continue
    const host = Number(m[1])
    if (host >= 1 && host <= 65535) tcp.push({ host, inner: Number(m[2]) })
  }
  if (!tcp.length) return null
  const rank = (p: { host: number; inner: number }) => Math.min(...[p.host, p.inner].map((n) => (WEB_PORTS.includes(n) ? WEB_PORTS.indexOf(n) : WEB_PORTS.length)))
  const best = tcp.reduce((a, b) => (rank(b) < rank(a) ? b : a))
  const https = best.host === 443 || best.inner === 443
  return `${https ? 'https' : 'http'}://localhost:${best.host}`
}

// Cor do estado: verde rodando, âmbar pausado/reiniciando, vermelho com erro, cinza parado
export function stateColor(state: string) {
  if (state === 'running') return '#34D399'
  if (state === 'paused' || state === 'restarting') return '#FBBF24'
  if (state === 'dead') return '#F87171'
  return 'rgb(255 255 255 / 0.3)'
}

// Rodando primeiro, depois pelo nome
export const sortContainers = (list: DockerContainer[]) =>
  [...list].sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || a.name.localeCompare(b.name))

export interface ProjectGroup {
  /** nome do projeto do compose; null = containers avulsos */
  project: string | null
  containers: DockerContainer[]
  running: number
}

// Um grupo por projeto do compose (com algum rodando primeiro, depois pelo nome); os avulsos ficam no fim
export function groupByProject(list: DockerContainer[]): ProjectGroup[] {
  const byName = new Map<string | null, DockerContainer[]>()
  for (const c of list) {
    const key = c.project || null
    byName.set(key, [...(byName.get(key) ?? []), c])
  }
  const groups = [...byName].map(([project, containers]) => ({ project, containers: sortContainers(containers), running: containers.filter((c) => c.state === 'running').length }))
  return groups.sort((a, b) => Number(a.project === null) - Number(b.project === null) || Number(b.running > 0) - Number(a.running > 0) || (a.project ?? '').localeCompare(b.project ?? ''))
}

const PROJECT_ACTION_STATES: Record<ContainerAction, string[]> = {
  start: ['exited', 'created'],
  stop: ['running', 'restarting', 'paused'],
  restart: ['running', 'restarting'],
}

// Containers do grupo que a ação atinge (o mesmo critério do host): iniciar = parados; parar = os de pé; reiniciar = os rodando
export const projectTargets = (group: ProjectGroup, action: ContainerAction) => group.containers.filter((c) => PROJECT_ACTION_STATES[action].includes(c.state))

// Nome curto dentro do grupo: "lectio-db-1" no projeto "lectio" vira "db-1"
export function shortName(name: string, project: string | null) {
  if (!project || name.length <= project.length + 1 || !name.startsWith(project)) return name
  const separator = name[project.length]
  return separator === '-' || separator === '_' ? name.slice(project.length + 1) : name
}
