// Lógica pura da PWA do celular (testada em tools/testes/phone.test.mjs): fragmento de pareamento, textos de erro, pedidos do Claude e push

export type SessionState = 'working' | 'waiting' | 'done'
export interface PhoneSession {
  project: string
  state: SessionState
  title: string
}

/** permission = Permitir/Negar · question = pergunta com opções (AskUserQuestion) · queue = "rodar o próximo da fila?" (Sim/Não) */
export type RequestKind = 'permission' | 'question' | 'queue'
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
}
export interface PhoneStateData {
  pc: { name: string }
  notch: { alive: boolean }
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

export type ApiErrorKind = 'code' | 'rate' | 'limit' | 'owner' | 'revoked' | 'network' | 'server' | 'gone' | 'unavailable' | 'invalid'

/** Texto para a pessoa por tipo de erro */
export const ERROR_TEXT: Record<ApiErrorKind, string> = {
  code: 'Código vencido ou já usado. Gere outro QR no notch (Ajustes › Celular).',
  rate: 'Muitas tentativas. Espere um minuto e tente de novo.',
  limit: 'O notch já tem 5 aparelhos. Desconecte um nos Ajustes › Celular.',
  owner: 'Esta conta do Tailscale não é a dona deste PC.',
  revoked: 'Conecte de novo pelo QR do notch (Ajustes › Celular).',
  network: 'Sem conexão com o PC. Confira se o Tailscale está ligado no celular e o notch aberto no PC.',
  server: 'O notch respondeu com erro. Tente de novo.',
  gone: 'Esse pedido já foi respondido ou terminou.',
  unavailable: 'O notch está fechado ou em Modo Jogo. Responda no PC.',
  invalid: 'Não consegui enviar essa resposta. Tente de novo.',
}

/** Status HTTP + rota -> tipo de erro */
export function errorKind(status: number, route: 'pair' | 'state'): ApiErrorKind {
  if (status === 0) return 'network'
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
  if (status === 400) return 'invalid'
  return 'server'
}

export const SESSION_LABEL: Record<SessionState, string> = { working: 'trabalhando', waiting: 'esperando você', done: 'pronto' }

const REQUEST_KINDS: readonly string[] = ['permission', 'question', 'queue']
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
    }))
    .slice(0, 20)
  return { pc: { name: pc.name.slice(0, 60) }, notch: { alive: notch.alive === true }, gameMode: r.gameMode === true, claude: { sessions, requests: parseRequests(claude.requests) } }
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

/** Rótulo do tipo de pedido no cartão */
export const KIND_LABEL: Record<RequestKind, string> = { permission: 'Pede permissão', question: 'Pergunta', queue: 'Fila' }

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
