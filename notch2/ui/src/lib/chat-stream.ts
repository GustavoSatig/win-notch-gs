// Leitor do stream-json do claude -p (--output-format stream-json --verbose --include-partial-messages), puro.
// O host manda as linhas cruas (chatStream) e a interface monta o texto ao vivo; o mesmo nos hosts do Windows e do Linux.
//   stream_event/content_block_delta/text_delta  -> soma o pedaço ao texto
//   assistant                                    -> troca pelo texto completo da mensagem
//   system/init                                  -> modelo, apiKeySource e id da sessão
//   result                                       -> fecha o turno (texto final, tokens, duração, erro)
// Linha quebrada ou de tipo desconhecido é ignorada.
import type { ChatErrorKind, ChatTokens } from './chat'

export interface LiveTurn {
  text: string
  model: string | null
  apiKeySource: string | null
  sessionId: string | null
  done: boolean
  error: ChatErrorKind | null
  tokens: ChatTokens | null
  durationMs: number | null
}

export const emptyTurn = (): LiveTurn => ({ text: '', model: null, apiKeySource: null, sessionId: null, done: false, error: null, tokens: null, durationMs: null })

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const str = (v: unknown) => (typeof v === 'string' ? v : null)
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Tokens do usage da API (input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens) */
export function tokensOf(usage: unknown): ChatTokens | null {
  if (!isObj(usage)) return null
  return { input: num(usage.input_tokens), output: num(usage.output_tokens), cacheRead: num(usage.cache_read_input_tokens), cacheWrite: num(usage.cache_creation_input_tokens) }
}

/** Tipo do erro de um result com is_error (as mesmas regras do host: Get-ChatErrorKind em chat.ps1); status = api_error_status */
export function resultErrorKind(text: string, status: number | null = null): ChatErrorKind {
  if (status === 429) return 'limit'
  if (status === 401 || status === 403) return 'login'
  if (/usage limit|rate.?limit|hit your limit|limit reached/i.test(text)) return 'limit'
  if (/log ?in|logged|authenticat|api key|oauth|unauthori[sz]ed|\b401\b/i.test(text)) return 'login'
  return 'failed'
}

/** Texto das partes "text" de uma mensagem do assistente */
function messageText(message: unknown): string | null {
  if (!isObj(message) || !Array.isArray(message.content)) return null
  return message.content.filter((c): c is Obj => isObj(c) && c.type === 'text' && typeof c.text === 'string').map((c) => c.text as string).join('')
}

export function applyStreamLine(turn: LiveTurn, line: string): LiveTurn {
  if (turn.done || typeof line !== 'string' || !line.startsWith('{')) return turn
  let o: unknown
  try {
    o = JSON.parse(line)
  } catch {
    return turn
  }
  if (!isObj(o)) return turn
  switch (o.type) {
    case 'system':
      if (o.subtype !== 'init') return turn
      return { ...turn, model: str(o.model) ?? turn.model, apiKeySource: str(o.apiKeySource) ?? turn.apiKeySource, sessionId: str(o.session_id) ?? turn.sessionId }
    case 'stream_event': {
      const ev = o.event
      if (!isObj(ev) || ev.type !== 'content_block_delta' || !isObj(ev.delta) || ev.delta.type !== 'text_delta') return turn
      const piece = str(ev.delta.text)
      return piece ? { ...turn, text: turn.text + piece } : turn
    }
    case 'assistant': {
      const text = messageText(o.message)
      const model = isObj(o.message) ? str(o.message.model) : null
      return text === null ? turn : { ...turn, text, model: model ?? turn.model }
    }
    case 'result': {
      const result = str(o.result) ?? ''
      const isError = o.is_error === true || (typeof o.subtype === 'string' && o.subtype !== 'success')
      return {
        ...turn,
        done: true,
        text: isError ? turn.text : result || turn.text,
        error: isError ? resultErrorKind(`${result} ${str(o.subtype) ?? ''}`, typeof o.api_error_status === 'number' ? o.api_error_status : null) : null,
        tokens: tokensOf(o.usage),
        durationMs: typeof o.duration_ms === 'number' ? o.duration_ms : null,
        sessionId: str(o.session_id) ?? turn.sessionId,
      }
    }
    default:
      return turn
  }
}

/** Remonta o turno a partir das linhas (ao reabrir a aba no meio da resposta) */
export const replayTurn = (lines: string[], from: LiveTurn = emptyTurn()) => lines.reduce(applyStreamLine, from)
