// Chat de IA do notch (aba Chat): tipos do estado que o host manda, modelos, textos de erro e o markdown simples das respostas.
// O host roda o claude -p (sem ferramentas) e guarda o histórico; o texto ao vivo é montado em chat-stream.ts.
import { contextHash } from './day-context'

export type ChatModel = 'haiku' | 'sonnet' | 'opus'
export type ChatErrorKind = 'busy' | 'empty' | 'tooLong' | 'missing' | 'login' | 'limit' | 'timeout' | 'cancelled' | 'failed' | 'version'

export interface ChatTokens {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  /** ms desde 1970 */
  at: number
  error: ChatErrorKind | null
  tokens: ChatTokens | null
  durationMs: number | null
  /** modelo que respondeu (ex.: claude-sonnet-5-5) */
  model: string | null
}

export interface ChatConversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  model: ChatModel
  contextHash: string | null
  messages: ChatMessage[]
}

export interface ChatListItem {
  id: string
  title: string
  updatedAt: number
  count: number
}

export interface ChatRunning {
  turn: string
  startedAt: number
  /** linhas cruas do stream-json do turno até agora (reconstrói o texto ao reabrir a aba) */
  lines: string[]
}

export interface ChatState {
  available: boolean
  /** null = conversa nova ainda vazia */
  conversation: ChatConversation | null
  /** até 30, a mais nova primeiro */
  list: ChatListItem[]
  running: ChatRunning | null
  /** pedido recusado antes de rodar */
  error: { kind: ChatErrorKind; at: number } | null
  apiKeySource: string | null
}

export const CHAT_MODELS: ChatModel[] = ['haiku', 'sonnet', 'opus']
export const DEFAULT_CHAT_MODEL: ChatModel = 'sonnet'

export const MODEL_OPTIONS: { id: ChatModel; label: string; hint: string }[] = [
  { id: 'haiku', label: 'Rápido', hint: 'Haiku, esforço baixo' },
  { id: 'sonnet', label: 'Equilibrado', hint: 'Sonnet, esforço baixo' },
  { id: 'opus', label: 'Forte', hint: 'Opus, esforço médio (gasta mais do limite)' },
]

/** Acima disso de entrada (último turno), a aba sugere começar uma conversa nova */
export const CHAT_SUGGEST_NEW_TOKENS = 40_000

export const isChatModel = (value: unknown): value is ChatModel => CHAT_MODELS.includes(value as ChatModel)

const ERROR_TEXT: Record<ChatErrorKind, string> = {
  busy: 'Espere a resposta anterior terminar.',
  empty: 'Escreva alguma coisa antes de enviar.',
  tooLong: 'Texto grande demais (até 8.000 caracteres).',
  missing: 'Claude Code (claude.exe) não encontrado nesta máquina.',
  login: 'O Claude Code não está logado. Rode "claude" num terminal e faça o login.',
  limit: 'Limite de uso do Claude atingido. Tente de novo quando a janela virar.',
  timeout: 'Demorou demais e foi interrompida.',
  cancelled: 'Cancelada.',
  failed: 'Não deu certo. Tente de novo.',
  version: 'Este Claude Code é antigo para o chat. Atualize: claude update',
}

export const errorText = (kind: ChatErrorKind) => ERROR_TEXT[kind] ?? ERROR_TEXT.failed

/** "claude-sonnet-5-5" → "Sonnet"; apelido ou desconhecido → o próprio texto com a primeira maiúscula */
export function modelLabel(model: string | null): string {
  if (!model) return ''
  const m = /(haiku|sonnet|opus|fable)/i.exec(model)
  const name = m ? m[1].toLowerCase() : model
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** 950 → "950"; 2140 → "2,1 mil"; 1250000 → "1,3 mi" */
export function formatTokens(n: number): string {
  if (n < 1000) return String(Math.round(n))
  if (n < 1_000_000) return `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
  return `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`
}

/** Total de entrada do turno (com cache): é o que pesa no limite */
export const inputTokens = (t: ChatTokens) => t.input + t.cacheRead + t.cacheWrite

/** "4 s", "1 min 05 s" */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s`
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
}

/**
 * O que vai em chatSend.context: o texto da coluna "Hoje" sem a linha "Hoje: …" (o host põe "(agora: …)" em toda pergunta).
 * Assim o hash só muda quando o dia muda de verdade, não a cada minuto. Vazio = nada a mandar.
 */
export function contextPayload(text: string): { context: string; hash: string | null } {
  const lines = text.split('\n')
  if (lines[0]?.startsWith('Hoje: ')) lines.shift()
  const context = lines.join('\n').trim()
  return { context, hash: context ? contextHash(context) : null }
}

// ---------- Markdown simples das respostas ----------
// Só parágrafo, item de lista, bloco de código e título (vira negrito); dentro do texto, `código` e **negrito**.
// Nada de HTML nem link: tudo sai como texto (o React escapa).

export type ChatSpan = { kind: 'text' | 'bold' | 'code'; text: string }
export type ChatBlock =
  | { kind: 'paragraph'; spans: ChatSpan[] }
  | { kind: 'heading'; spans: ChatSpan[] }
  | { kind: 'item'; marker: string; spans: ChatSpan[] }
  | { kind: 'code'; text: string }

/** Trechos de `código` e **negrito** dentro de uma linha */
export function parseInline(text: string): ChatSpan[] {
  const spans: ChatSpan[] = []
  const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) spans.push({ kind: 'text', text: text.slice(last, m.index) })
    spans.push(m[1] !== undefined ? { kind: 'code', text: m[1] } : { kind: 'bold', text: m[2] })
    last = m.index + m[0].length
  }
  if (last < text.length) spans.push({ kind: 'text', text: text.slice(last) })
  return spans
}

export function parseChatMarkdown(text: string): ChatBlock[] {
  const blocks: ChatBlock[] = []
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
  let paragraph: string[] = []
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', spans: parseInline(paragraph.join('\n')) })
    paragraph = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^\s*```/.test(line)) {
      // bloco de código até a cerca seguinte (sem fechar: até o fim)
      flush()
      const code: string[] = []
      i++
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++])
      blocks.push({ kind: 'code', text: code.join('\n') })
      continue
    }
    if (!line.trim()) {
      flush()
      continue
    }
    const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      blocks.push({ kind: 'heading', spans: parseInline(heading[1].trim()) })
      continue
    }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line)
    const ordered = /^\s*(\d{1,3}[.)])\s+(.*)$/.exec(line)
    if (bullet || ordered) {
      flush()
      blocks.push(bullet ? { kind: 'item', marker: '•', spans: parseInline(bullet[1]) } : { kind: 'item', marker: ordered![1], spans: parseInline(ordered![2]) })
      continue
    }
    paragraph.push(line)
  }
  flush()
  return blocks
}
