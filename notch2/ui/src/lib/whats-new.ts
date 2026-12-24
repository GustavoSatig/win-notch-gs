// O que mudou: as novidades de cada versão (data/novidades.json) e quando o cartão aparece depois de atualizar.
// Funções puras: os dados, a versão e o que está guardado vêm de fora. Rodam também no node --test (tools/testes/novidades.test.mjs)
import type { Capabilities } from './capabilities'

type Platform = Capabilities['platform']

/** Tetos do novidades.json (o teste confere) */
export const NEWS_MAX_ITEMS = 12
export const NEWS_MAX_TEXT = 140

/** Última versão cujas novidades já apareceram (localStorage; sobrevive à atualização) */
export const NEWS_SEEN_KEY = 'notch.news.seen'

/** O cartão espera este tempo depois de o notch abrir */
export const NEWS_SETTLE_MS = 6_000
/** e o momento livre precisa durar isto (não cola no fim de outro cartão) */
export const NEWS_FREE_MS = 1_500
/** Quanto tempo o cartão fica */
export const NEWS_CARD_MS = 30_000

export interface NewsItem {
  group: string
  text: string
  /** onde fica: "Ajustes › Geral" */
  where: string | null
  /** só neste sistema; null = nos dois */
  only: 'windows' | 'linux' | null
}

export interface NewsVersion {
  version: string
  /** AAAA-MM-DD; null = ainda sem data de lançamento */
  date: string | null
  items: NewsItem[]
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const filled = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

type Triple = [number, number, number]

function parseVersion(version: string): Triple | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

/** Versão que dá para comparar ("0.10.0"); vazio (host antigo) e texto solto não valem */
export const isVersion = (version: string): boolean => parseVersion(version) !== null

/** Menor que 0 = `a` é mais velha; 0.10.0 é maior que 0.9.0. Versão inválida conta como a mais velha de todas */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a) ?? [-1, -1, -1]
  const y = parseVersion(b) ?? [-1, -1, -1]
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

function parseItem(raw: unknown): NewsItem | null {
  if (!isRecord(raw) || !filled(raw.texto)) return null
  return {
    group: filled(raw.grupo) ? raw.grupo : 'Geral',
    text: raw.texto,
    where: filled(raw.onde) ? raw.onde : null,
    only: raw.so === 'windows' || raw.so === 'linux' ? raw.so : null,
  }
}

/** Lê o novidades.json: da versão mais nova para a mais velha. Versão ou item torto fica de fora */
export function parseNews(raw: unknown): NewsVersion[] {
  if (!isRecord(raw) || raw.formato !== 1 || !Array.isArray(raw.versoes)) return []
  return raw.versoes
    .flatMap((v: unknown): NewsVersion[] => {
      if (!isRecord(v) || typeof v.versao !== 'string' || !isVersion(v.versao) || !Array.isArray(v.itens)) return []
      const items = v.itens.flatMap((i: unknown) => parseItem(i) ?? [])
      return [{ version: v.versao, date: typeof v.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.data) ? v.data : null, items }]
    })
    .sort((a, b) => compareVersions(b.version, a.version))
}

/** As versões até a instalada (a futura não aparece), só com os itens deste sistema */
export function newsUpTo(news: readonly NewsVersion[], current: string, platform: Platform): NewsVersion[] {
  if (!isVersion(current)) return []
  return news
    .filter((v) => compareVersions(v.version, current) <= 0)
    .map((v) => ({ ...v, items: v.items.filter((i) => i.only === null || i.only === platform) }))
    .filter((v) => v.items.length > 0)
}

/** O que é mais novo que a última versão vista. Sem saber qual foi (`seen` null), só a versão instalada */
export function newsSince(news: readonly NewsVersion[], seen: string | null, current: string, platform: Platform): NewsVersion[] {
  return newsUpTo(news, current, platform).filter((v) => (seen !== null && isVersion(seen) ? compareVersions(v.version, seen) > 0 : v.version === current))
}

/** Instalação nova: nada do notch guardado ainda (`keys` = as chaves do localStorage lidas antes de qualquer gravação) */
export function firstRun(keys: readonly string[]): boolean {
  return !keys.some((key) => /^notch[.-]/.test(key))
}

export interface NewsOffer {
  version: string
  count: number
}

/**
 * O que fazer ao saber a versão do host. `show` = cartão assim que houver um momento livre; `mark` = só guardar que esta versão já foi vista
 * (instalação nova, ou versão sem nada para este sistema); null = nada (já vista, voltou para uma versão antiga, ou host sem versão)
 */
export function newsDecision(news: readonly NewsVersion[], input: { seen: string | null; current: string; platform: Platform; keys: readonly string[] }): { action: 'show'; offer: NewsOffer } | { action: 'mark' } | null {
  const { current, platform, keys } = input
  if (!isVersion(current)) return null
  const seen = input.seen !== null && isVersion(input.seen) ? input.seen : null
  if (seen !== null && compareVersions(current, seen) <= 0) return null
  if (seen === null && firstRun(keys)) return { action: 'mark' }
  const count = newsSince(news, seen, current, platform).reduce((sum, v) => sum + v.items.length, 0)
  return count > 0 ? { action: 'show', offer: { version: current, count } } : { action: 'mark' }
}

export interface NewsMoment {
  game: boolean
  inCall: boolean
  thin: boolean
  /** silêncio de qualquer motivo que esconde os avisos de baixa prioridade (lib/quiet.ts › hush) */
  quiet: boolean
  dragging: boolean
  /** painel aberto */
  open: boolean
  /** outro cartão ou aviso na tela, em qualquer das janelas */
  busy: boolean
}

/** Dá para mostrar o cartão agora? */
export function newsFree(m: NewsMoment): boolean {
  return !m.game && !m.inCall && !m.thin && !m.quiet && !m.dragging && !m.open && !m.busy
}

export const newsTitle = (version: string) => `Notch atualizado para a ${version}`
export const newsCount = (count: number) => (count === 1 ? '1 novidade' : `${count} novidades`)

/** "24/12/2026" (sem passar por Date: o fuso mudaria o dia) */
export const newsDate = (date: string) => date.split('-').reverse().join('/')

/** Os itens por grupo, na ordem em que os grupos aparecem */
export function newsGroups(items: readonly NewsItem[]): { group: string; items: NewsItem[] }[] {
  const groups = new Map<string, NewsItem[]>()
  for (const item of items) groups.set(item.group, [...(groups.get(item.group) ?? []), item])
  return [...groups].map(([group, list]) => ({ group, items: list }))
}
