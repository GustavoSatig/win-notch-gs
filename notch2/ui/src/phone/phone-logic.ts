import { RETRYING_TEXT, STARTING_TEXT } from './link-health'

// Lógica pura da PWA do celular (testada em tools/testes/phone.test.mjs): fragmento de pareamento, textos de erro, pedidos do Claude e push

export type SessionState = 'working' | 'waiting' | 'done'
export interface PhoneSession {
  project: string
  state: SessionState
  title: string
  /** Categoria fixa da ponte ("Editando arquivo", "Rodando comando"...); null = sessão pronta */
  activity: string | null
  /** Quando a atividade começou (ISO); null sem atividade */
  since: string | null
}

/** permission = Permitir/Negar · question = pergunta com opções (AskUserQuestion) · queue = "rodar o próximo da fila?" (Sim/Não) · plan = plano pronto (ExitPlanMode): ler e aprovar é no PC, daqui só "Responder no terminal" */
export type RequestKind = 'permission' | 'question' | 'queue' | 'plan'
export interface PhoneQuestion {
  question: string
  header: string
  multiple: boolean
  options: { label: string; description: string }[]
}
/** Pedido do Claude esperando resposta (a ponte só manda o que o notch também mostra) */
export interface PhoneRequest {
  id: string
  project: string
  conversation: string
  tool: string
  title: string
  target: string
  kind: RequestKind
  questions: PhoneQuestion[]
  origin: string
  createdAt: string
  /** false = notch fechado, Modo Jogo ou o Claude já parou de esperar: só dá para responder no PC */
  answerable: boolean
  /** o hook achou que o comando parece perigoso (o motivo; '' = não): daqui só dá para negar, permitir é só no PC. A ponte recusa Permitir com 400 so-no-pc */
  danger: string
  /** o comando passou do que o cartão mostra: o texto inteiro está no PC */
  cut: boolean
}
export interface PhoneStateData {
  pc: { name: string }
  notch: { alive: boolean }
  /** "Notch inteiro no celular" ligado no PC (a aba Agora vira o notch espelhado) */
  mirror: boolean
  gameMode: boolean
  claude: { sessions: PhoneSession[]; requests: PhoneRequest[] }
}

/** Código do `#parear=<código>` (só o formato da ponte: base64url de 16 a 100 caracteres); outra coisa = null */
export function parsePairHash(hash: string): string | null {
  const match = /^#parear=([A-Za-z0-9_-]{16,100})$/.exec(hash)
  return match ? match[1] : null
}

/** `#pedido` (clique no aviso) ou `#pedido=<id>`: { id } (id vazio = o aviso não diz qual); outra coisa = null */
export function parseRequestHash(hash: string): { id: string } | null {
  if (hash === '#pedido') return { id: '' }
  const match = /^#pedido=([\w-]{1,64})$/.exec(hash)
  return match ? { id: match[1] } : null
}

/** Nome sugerido para o aparelho a partir do user agent (o Android manda o modelo: "Xiaomi 2201123G") */
export function guessDeviceName(userAgent: string): string {
  const android = /Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?\)/.exec(userAgent)
  const model = android?.[1]?.trim()
  if (model && model !== 'K' && model.length <= 40) return model
  if (/iPhone/.test(userAgent)) return 'iPhone'
  return 'Celular'
}

export type ApiErrorKind = 'code' | 'rate' | 'limit' | 'owner' | 'revoked' | 'network' | 'starting' | 'server' | 'gone' | 'unavailable' | 'invalid' | 'onlyPc'

/** Texto para a pessoa por tipo de erro */
export const ERROR_TEXT: Record<ApiErrorKind, string> = {
  code: 'Código vencido ou já usado. Gere outro QR no notch (Ajustes › Celular).',
  rate: 'Muitas tentativas. Espere um minuto e tente de novo.',
  limit: 'O notch já tem 5 aparelhos. Desconecte um nos Ajustes › Celular.',
  owner: 'Esta conta do Tailscale não é a dona deste PC.',
  revoked: 'Conecte de novo pelo QR do notch (Ajustes › Celular).',
  network: 'Sem conexão com o PC. Confira se o Tailscale está ligado no celular e o notch aberto no PC.',
  starting: `${STARTING_TEXT}. Tentando de novo…`,
  server: 'O notch respondeu com erro. Tente de novo.',
  gone: 'Esse pedido já foi respondido ou terminou.',
  unavailable: 'O notch está fechado ou em Modo Jogo. Responda no PC.',
  invalid: 'Não consegui enviar essa resposta. Tente de novo.',
  onlyPc: 'Este pedido só pode ser permitido no PC.',
}

/** Status HTTP + rota -> tipo de erro */
export function errorKind(status: number, route: 'pair' | 'state'): ApiErrorKind {
  if (status === 0) return 'network'
  if (status === 503) return 'starting' // a ponte ainda lê o Tailscale, ou o `serve` não achou a ponte (phone-api.ts normaliza os dois para 503)
  if (route === 'state' && status === 401) return 'revoked'
  if (status === 401) return 'code'
  if (status === 429) return 'rate'
  if (status === 409) return 'limit'
  if (status === 403) return 'owner'
  return 'server'
}

