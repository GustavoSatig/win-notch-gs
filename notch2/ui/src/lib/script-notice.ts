// Aviso vindo de script (API local, `notice.show`): confere de novo o que o host mandou, separa o que ainda não foi visto e monta os textos.
// O texto vem de fora: é sempre texto puro, de tamanho limitado, sem link nem ação, e a primeira linha é escrita pelo notch ("Script · npm").
// Funções puras (só import type): rodam também no node --test (tools/testes/aviso-script.test.mjs)
import type { Notice } from './notices'

export type ScriptNoticeKind = 'info' | 'ok' | 'erro'

export interface ScriptNotice {
  id: string
  /** quando chegou (ms); o host garante que sempre cresce */
  at: number
  title: string
  text: string
  kind: ScriptNoticeKind
  /** quem mandou, já conferido; null = sem origem ou nome reservado */
  origin: string | null
}

/** Quanto tempo o cartão fica na tela */
export const SCRIPT_CARD_MS = 6000
/** Aviso que chegou à interface mais velho que isso (o notch dormia na tela cheia) vai só para o sino */
export const SCRIPT_CARD_MAX_AGE_MS = 60_000
/** `at` do último aviso já tratado (localStorage): recarregar a interface não traz de volta o que foi limpo do sino */
export const SCRIPT_LAST_KEY = 'notch.scriptNotice.last'

const TITLE_MAX = 60
const TEXT_MAX = 160
const ITEMS_MAX = 10
const ID = /^[a-z0-9-]{1,64}$/
const ORIGIN = /^[a-z0-9-]{1,24}$/
/** Origem que imitaria o Claude, o notch, o Windows ou o celular: não é mostrada (vira só "Script") */
const RESERVED = ['claude', 'anthropic', 'notch', 'windows', 'microsoft', 'celular', 'sistema']

/** Uma linha só, sem nada invisível: quebra vira espaço; controle, formatação (texto invertido, largura zero) e metade solta de emoji saem */
export function plainText(value: string): string {
  return value
    .replace(/[\t\n\v\f\r\u0085\u2028\u2029]+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** A origem que pode aparecer; null = fora do padrão ou nome reservado (com ou sem hífen no meio) */
export function shownOrigin(origin: unknown): string | null {
  if (typeof origin !== 'string' || !ORIGIN.test(origin)) return null
  const joined = origin.replaceAll('-', '')
  return joined === '' || RESERVED.some((word) => joined.includes(word)) ? null : origin
}

/** A primeira linha do cartão e o título no sino: escrita pelo notch, nunca pelo script */
export function scriptLabel(origin: string | null): string {
  return origin ? `Script · ${origin}` : 'Script'
}

function parseItem(value: unknown): ScriptNotice | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const o = value as Record<string, unknown>
  if (typeof o.id !== 'string' || !ID.test(o.id)) return null
  if (typeof o.at !== 'number' || !Number.isFinite(o.at) || o.at <= 0) return null
  if (typeof o.title !== 'string' || o.title.length > TITLE_MAX) return null
  if (typeof o.text !== 'string' || o.text.length > TEXT_MAX) return null
  if (o.kind !== 'info' && o.kind !== 'ok' && o.kind !== 'erro') return null
  const title = plainText(o.title)
  if (!title) return null
  return { id: o.id, at: o.at, title, text: plainText(o.text), kind: o.kind, origin: shownOrigin(o.origin) }
}

/** Os avisos da mensagem `scriptNotice` que ainda não foram tratados (`at` maior que o último), do mais velho para o mais novo. Item torto é ignorado */
export function newScriptNotices(items: unknown, lastAt: number): ScriptNotice[] {
  if (!Array.isArray(items)) return []
  return items
    .slice(-ITEMS_MAX)
    .flatMap((item) => parseItem(item) ?? [])
    .filter((notice) => notice.at > lastAt)
    .sort((a, b) => a.at - b.at)
}

/** O `at` guardado. Lixo = 0; no futuro (o relógio do PC voltou) também, senão os avisos novos ficariam calados até a hora alcançar */
export function parseLastAt(raw: string | null, now: number): number {
  const at = Number(raw)
  return raw !== null && Number.isFinite(at) && at > 0 && at <= now + SCRIPT_CARD_MAX_AGE_MS ? at : 0
}

/** O aviso no formato do sino: prioridade normal, sem ações; o texto do script fica todo na segunda linha */
export function scriptBellNotice(notice: ScriptNotice): Notice {
  const text = notice.text ? `${notice.title} · ${notice.text}` : notice.title
  return { id: `script:${notice.id}`, source: 'script', priority: 'normal', title: scriptLabel(notice.origin), text, actions: [], at: notice.at }
}

/** Som do cartão: pronto, atenção ou nenhum */
export function scriptSound(kind: ScriptNoticeKind): 'done' | 'attention' | null {
  return kind === 'ok' ? 'done' : kind === 'erro' ? 'attention' : null
}
