import { SLOW_RTT_MS } from './link-health'

// Ver como está a conexão (lógica pura, testada em tools/testes/conexao-diagnostico.test.mjs): lê a resposta de GET /api/link, escreve o selo do detalhe do note
// ("Direta · 38 ms", "Pelo relé (São Paulo) · 640 ms") e monta a lista de conferência da folha "Conexão" com o que fazer em cada item.
// A ponte só manda códigos (caminho, código do relé e três verdadeiros/falsos): nunca IP, nome de aparelho nem login.

export type LinkPath = 'direct' | 'relay' | 'unknown'

export interface LinkInfo {
  path: LinkPath
  /** Código do relé do Tailscale (`sao`), só quando o caminho é pelo relé */
  region: string | null
  checks: { notch: boolean; api: boolean; mirror: boolean }
}

/** Tempo entre atualizações do selo com o detalhe aberto */
export const LINK_REFRESH_MS = 30000

const REGION_RE = /^[a-z0-9-]{2,12}$/
const PATHS: readonly string[] = ['direct', 'relay', 'unknown']

/** Resposta de GET /api/link conferida campo a campo; fora do formato = null (o selo fica "—") */
export function parseLink(json: unknown): LinkInfo | null {
  if (typeof json !== 'object' || json === null) return null
  const data = json as { path?: unknown; region?: unknown; checks?: unknown }
  if (typeof data.path !== 'string' || !PATHS.includes(data.path)) return null
  const checks = data.checks as { notch?: unknown; api?: unknown; mirror?: unknown } | null | undefined
  if (typeof checks !== 'object' || checks === null) return null
  if (typeof checks.notch !== 'boolean' || typeof checks.api !== 'boolean' || typeof checks.mirror !== 'boolean') return null
  const region = typeof data.region === 'string' && REGION_RE.test(data.region) ? data.region : null
  return { path: data.path as LinkPath, region: data.path === 'relay' ? region : null, checks: { notch: checks.notch, api: checks.api, mirror: checks.mirror } }
}

/** `sao` vira "São Paulo"; código que não conheço aparece em maiúsculas */
export function regionName(region: string | null): string | null {
  if (!region) return null
  return region === 'sao' ? 'São Paulo' : region.toUpperCase()
}

export type Tone = 'ok' | 'warn' | 'bad' | 'none'

export interface LinkBadgeData {
  text: string
  /** ok = verde (direta) · warn = âmbar (relé) · none = sem dado ("—") */
  tone: Tone
}

const ms = (rtt: number | null): string => (rtt === null ? '' : ` · ${Math.round(rtt)} ms`)

/** Selo do detalhe: "Direta · 38 ms" (verde), "Pelo relé (São Paulo) · 640 ms" (âmbar) ou "—" */
export function linkBadge(info: LinkInfo | null, rtt: number | null): LinkBadgeData {
  if (!info || info.path === 'unknown') return { text: '—', tone: 'none' }
  if (info.path === 'direct') return { text: `Direta${ms(rtt)}`, tone: 'ok' }
  const name = regionName(info.region)
  return { text: `Pelo relé${name ? ` (${name})` : ''}${ms(rtt)}`, tone: 'warn' }
}

// ---------- lista de conferência ----------

/** Como a última consulta ao PC terminou: loading = ainda não terminou · ok · network = nada chegou · starting = o PC responde mas a ponte está subindo · error = resposta fora do esperado */
export type LinkFetch = 'loading' | 'ok' | 'network' | 'starting' | 'error'

export interface CheckContext {
  /** a internet do aparelho (use-online) */
  online: boolean
  fetch: LinkFetch
  info: LinkInfo | null
  /** mediana dos últimos tempos de resposta (ms) */
  rtt: number | null
  /** MIUI, HyperOS ou aparelho Xiaomi (o sistema mata o Tailscale em segundo plano) */
  miui: boolean
}

export type CheckStatus = 'ok' | 'warn' | 'bad' | 'unknown'

export interface CheckItem {
  id: 'phone' | 'tailscale' | 'path' | 'notch' | 'api' | 'screen'
  label: string
  status: CheckStatus
  /** o que a linha diz ("Direta · 38 ms") */
  detail: string
  /** o que fazer; vazio quando está tudo certo */
  hint: string
}