/** Erro de uma resposta ao pedido (POST /api/claude/answer): 409 sumiu/indisponivel, 400 resposta ruim, 401 token revogado */
export function answerErrorKind(status: number, error: unknown): ApiErrorKind {
  if (status === 0) return 'network'
  if (status === 401) return 'revoked'
  if (status === 403) return 'owner'
  if (status === 409) return error === 'indisponivel' ? 'unavailable' : 'gone'
  if (status === 400) return error === 'so-no-pc' ? 'onlyPc' : 'invalid'
  return 'server'
}

export const SESSION_LABEL: Record<SessionState, string> = { working: 'trabalhando', waiting: 'esperando você', done: 'pronto' }

const REQUEST_KINDS: readonly string[] = ['permission', 'question', 'queue', 'plan']
const ID_RE = /^[\w-]{1,64}$/
const str = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')

function parseQuestions(raw: unknown): PhoneQuestion[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((q): q is Record<string, unknown> => typeof q === 'object' && q !== null)
    .slice(0, 4)
    .map((q) => ({
      question: str(q.question, 300),
      header: str(q.header, 40),
      multiple: q.multiple === true,
      options: (Array.isArray(q.options) ? q.options : [])
        .filter((o): o is Record<string, unknown> => typeof o === 'object' && o !== null)
        .slice(0, 12)
        .map((o) => ({ label: str(o.label, 200), description: str(o.description, 200) })),
    }))
}

/** Pedidos da ponte: o que não bate com o formato (id, tipo, pergunta sem opção) é descartado */
export function parseRequests(raw: unknown): PhoneRequest[] {
  if (!Array.isArray(raw)) return []
  const out: PhoneRequest[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue
    const r = item as Record<string, unknown>
    if (typeof r.id !== 'string' || !ID_RE.test(r.id) || typeof r.kind !== 'string' || !REQUEST_KINDS.includes(r.kind)) continue
    const kind = r.kind as RequestKind
    const questions = kind === 'question' ? parseQuestions(r.questions) : []
    if (kind === 'question' && (questions.length === 0 || questions.some((q) => q.options.length === 0))) continue
    out.push({
      id: r.id,
      project: str(r.project, 60),
      conversation: str(r.conversation, 100),
      tool: str(r.tool, 60),
      title: str(r.title, 120),
      target: str(r.target, 300),
      kind,
      questions,
      origin: str(r.origin, 32),
      createdAt: str(r.createdAt, 40),
      answerable: r.answerable === true,
      danger: kind === 'permission' ? str(r.danger, 80) : '',
      cut: kind === 'permission' && r.cut === true,
    })
    if (out.length >= 10) break
  }
  return out
}

/** Confere o corpo de /api/state (a ponte pode ser de outra versão): o que não bate vira null */
export function parseState(raw: unknown): PhoneStateData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const pc = r.pc as { name?: unknown } | undefined
  const notch = r.notch as { alive?: unknown } | undefined
  const claude = r.claude as { sessions?: unknown; requests?: unknown } | undefined
  if (!pc || typeof pc.name !== 'string' || !notch || !claude || !Array.isArray(claude.sessions)) return null
  const sessions = claude.sessions
    .filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null)
    .map((s) => ({
      project: typeof s.project === 'string' ? s.project.slice(0, 60) : '',
      state: (s.state === 'working' || s.state === 'waiting' ? s.state : 'done') as SessionState,
      title: typeof s.title === 'string' ? s.title.slice(0, 100) : '',
      activity: typeof s.activity === 'string' && s.activity ? s.activity.slice(0, 40) : null,
      since: typeof s.since === 'string' && Number.isFinite(Date.parse(s.since)) ? s.since : null,
    }))
    .slice(0, 20)
  const mirror = r.mirror as { enabled?: unknown } | undefined
  return { pc: { name: pc.name.slice(0, 60) }, notch: { alive: notch.alive === true }, mirror: mirror?.enabled === true, gameMode: r.gameMode === true, claude: { sessions, requests: parseRequests(claude.requests) } }
}

// ---------- responder o pedido ----------

/** Escolhas por pergunta: lista de índices de opção (uma pergunta simples tem no máximo um) */
export type Picks = number[][]

/** Marca/desmarca uma opção: pergunta simples troca a escolha; múltipla liga e desliga */
export function togglePick(question: PhoneQuestion, current: number[], index: number): number[] {
  if (index < 0 || index >= question.options.length) return current
  if (!question.multiple) return [index]
  return current.includes(index) ? current.filter((i) => i !== index) : [...current, index].sort((a, b) => a - b)
}

