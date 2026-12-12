// Compartilhar do Android -> PC (EV1): o que o service worker guardou, o que dá para mandar e os textos de erro. Lógica pura (sem DOM):
// roda também no node --test (tools/testes/compartilhar.test.mjs). Link, texto e arquivo são sempre mandados por botão, para um note escolhido.
import type { PanelNote, TailnetNote } from './panel-store'
import type { CardState } from './phone-logic'

/** IndexedDB do Share Target: o sw.js repete estes nomes (ele não importa módulos) */
export const SHARE_DB = 'notch-share'
export const SHARE_STORE = 'pending'
export const SHARE_KEY = 'one'
/** O que ficou guardado sem mandar some depois disto */
export const SHARE_TTL_MS = 30 * 60 * 1000
export const MAX_FILES = 5
export const MAX_FILE_BYTES = 100 * 1024 * 1024
/** Texto vai pelo corpo JSON da ponte (4 KB): passou disto não cabe */
export const TEXT_MAX = 3000
const URL_MAX = 2048

/** O registro único do `notch-share` (File entra como está: é o que o IndexedDB guarda) */
export interface SharePending {
  at: number
  title: string
  text: string
  url: string
  files: Array<{ name: string; size: number; type: string }>
}

export const pendingExpired = (at: number, now: number) => !Number.isFinite(at) || now - at > SHARE_TTL_MS || now < at - 60_000

/** Um endereço http(s) de verdade (sem espaço, usuário e senha, até 2048) ou null */
export function asLink(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  // eslint-disable-next-line no-control-regex -- controle e espaço no endereço
  if (!text || text.length > URL_MAX || /[\u0000-\u0020\u007f]/.test(text)) return null
  try {
    const url = new URL(text)
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password || !url.hostname) return null
    return text
  } catch {
    return null
  }
}

/** O Android costuma mandar o link dentro de `text` (às vezes depois do título): texto que é UM endereço vira link */
export function extractLink(p: { title?: string; text?: string; url?: string }): string | null {
  const direct = asLink(p.url)
  if (direct) return direct
  const text = String(p.text ?? '').trim()
  const whole = asLink(text)
  if (whole) return whole
  // "Título da página\nhttps://..." ou "Título https://...": um único endereço no fim e o resto é só o título
  const match = /^(.*?)[\s]+(https?:\/\/\S+)$/s.exec(text)
  if (match && !/https?:\/\//i.test(match[1])) {
    const rest = match[1].trim()
    const title = String(p.title ?? '').trim()
    if (rest === title || rest.length <= 200) return asLink(match[2])
  }
  return null
}

export type SharePlan =
  | { kind: 'link'; url: string }
  | { kind: 'text'; text: string }
  | { kind: 'files'; files: number[]; tooBig: string[]; extra: number }
  | { kind: 'empty' }

/** O que fazer com o que chegou: arquivo (até 5, cada um até 100 MB; `files` são os índices que valem) > link > texto */
export function planShare(p: Pick<SharePending, 'title' | 'text' | 'url' | 'files'>): SharePlan {
  if (p.files.length > 0) {
    const files: number[] = []
    const tooBig: string[] = []
    p.files.forEach((f, i) => {
      if (f.size > MAX_FILE_BYTES) tooBig.push(f.name)
      else if (files.length < MAX_FILES) files.push(i)
    })
    const extra = Math.max(0, p.files.length - tooBig.length - files.length)
    return files.length > 0 ? { kind: 'files', files, tooBig, extra } : { kind: 'files', files: [], tooBig, extra }
  }
  const url = extractLink(p)
  if (url) return { kind: 'link', url }
  const text = String(p.text ?? '').trim() || String(p.title ?? '').trim()
  return text ? { kind: 'text', text } : { kind: 'empty' }
}

/** Notes que dá para escolher: só os com conexão e que responderam agora (estado ok) */
export function choosableNotes(notes: readonly PanelNote[], states: Readonly<Record<string, CardState | undefined>>): TailnetNote[] {
  return notes.filter((n): n is TailnetNote => n.kind === 'tailnet' && states[n.id] === 'ok')
}

export type ShareError = 'jogo' | 'fechado' | 'espaco' | 'grande' | 'limite' | 'ocupado' | 'url' | 'nome' | 'tamanho' | 'tempo' | 'rede' | 'token' | 'dono' | 'antigo' | 'texto' | 'falhou'

/** Palavra do erro da ponte (ou do status) -> o motivo em palavras */
export function shareErrorKind(status: number, error: unknown): ShareError {
  if (status === 0) return 'rede'
  if (status === 401) return 'token'
  if (status === 403) return 'dono'
  if (status === 404 && (error === undefined || error === 'nao-achado')) return 'antigo'
  const known: ShareError[] = ['jogo', 'fechado', 'espaco', 'grande', 'limite', 'ocupado', 'url', 'nome', 'tamanho', 'tempo']
  if (typeof error === 'string' && (known as string[]).includes(error)) return error as ShareError
  if (status === 413) return 'grande'
  if (status === 429) return 'limite'
  if (status === 408) return 'tempo'
  return 'falhou'
}

export const SHARE_ERROR_TEXT: Record<ShareError, string> = {
  jogo: 'O PC está em jogo. Mande depois.',
  fechado: 'O notch do PC está fechado. Abra o notch e tente de novo.',
  espaco: 'Sem espaço no PC para guardar o arquivo.',
  grande: 'Arquivo grande demais (o limite é 100 MB).',
  limite: 'Muitos envios seguidos. Espere um pouco e tente de novo.',
  ocupado: 'Já há links esperando no PC. Responda lá e tente de novo.',
  url: 'Esse endereço não pode ser aberto no PC (só http e https).',
  nome: 'O nome do arquivo não é aceito.',
  tamanho: 'O arquivo não chegou inteiro. Tente de novo.',
  tempo: 'O envio demorou demais e foi cortado.',
  rede: 'Sem resposta do PC. Confira o Tailscale e tente de novo.',
  token: 'Este celular não está mais conectado a esse note. Conecte de novo pelo QR.',
  dono: 'Esse PC não aceitou este celular (outra conta do Tailscale).',
  antigo: 'O notch desse PC é de uma versão antiga e não recebe isto. Atualize o notch.',
  texto: `O texto é grande demais (até ${TEXT_MAX} caracteres).`,
  falhou: 'Não consegui mandar. Tente de novo.',
}

export const SHARE_PLAN_TITLE: Record<Exclude<SharePlan['kind'], 'empty'>, string> = {
  link: 'Link',
  text: 'Texto',
  files: 'Arquivo',
}

/** Resumo do que está para ser mandado, na tela de escolha */
export function sharePlanSummary(plan: SharePlan, pending: Pick<SharePending, 'files'>): string {
  if (plan.kind === 'link') return plan.url
  if (plan.kind === 'text') return plan.text.length > 160 ? `${plan.text.slice(0, 160)}…` : plan.text
  if (plan.kind === 'empty') return ''
  const names = plan.files.map((i) => pending.files[i].name)
  const parts = [names.length === 1 ? names[0] : `${names.length} arquivos`]
  if (plan.tooBig.length > 0) parts.push(`${plan.tooBig.length} grande${plan.tooBig.length > 1 ? 's' : ''} demais (fica de fora)`)
  if (plan.extra > 0) parts.push(`${plan.extra} acima do limite de ${MAX_FILES} (fica de fora)`)
  return parts.join(' · ')
}