export const HINT_OFFLINE = 'Ligue o Wi-Fi ou os dados móveis do celular.'
export const HINT_TAILSCALE = 'Abra o app do Tailscale neste celular e confira se está conectado.'
export const HINT_MIUI = 'Tailscale: VPN sempre ativa e bateria sem restrição (Configurações do Android).'
export const HINT_RELAY = 'Normal no 4G. No mesmo Wi-Fi costuma ficar direta.'
export const HINT_NOTCH = 'Abra o notch no PC (Menu Iniciar › Notch).'
export const HINT_API = 'No PC: Ajustes › Sobre › API local (scripts e atalhos).'
export const HINT_SCREEN = 'Precisa do notch aberto e da API local ligada no PC.'
export const HINT_STARTING = 'O PC está ligado; a ponte do notch está reiniciando. Tente de novo em instantes.'

/** Lista de conferência da folha "Conexão": celular online · Tailscale do celular · caminho e tempo · notch aberto · API local · ver/controlar a tela */
export function buildChecks(ctx: CheckContext): CheckItem[] {
  const reached = ctx.fetch === 'ok' && ctx.info !== null
  const answered = reached || ctx.fetch === 'starting' || ctx.fetch === 'error' // o PC respondeu (a ponte pode estar subindo, ou ser de uma versão sem esta rota)
  const items: CheckItem[] = []

  items.push(ctx.online ? { id: 'phone', label: 'Celular online', status: 'ok', detail: 'Com internet', hint: '' } : { id: 'phone', label: 'Celular online', status: 'bad', detail: 'Sem internet', hint: HINT_OFFLINE })

  if (answered) items.push({ id: 'tailscale', label: 'Tailscale do celular', status: 'ok', detail: 'Chegou ao PC', hint: ctx.miui && (ctx.rtt ?? 0) > SLOW_RTT_MS ? HINT_MIUI : '' })
  else if (ctx.fetch === 'loading') items.push({ id: 'tailscale', label: 'Tailscale do celular', status: 'unknown', detail: 'Conferindo…', hint: '' })
  else items.push({ id: 'tailscale', label: 'Tailscale do celular', status: ctx.online ? 'bad' : 'unknown', detail: ctx.online ? 'Nenhum PC respondeu' : '—', hint: ctx.online ? (ctx.miui ? `${HINT_TAILSCALE} ${HINT_MIUI}` : HINT_TAILSCALE) : '' })

  const badge = linkBadge(reached ? ctx.info : null, ctx.rtt)
  if (!reached) items.push({ id: 'path', label: 'Caminho e tempo', status: 'unknown', detail: ctx.fetch === 'loading' ? 'Conferindo…' : '—', hint: ctx.fetch === 'starting' ? HINT_STARTING : '' })
  else if (ctx.info?.path === 'relay') items.push({ id: 'path', label: 'Caminho e tempo', status: 'warn', detail: badge.text, hint: HINT_RELAY })
  else if (ctx.info?.path === 'direct') items.push({ id: 'path', label: 'Caminho e tempo', status: (ctx.rtt ?? 0) > SLOW_RTT_MS ? 'warn' : 'ok', detail: badge.text, hint: '' })
  else items.push({ id: 'path', label: 'Caminho e tempo', status: 'unknown', detail: `Não deu para saber${ms(ctx.rtt)}`, hint: '' })

  const known = reached ? ctx.info?.checks : undefined
  const notch = known?.notch
  const api = known?.api
  items.push(
    known ? { id: 'notch', label: 'Notch aberto', status: notch ? 'ok' : 'bad', detail: notch ? 'Aberto' : 'Fechado', hint: notch ? '' : HINT_NOTCH } : { id: 'notch', label: 'Notch aberto', status: 'unknown', detail: '—', hint: '' },
    known ? { id: 'api', label: 'API local', status: api ? 'ok' : 'bad', detail: api ? 'Ligada' : 'Desligada', hint: api ? '' : HINT_API } : { id: 'api', label: 'API local', status: 'unknown', detail: '—', hint: '' },
    known
      ? { id: 'screen', label: 'Ver e controlar a tela', status: notch && api ? 'ok' : 'bad', detail: notch && api ? 'Disponível' : 'Indisponível', hint: notch && api ? '' : HINT_SCREEN }
      : { id: 'screen', label: 'Ver e controlar a tela', status: 'unknown', detail: '—', hint: '' },
  )
  return items
}

/** Aparelho Xiaomi com MIUI ou HyperOS (mata o Tailscale em segundo plano): pelo user-agent */
export function isMiui(userAgent: string): boolean {
  return /MIUI|HyperOS|Xiaomi|POCO|Redmi/i.test(userAgent)
}