/** Só libera "Responder" com todas as perguntas respondidas */
export function canSubmitAnswers(questions: PhoneQuestion[], picks: Picks): boolean {
  return questions.length > 0 && questions.every((q, i) => (picks[i]?.length ?? 0) >= 1 && picks[i].every((n) => n >= 0 && n < q.options.length))
}

/** Corpo do POST /api/claude/answer (a pergunta vai por índice: o texto de verdade o hook só aceita igual ao do pedido) */
export type AnswerBody = { id: string; decision: 'allow' | 'deny' | 'terminal' } | { id: string; decision: 'answer'; answers: Picks }

/** "há 25 s", "há 3 min", "há 2 h" a partir do `createdAt` do pedido */
export function requestAgeText(createdAt: string, now: number): string {
  const t = Date.parse(createdAt)
  if (!Number.isFinite(t)) return ''
  const s = Math.max(0, Math.floor((now - t) / 1000))
  if (s < 10) return 'agora'
  if (s < 60) return `há ${s} s`
  if (s < 3600) return `há ${Math.floor(s / 60)} min`
  return `há ${Math.floor(s / 3600)} h`
}

/**
 * Respostas do notch (texto da pergunta -> rótulo; múltipla: rótulos separados por ", ") -> escolhas por ÍNDICE da opção, que é o que a ponte aceita
 * (o rótulo de verdade ela tira do pedido original). null = alguma resposta não bate com as opções do pedido.
 */
export function answersToIndexes(questions: readonly { text: string; multi: boolean; options: readonly { label: string }[] }[], answers: Record<string, string>): Picks | null {
  const picks: Picks = []
  for (const q of questions) {
    const answer = answers[q.text]
    if (typeof answer !== 'string') return null
    const labels = q.multi ? answer.split(', ') : [answer]
    const indexes = labels.map((label) => q.options.findIndex((o) => o.label === label))
    if (indexes.some((i) => i < 0) || new Set(indexes).size !== indexes.length) return null
    picks.push(indexes)
  }
  return picks
}

/** Linha de uma sessão no card Claude: projeto · título · atividade · tempo (pronta: "pronto", sem tempo) */
export function sessionLine(session: PhoneSession, now: number): { name: string; detail: string } {
  const name = [session.project || 'sessão', session.title].filter(Boolean).join(' · ')
  const ago = session.activity && session.since ? requestAgeText(session.since, now) : ''
  const detail = [session.activity ?? SESSION_LABEL[session.state], ago].filter(Boolean).join(' · ')
  return { name, detail }
}

/** Abas do detalhe de um note */
export const NOTE_TABS = [
  { id: 'now', label: 'Agora' },
  { id: 'control', label: 'Controle' },
  { id: 'apps', label: 'Apps' },
  { id: 'screen', label: 'Tela' },
  { id: 'power', label: 'Energia' },
  { id: 'settings', label: 'Ajustes' },
] as const
export type NoteTab = (typeof NOTE_TABS)[number]['id']

/** Rótulo do tipo de pedido no cartão */
export const KIND_LABEL: Record<RequestKind, string> = { permission: 'Pede permissão', question: 'Pergunta', queue: 'Fila', plan: 'Plano' }

/** Nome da ferramenta em português para o título do cartão (o nome técnico do Claude Code, "Bash", "WebFetch", não diz nada no celular) */
const TOOL_HEADING: Record<string, string> = {
  Bash: 'Rodar comando',
  PowerShell: 'Rodar comando',
  Edit: 'Editar arquivo',
  MultiEdit: 'Editar arquivo',
  Write: 'Editar arquivo',
  NotebookEdit: 'Editar arquivo',
  Read: 'Ler arquivo',
  Grep: 'Procurar nos arquivos',
  Glob: 'Procurar nos arquivos',
  WebFetch: 'Abrir página',
  WebSearch: 'Pesquisar na web',
  Agent: 'Abrir um agente',
  Task: 'Abrir um agente',
  TodoWrite: 'Atualizar a lista de tarefas',
  AskUserQuestion: 'Pergunta do Claude',
}
const GENERIC_TITLE = /^Usando /
/** Título que o hook põe em Bash quando a chamada não traz descrição */
const BASH_DEFAULT_TITLE = 'Rodando comando'

/** `mcp__<servidor>__<ação>` -> { server, action }; outro nome = null */
function mcpParts(tool: string): { server: string; action: string } | null {
  const match = /^mcp__(.+?)__(.+)$/.exec(tool)
  return match ? { server: match[1], action: match[2] } : null
}
const prettyName = (name: string) => name.replace(/[_-]+/g, ' ').trim()
/** Servidor de conector que só tem um UUID no nome não diz nada: fica só a ação */
const UUID_SERVER = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/**
 * Título do cartão do pedido e, quando ajuda, uma linha de detalhe. Pergunta = "Pergunta do Claude"; ferramentas comuns têm nome em
 * português ("Bash" = "Rodar comando", "Edit"/"Write" = "Editar arquivo", "WebFetch" = "Abrir página"); conector MCP = "<servidor>: <ação>".
 * O detalhe é o que o Claude disse que o comando faz (a descrição do Bash), quando houver. Ferramenta desconhecida: o título do hook,
 * menos o genérico "Usando X", ou o nome técnico.
 */
export function requestHeading(request: Pick<PhoneRequest, 'kind' | 'tool' | 'title'>): { heading: string; detail: string } {
  if (request.kind === 'queue') return { heading: 'Rodar o próximo da fila agora?', detail: '' }
  if (request.kind === 'question') return { heading: 'Pergunta do Claude', detail: '' }
  if (request.kind === 'plan') return { heading: 'Plano pronto. Leia e responda no PC', detail: 'Aprovar o plano é só no PC: daqui dá para mandar o Claude perguntar no terminal.' }
  const tool = request.tool
  const named = Object.prototype.hasOwnProperty.call(TOOL_HEADING, tool) ? TOOL_HEADING[tool] : ''
  if (named) {
    const isCommand = tool === 'Bash' || tool === 'PowerShell'
    return { heading: named, detail: isCommand && request.title && request.title !== BASH_DEFAULT_TITLE ? request.title : '' }
  }
  const mcp = mcpParts(tool)
  if (mcp) {
    const action = prettyName(mcp.action)
    return { heading: UUID_SERVER.test(mcp.server) ? `Conector: ${action}` : `${prettyName(mcp.server)}: ${action}`, detail: '' }
  }
  const title = request.title && !GENERIC_TITLE.test(request.title) ? request.title : ''
  return { heading: title || tool || 'Pedido do Claude', detail: '' }
}

/** Id do pedido que o botão "Responder" do card do painel abre: o primeiro que dá para responder; sem nenhum, o primeiro da lista; sem pedido, null */
export function firstRequestToAnswer(requests: readonly Pick<PhoneRequest, 'id' | 'answerable'>[]): string | null {
  return (requests.find((r) => r.answerable) ?? requests[0])?.id ?? null
}

// ---------- aviso (push) ----------

/** Chave pública VAPID (base64url) -> bytes para o `applicationServerKey` */
export function urlBase64ToBytes(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]{16,200}$/.test(text)) return null
  const pad = '='.repeat((4 - (text.length % 4)) % 4)
  const binary = atob((text + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(binary.length))
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

/** Bytes -> base64url sem preenchimento (o formato da chave VAPID e das chaves da inscrição) */
export function bytesToUrlBase64(bytes: ArrayBuffer | Uint8Array | null): string {
  if (!bytes) return ''
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let binary = ''
  for (const b of view) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Estado do aviso neste aparelho: unsupported (sem Push/Notification ou sem service worker) · denied (bloqueado no navegador)
 * · off (pode ativar) · on (inscrito e conferido com a ponte)
 */
export type PushStatus = 'unsupported' | 'denied' | 'off' | 'on'

export function pushStatus(input: { supported: boolean; permission: NotificationPermission | 'unsupported'; subscribed: boolean }): PushStatus {
  if (!input.supported || input.permission === 'unsupported') return 'unsupported'
  if (input.permission === 'denied') return 'denied'
  return input.permission === 'granted' && input.subscribed ? 'on' : 'off'
}

export const PUSH_TEXT: Record<PushStatus, string> = {
  unsupported: 'Este navegador não recebe avisos. No iPhone, instale o app pela tela de início (iOS 16.4 ou mais novo).',
  denied: 'Os avisos estão bloqueados neste aparelho. Libere nas configurações do navegador.',
  off: 'Receba um aviso quando o Claude ficar esperando você por mais de 20 segundos.',
  on: 'Avisos ligados: o celular avisa quando o Claude espera você por mais de 20 segundos.',
}

/** Estado do aviso deste aparelho NA PONTE (GET /api/push/status): on · lost (o servidor de push encerrou a inscrição) · off */
export interface PushInfo {
  state: 'on' | 'lost' | 'off'
  /** nível do service worker que o aparelho declarou (1 = versão antiga) */
  level: number
  /** hora da última entrega aceita pelo servidor de push (ms desde 1970), ou null */
  lastOkAt: number | null
}

/** Confere a resposta de GET /api/push/status; fora do formato = null */
export function parsePushInfo(json: unknown): PushInfo | null {
  if (typeof json !== 'object' || json === null) return null
  const j = json as { state?: unknown; level?: unknown; lastOkAt?: unknown }
  if (j.state !== 'on' && j.state !== 'lost' && j.state !== 'off') return null
  const level = typeof j.level === 'number' && Number.isInteger(j.level) && j.level >= 1 && j.level <= 99 ? j.level : 1
  const at = typeof j.lastOkAt === 'string' ? Date.parse(j.lastOkAt) : NaN
  return { state: j.state, level, lastOkAt: Number.isFinite(at) ? at : null }
}

/** "Última entrega há 5 min" (null = a ponte ainda não registrou entrega). Hora no futuro (relógio mexido) conta como agora */
export function deliveredText(lastOkAt: number | null, now: number): string {
  if (lastOkAt === null) return 'Nenhum aviso entregue ainda.'
  const minutes = Math.floor(Math.max(0, now - lastOkAt) / 60_000)
  if (minutes < 1) return 'Última entrega há instantes.'
  if (minutes < 60) return `Última entrega há ${minutes} min.`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Última entrega há ${hours} h.`
  return `Última entrega há ${Math.floor(hours / 24)} d.`
}

/** O que sai do botão "Mandar um aviso de teste" (POST /api/push/test) */
export type PushTestKind = 'sent' | 'lost' | 'old-bridge' | 'old-app' | 'none' | 'wait' | 'send' | 'network' | 'revoked' | 'server'

/** Resultado do teste pelo status HTTP e pelo código de erro da ponte: 404 sem-inscricao = não há inscrição; outro 404 = ponte sem a rota (notch antigo) */
export function pushTestKind(status: number, code: unknown): PushTestKind {
  if (status === 200) return 'sent'
  if (status === 404) return code === 'sem-inscricao' ? 'none' : 'old-bridge'
  if (status === 409) return 'old-app'
  if (status === 410) return 'lost'
  if (status === 429) return 'wait'
  if (status === 502) return 'send'
  if (status === 401) return 'revoked'
  if (status === 0) return 'network'
  return 'server'
}

export const PUSH_TEST_TEXT: Record<PushTestKind, string> = {
  sent: 'Mandei. Deve chegar em alguns segundos.',
  lost: 'O Google encerrou a inscrição. Ligando de novo…',
  'old-bridge': 'Atualize o notch no PC para testar.',
  'old-app': 'Feche e abra o app uma vez para testar.',
  none: 'Os avisos deste note não estão ligados. Toque em Ativar avisos.',
  wait: 'Espere uns segundos para testar de novo.',
  send: 'O servidor de avisos não aceitou agora. Tente de novo em instantes.',
  network: 'Sem conexão com o note agora.',
  revoked: 'Este celular foi desconectado do note.',
  server: 'O note não conseguiu mandar o aviso agora. Tente de novo.',
}

/** Depois do "encerrou a inscrição": o resultado de ligar de novo */
export const PUSH_RELINK_TEXT = { ok: 'Liguei os avisos de novo. Toque em testar outra vez.', fail: 'Não consegui ligar de novo. Toque em Desligar e depois em Ativar avisos.' }

// ---------- painel de notes (parte 3) ----------

/** Endereço de um note: `<máquina>.<tailnet>.ts.net` (443 ou 8443) ou, só para teste no PC, `127.0.0.1:<porta>`. Só isso recebe token */
const TS_HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?\.[a-z0-9]([a-z0-9-]*[a-z0-9])?\.ts\.net(:8443)?$/
const LOCAL_HOST_RE = /^127\.0\.0\.1:(\d{1,5})$/

export function isNoteHost(host: unknown): host is string {
  if (typeof host !== 'string') return false
  if (TS_HOST_RE.test(host)) return true
  const local = LOCAL_HOST_RE.exec(host)
  return !!local && Number(local[1]) >= 1 && Number(local[1]) <= 65535
}

/** Sufixo da tailnet de um endereço (`avell.tail1234.ts.net:8443` -> `tail1234.ts.net`); local de teste -> '127.0.0.1'; outra coisa -> null */
export function hostTailnet(host: string): string | null {
  if (LOCAL_HOST_RE.test(host)) return '127.0.0.1'
  if (!TS_HOST_RE.test(host)) return null
  return host.replace(/:8443$/, '').split('.').slice(1).join('.')
}

/** Primeiro rótulo do endereço, como nome padrão do note ("avell.tail1234.ts.net" -> "avell") */
export const hostLabel = (host: string): string => (LOCAL_HOST_RE.test(host) ? 'PC local' : host.split('.')[0])

/** Endereço de um pedido da ponte do note (só `/api/...`); host fora do formato ou caminho esquisito = null. O token nunca vai a outro host */
export function noteUrl(host: string, path: string): string | null {
  if (!isNoteHost(host) || !/^\/api\/[A-Za-z0-9/_-]*$/.test(path)) return null
  return `${LOCAL_HOST_RE.test(host) ? 'http' : 'https'}://${host}${path}`
}

export type PairLinkError = 'formato' | 'rede'
export type PairLinkResult = { ok: true; host: string; code: string } | { ok: false; error: PairLinkError } | { ok: false; error: 'repetido'; host: string; code: string }

/**
 * Link do QR do notch (`https://<máquina>.<tailnet>.ts.net[:8443]/#parear=<código>`) -> { host, code }.
 * `formato`: não é um link do notch · `rede`: é de outra tailnet (o painel só conversa com a mesma) · `repetido`: o note já está no painel
 * (devolve host e código para "Conectar de novo"). O código só é lido no formato da ponte; nada é aceito fora disso.
 */
export function parsePairLink(text: string, panelHost: string, knownHosts: readonly string[] = []): PairLinkResult {
  const raw = String(text ?? '').trim()
  if (raw.length === 0 || raw.length > 300) return { ok: false, error: 'formato' }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { ok: false, error: 'formato' }
  }
  const code = parsePairHash(url.hash)
  if (!code || url.username || url.password || url.pathname !== '/' || url.search) return { ok: false, error: 'formato' }
  const host = url.host
  if (!isNoteHost(host)) return { ok: false, error: 'formato' }
  if (url.protocol !== (LOCAL_HOST_RE.test(host) ? 'http:' : 'https:')) return { ok: false, error: 'formato' }
  const tailnet = hostTailnet(host)
  if (!tailnet || tailnet !== hostTailnet(panelHost)) return { ok: false, error: 'rede' }
  if (knownHosts.includes(host)) return { ok: false, error: 'repetido', host, code }
  return { ok: true, host, code }
}

/**
 * Para onde o endereço da página manda: `#nota=<id>` · `#nota=<id>&pedido` · `#nota=<id>&pedido=<pid>` · `#pedido` · `#pedido=<pid>` · `#area` · `#nota=<id>&area`.
 * `#area` (toque no aviso "Texto do PC") só abre o note: a faixa do texto aparece sozinha em qualquer aba (request fica null).
 * `#arquivo` e `#nota=<id>&arquivo` (toque no aviso "Arquivo do PC") fazem o mesmo para a faixa do arquivo.
 * `note: null` = o note do painel (o do endereço aberto). Outra coisa = null
 */
export function parseNoteHash(hash: string): { note: string | null; request: string | null; session?: string } | null {
  const own = parseRequestHash(hash)
  if (own) return { note: null, request: own.id }
  const ownSession = /^#sessao=([0-9a-f]{16})$/.exec(hash)
  if (ownSession) return { note: null, request: null, session: ownSession[1] }
  if (hash === '#area' || hash === '#arquivo') return { note: null, request: null }
  const match = /^#nota=([a-z0-9]{6,16})(?:&pedido(?:=([\w-]{1,64}))?|&sessao=([0-9a-f]{16})|&area|&arquivo)?$/.exec(hash)
  if (!match) return null
  if (match[3]) return { note: match[1], request: null, session: match[3] }
  return { note: match[1], request: hash.includes('&pedido') ? (match[2] ?? '') : null }
}

/**
 * Para onde o toque num aviso leva dentro de um note. `seq` muda a cada toque: é o que faz o detalhe já aberto trocar para a aba Agora e rolar
 * de novo. `request` = pedido do aviso (id opaco) · `session` = sessão que terminou (16 hex); sem os dois, só abre o note na aba Agora.
 */
export interface NoteFocus {
  request: string | null
  session: string | null
  seq: number
}

/** Foco de um toque: id de pedido vazio (aviso sem destino) conta como nenhum */
export function makeFocus(request: string | null | undefined, session: string | null | undefined, seq: number): NoteFocus {
  return { request: request || null, session: session || null, seq }
}

// ---------- destino do toque no aviso (GET /api/notice) ----------

/** Como um pedido saiu da lista: phone = respondido por este celular · other = respondido no PC (ou o Claude desistiu) · expired = o Claude parou de esperar */
export type GoneHow = 'phone' | 'other' | 'expired'

export type NoticeData =
  | { kind: 'request'; state: 'open'; n: number; title: string; line: string; request: PhoneRequest }
  | { kind: 'request'; state: 'gone'; how: GoneHow }
  | { kind: 'session'; state: 'open'; project: string; title: string; summary: string; endedAt: string | null; error: boolean; working: boolean }
  | { kind: 'session'; state: 'gone' }

/** Confere o corpo de GET /api/notice (a ponte pode ser de outra versão); fora do formato = null */
export function parseNotice(json: unknown): NoticeData | null {
  if (!json || typeof json !== 'object') return null
  const r = json as Record<string, unknown>
  if (r.kind === 'request') {
    if (r.state === 'gone') return { kind: 'request', state: 'gone', how: r.how === 'phone' || r.how === 'expired' ? r.how : 'other' }
    if (r.state !== 'open') return null
    const request = parseRequests([r.request])[0]
    if (!request) return null
    return { kind: 'request', state: 'open', n: typeof r.n === 'number' && Number.isInteger(r.n) && r.n >= 1 ? Math.min(r.n, 99) : 1, title: str(r.title, 60), line: str(r.line, 140), request }
  }
  if (r.kind === 'session') {
    if (r.state === 'gone') return { kind: 'session', state: 'gone' }
    if (r.state !== 'open') return null
    const ended = typeof r.endedAt === 'string' && Number.isFinite(Date.parse(r.endedAt)) ? r.endedAt : null
    return { kind: 'session', state: 'open', project: str(r.project, 60), title: str(r.title, 100), summary: str(r.summary, 220), endedAt: ended, error: r.error === true, working: r.working === true }
  }
  return null
}

/** O que a consulta do aviso deu: pendente (null), uma resposta da ponte, ou 'old' (ponte sem a rota) e 'fail' (rede, erro) */
export type NoticeOutcome = NoticeData | 'old' | 'fail' | null

/** O que o espaço do pedido do aviso mostra: carregando, o cartão do pedido ou a frase de que ele saiu (`unknown` = a ponte é antiga e ele não está na lista) */
export type RequestFocusView = { kind: 'loading' } | { kind: 'request'; request: PhoneRequest } | { kind: 'gone'; how: GoneHow | 'unknown' }

/**
 * Junta o que o toque no aviso sabe do pedido: a consulta ao aviso e o resumo do note (a lista de pedidos). Vale o que chegar primeiro, sempre com um destino claro:
 * respondido aqui = "você já respondeu"; no resumo = o cartão de lá (o mais novo); a consulta diz aberto = o cartão dela (a menos que o pedido já tenha aparecido no
 * resumo e sumido); a consulta diz que saiu = como saiu. Ponte antiga ou sem rede: o pedido não estar no resumo = "não está mais esperando".
 */
export function resolveRequestFocus(input: { id: string; notice: NoticeOutcome; summary: readonly PhoneRequest[] | null; answered: boolean; seenInSummary: boolean }): RequestFocusView {
  const { id, notice, summary, answered, seenInSummary } = input
  if (answered) return { kind: 'gone', how: 'phone' }
  const inSummary = summary?.find((r) => r.id === id)
  if (inSummary) return { kind: 'request', request: inSummary }
  if (notice && notice !== 'old' && notice !== 'fail' && notice.kind === 'request') {
    if (notice.state === 'gone') return { kind: 'gone', how: notice.how }
    return seenInSummary && summary ? { kind: 'gone', how: 'other' } : { kind: 'request', request: notice.request }
  }
  if (notice === null) return { kind: 'loading' }
  // ponte antiga (404) ou consulta que falhou: só o resumo diz
  return summary ? { kind: 'gone', how: 'unknown' } : { kind: 'loading' }
}

export const GONE_TEXT: Record<GoneHow | 'unknown', string> = {
  phone: 'Você já respondeu isso pelo celular.',
  other: 'Já foi respondido no PC.',
  expired: 'O Claude parou de esperar aqui. Responda no PC ou no app do Claude.',
  unknown: 'Esse pedido não está mais esperando.',
}

/** Linha da folha da sessão que terminou: o app do Claude (Remote Control) é o caminho para continuar a conversa */
export const SESSION_CONTINUE_TEXT = 'Para continuar a conversa, use o app do Claude (Remote Control).'
export const SESSION_GONE_TEXT = 'Essa sessão não está mais no notch.'
export const SESSION_WORKING_TEXT = 'Esta sessão voltou a trabalhar.'

/** "Terminou há 5 min" / "Terminou agora"; sem hora, só "Terminou" */
export function endedText(endedAt: string | null, now: number): string {
  if (!endedAt) return 'Terminou'
  const age = requestAgeText(endedAt, now)
  return age ? `Terminou ${age}` : 'Terminou'
}

/** Id do note a partir do escopo do service worker (`https://x/n/<id>/`); a raiz (o note do painel) e o resto = null */
export function scopeToNoteId(scope: string): string | null {
  try {
    const match = /\/n\/([a-z0-9]{6,16})\/$/.exec(new URL(scope).pathname)
    return match ? match[1] : null
  } catch {
    return null
  }
}

/** Como o card de um note aparece: ok · retrying (falhou há pouco, tentando de novo: "Reconectando…") · starting (o PC responde, o notch está fechado ou reiniciando) · network (sem resposta) · revoked (token revogado) · owner (outra conta do Tailscale) · offline (sem Tailscale, PC da empresa) · error (a ponte respondeu com erro) */
export type CardState = 'ok' | 'retrying' | 'starting' | 'network' | 'revoked' | 'owner' | 'offline' | 'error'

export const CARD_TEXT: Record<CardState, string> = {
  ok: '',
  retrying: RETRYING_TEXT,
  starting: STARTING_TEXT,
  network: 'Fora de alcance (desligado ou sem Tailscale)',
  revoked: 'Este aparelho foi desconectado. Conecte de novo pelo QR',
  owner: 'Conta do Tailscale diferente',
  offline: 'Sem Tailscale (PC da empresa)',
  error: 'O notch respondeu com erro',
}

/** Erro da consulta de estado -> estado do card */
export function cardStateFromError(error: ApiErrorKind): CardState {
  if (error === 'network') return 'network'
  if (error === 'starting') return 'starting'
  if (error === 'revoked') return 'revoked'
  if (error === 'owner') return 'owner'
  return 'error'
}

/** Resumo das sessões do Claude no card: "1 esperando você · 2 trabalhando · 1 pronto" */
export function claudeSummary(sessions: readonly PhoneSession[]): string {
  if (sessions.length === 0) return 'Nenhuma sessão do Claude aberta'
  const count = (state: SessionState) => sessions.filter((s) => s.state === state).length
  const parts: string[] = []
  if (count('waiting')) parts.push(`${count('waiting')} esperando você`)
  if (count('working')) parts.push(`${count('working')} trabalhando`)
  if (count('done')) parts.push(`${count('done')} pronto${count('done') > 1 ? 's' : ''}`)
  return parts.join(' · ')
}

/** "conectado em 11/12/2026" a partir do ISO guardado (vazio ou ruim = '') */
export function dateText(iso: string): string {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const d = new Date(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
}

export const LINK_ERROR_TEXT: Record<PairLinkError | 'repetido', string> = {
  formato: 'Esse link não é de um QR do notch. Ele termina com #parear= e um código (Ajustes › Celular no PC).',
  rede: 'Esse note é de outra tailnet. O painel só conversa com notes da mesma tailnet deste celular.',
  repetido: 'Este note já está no painel. Conectar de novo troca o acesso.',
}

// ---------- faixa do aviso com o app aberto (mensagem { t: 'notice' } do service worker) ----------

/** Quanto tempo a faixa fica na tela, e quanto tempo depois dela aparecer o aviso silencioso da bandeja é fechado */
export const NOTICE_BANNER_MS = 6000
export const NOTICE_CLOSE_MS = 2000

/** O que o service worker manda à página aberta quando chega um aviso: o que ele diz e para onde o toque leva (pedido `r` ou sessão `s`) */
export interface NoticeMessage {
  kind: 'request' | 'session'
  /** id do note de um aviso de outro note (./n/<id>/); null = o note do painel */
  note: string | null
  r: string | null
  s: string | null
  title: string
  line: string
}

const oneText = (value: unknown, max: number) =>
  typeof value === 'string'
    ? Array.from(value.slice(0, max * 2), (ch) => (ch < ' ' && ch !== '\n') || ch === '\u007f' ? ' ' : ch)
        .join('')
        .replace(/[ \t]+/g, ' ')
        .replace(/ ?\n ?/g, '\n')
        .trim()
        .slice(0, max)
    : ''

/** Confere a mensagem { t: 'notice' } do service worker; qualquer outra coisa (ou sem título) = null */
export function parseNoticeMessage(data: unknown): NoticeMessage | null {
  if (!data || typeof data !== 'object') return null
  const m = data as Record<string, unknown>
  if (m.t !== 'notice' || (m.kind !== 'request' && m.kind !== 'session')) return null
  const title = oneText(m.title, 80)
  if (!title) return null
  const note = typeof m.note === 'string' && /^[a-z0-9]{6,16}$/.test(m.note) ? m.note : null
  const r = m.kind === 'request' && typeof m.r === 'string' && /^[\w-]{1,64}$/.test(m.r) ? m.r : null
  const s = m.kind === 'session' && typeof m.s === 'string' && /^[0-9a-f]{16}$/.test(m.s) ? m.s : null
  return { kind: m.kind, note, r, s, title, line: oneText(m.line, 300) }
}

/** A mesma mensagem que o toque no aviso manda (`{ t: 'pedido' | 'done', note?, r?|s? }`): tocar na faixa leva ao mesmo lugar */
export function noticeOpenMessage(message: NoticeMessage): { t: 'pedido' | 'done'; note?: string; r?: string; s?: string } {
  const open: { t: 'pedido' | 'done'; note?: string; r?: string; s?: string } = { t: message.kind === 'request' ? 'pedido' : 'done' }
  if (message.note) open.note = message.note
  if (message.r) open.r = message.r
  if (message.s) open.s = message.s
  return open
}

/** O que o cartão de Ajustes diz do interruptor "Mostrar o conteúdo nos avisos" */
export const NOTICE_TEXT_LABEL = 'Mostrar o conteúdo nos avisos'
export const NOTICE_TEXT_DETAIL = 'O aviso diz qual pedido ou resultado é. Com a tela bloqueada, quem decide se o texto aparece é o Android.'

/** O que fechar da bandeja: o aviso (de qualquer note) do pedido ou da sessão da faixa. Sem `r` nem `s` (ponte antiga) = nenhum */
export async function closeNoticeNotifications(message: NoticeMessage, container: Pick<ServiceWorkerContainer, 'getRegistrations'> | undefined = typeof navigator === 'undefined' ? undefined : navigator.serviceWorker): Promise<number> {
  const key = message.kind === 'request' ? message.r : message.s
  const field = message.kind === 'request' ? 'r' : 's'
  if (!key || !container || typeof container.getRegistrations !== 'function') return 0
  let closed = 0
  try {
    for (const registration of await container.getRegistrations()) {
      for (const shown of await registration.getNotifications()) {
        const data = shown.data as Record<string, unknown> | null
        if (data && data[field] === key) {
          shown.close()
          closed++
        }
      }
    }
  } catch {
    // sem bandeja para consultar: o aviso silencioso fica até ele dispensar
  }
  return closed
}
