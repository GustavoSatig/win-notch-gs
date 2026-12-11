// Notificações do Windows nos Avisos (sino › Windows): a lista que o host manda (notifFeed) com título e texto das notificações pendentes
// na Central do Windows. Só funções puras (testadas em tools/testes/notif-feed.test.mjs).
// Privacidade: título e texto só vivem na memória desta tela. Nada vai para localStorage, sessionStorage, disco, console nem rede
// (o lib/notices.ts guarda os avisos do notch no localStorage: a lista do Windows NUNCA entra nele).

/** off = ajuste desligado ou vigia parado | game = Modo Jogo | fullscreen = app em tela cheia | error = a primeira leitura falhou */
export type NotifFeedReason = 'off' | 'game' | 'fullscreen' | 'error'

export interface NotifItem {
  /** Notification.Id: só dígitos */
  id: string
  /** id do app no banco (AUMID ou o que o app escolheu) */
  app: string
  /** '' = o host não conseguiu ler o texto (a tela mostra "Notificação sem texto") */
  title: string
  body: string
  /** hora de chegada (ms desde 1970), ou null */
  at: number | null
}

export interface NotifFeedApp {
  id: string
  /** nome legível, ou '' (a tela mostra o id) */
  name: string
  /** chave do app no dock (casou sozinho ou pelo mapa manual); null = esquecido ou sem casar */
  key: string | null
  /** id do app no Menu Iniciar (dá para abrir); null = não achou */
  startId: string | null
  /** chave 'app:*' do ícone (cache de ícones dos Apps); null = sem ícone, a tela usa a letra */
  icon: string | null
  /** notificações visíveis (sem as ocultas) */
  count: number
}

export interface NotifFeed {
  /** há leitura agora (senão `reason` diz por que o host está parado) */
  available: boolean
  reason: NotifFeedReason | null
  items: NotifItem[]
  apps: NotifFeedApp[]
  /** havia mais notificações do que o host carrega (as 100 mais novas) */
  truncated: boolean
  /** quantas ocultas ainda estão pendentes na Central ("Mostrar ocultas") */
  hidden: number
}

/** Um app com as notificações dele, mais novas primeiro */
export interface NotifGroup {
  app: NotifFeedApp
  items: NotifItem[]
}

export const NOTIF_ITEMS_MAX = 100
export const NOTIF_APPS_MAX = 100
export const NOTIF_HIDE_BATCH_MAX = 100 // ids por pedido de ocultar (o host recusa mais que isso)
const ID_MAX = 256
const TITLE_MAX = 200
const BODY_MAX = 600
const REASONS: readonly NotifFeedReason[] = ['off', 'game', 'fullscreen', 'error']
const DIGITS = /^\d{1,19}$/

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown, max: number): string | null => (typeof value === 'string' && value.length <= max ? value : null)

function parseItem(raw: unknown): NotifItem | null {
  if (!isRecord(raw)) return null
  const id = typeof raw.id === 'string' && DIGITS.test(raw.id) ? raw.id : null
  const app = text(raw.app, ID_MAX)
  if (!id || !app) return null
  const at = typeof raw.at === 'number' && Number.isFinite(raw.at) && raw.at > 0 ? raw.at : null
  return {
    id,
    app,
    title: typeof raw.title === 'string' ? raw.title.slice(0, TITLE_MAX) : '',
    body: typeof raw.body === 'string' ? raw.body.slice(0, BODY_MAX) : '',
    at,
  }
}

function parseApp(raw: unknown): NotifFeedApp | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id, ID_MAX)
  const count = raw.count
  if (!id || typeof count !== 'number' || !Number.isInteger(count) || count < 0) return null
  return {
    id,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : '',
    key: text(raw.key, 1100),
    startId: text(raw.startId, 1100),
    icon: text(raw.icon, 1200),
    count,
  }
}

/** Mensagem `notifFeed` do host → lista limpa. Exige `items` e `apps` como listas; item inválido sai, o resto entra; null = mensagem mal formada (ignorada).
 *  Sem leitura (`available` falso) a lista vem vazia, mesmo que a mensagem traga itens */
export function parseNotifFeed(msg: unknown): NotifFeed | null {
  if (!isRecord(msg) || !Array.isArray(msg.items) || !Array.isArray(msg.apps)) return null
  const available = msg.available === true
  const reason = typeof msg.reason === 'string' && REASONS.includes(msg.reason as NotifFeedReason) ? (msg.reason as NotifFeedReason) : null
  const items: NotifItem[] = []
  const apps: NotifFeedApp[] = []
  if (available) {
    for (const raw of msg.items) {
      const item = parseItem(raw)
      if (item) items.push(item)
      if (items.length >= NOTIF_ITEMS_MAX) break
    }
    for (const raw of msg.apps) {
      const app = parseApp(raw)
      if (app) apps.push(app)
      if (apps.length >= NOTIF_APPS_MAX) break
    }
  }
  const hidden = typeof msg.hidden === 'number' && Number.isInteger(msg.hidden) && msg.hidden > 0 ? msg.hidden : 0
  return { available, reason: available ? null : (reason ?? 'off'), items, apps, truncated: available && msg.truncated === true, hidden }
}

/** Id mais novo primeiro: compara dígitos como número sem perder precisão (até 19 dígitos) */
const compareIds = (a: string, b: string): number => (a.length !== b.length ? a.length - b.length : a < b ? -1 : a > b ? 1 : 0)

/** Mais novo primeiro: pela hora (sem hora vai para o fim) e, empatando, pelo id */
function newestFirst(a: NotifItem, b: NotifItem): number {
  if (a.at !== b.at) {
    if (a.at === null) return 1
    if (b.at === null) return -1
    return b.at - a.at
  }
  return compareIds(b.id, a.id)
}

/** Os apps da lista que têm essa chave do dock (ou todos com filterKey null) */
const appsOf = (feed: NotifFeed, filterKey: string | null): NotifFeedApp[] => (filterKey === null ? feed.apps : feed.apps.filter((app) => app.key === filterKey))

/** Notificações agrupadas por app, filtradas pela chave do app do dock (null = todas). Grupos pelo item mais novo, itens do mais novo ao mais velho */
export function groupByApp(feed: NotifFeed, filterKey: string | null = null): NotifGroup[] {
  const wanted = new Map(appsOf(feed, filterKey).map((app) => [app.id, app] as const))
  const byApp = new Map<string, NotifItem[]>()
  for (const item of feed.items) {
    if (!wanted.has(item.app)) continue
    const list = byApp.get(item.app)
    if (list) list.push(item)
    else byApp.set(item.app, [item])
  }
  const groups: NotifGroup[] = []
  for (const [id, items] of byApp) {
    const app = wanted.get(id)
    if (app) groups.push({ app, items: items.sort(newestFirst) })
  }
  return groups.sort((a, b) => newestFirst(a.items[0], b.items[0]))
}

/** Quantas notificações aparecem (com o filtro) */
export const feedCount = (feed: NotifFeed | null, filterKey: string | null = null): number => (feed ? groupByApp(feed, filterKey).reduce((sum, g) => sum + g.items.length, 0) : 0)

/** Nome para mostrar: o nome legível ou, sem ele, o id */
export const feedAppName = (app: NotifFeedApp): string => app.name || app.id

/** Nome do app de uma chave do dock na lista; null = a chave não aparece nela */
export function feedKeyName(feed: NotifFeed | null, key: string | null): string | null {
  if (!feed || !key) return null
  const app = feed.apps.find((candidate) => candidate.key === key)
  return app ? feedAppName(app) : null
}

/** Ids de um grupo para ocultar (no máximo NOTIF_HIDE_BATCH_MAX por pedido, que é o limite do host) */
export const groupIds = (group: NotifGroup): string[] => group.items.slice(0, NOTIF_HIDE_BATCH_MAX).map((item) => item.id)

/** Por que a lista está parada (texto da tela); null = não está */
export function pausedText(feed: NotifFeed | null): string | null {
  if (!feed || feed.available) return null
  switch (feed.reason) {
    case 'game':
      return 'Pausado no Modo Jogo: o notch não lê as notificações enquanto você joga.'
    case 'fullscreen':
      return 'Pausado: há um app em tela cheia.'
    case 'error':
      return 'Não consegui ler as notificações do Windows agora. Tento de novo quando chegar outra.'
    default:
      return 'Ligue "Notificações do Windows" em Ajustes › Dock para ver a lista aqui.'
  }
}

/** Texto do título/corpo de uma notificação; o host manda '' quando não leu o texto */
export const itemTitle = (item: NotifItem): string => item.title || 'Notificação sem texto'

/** Pedido válido de ocultar por ids: só dígitos, sem repetir, até o limite do host; null = nada a pedir */
export function hideIds(ids: readonly string[]): string[] | null {
  const clean = [...new Set(ids.filter((id) => DIGITS.test(id)))].slice(0, NOTIF_HIDE_BATCH_MAX)
  return clean.length ? clean : null
}

// "agora", "há 5 min", "há 2 h", "ontem 14:30", "02/12 14:30"
export function whenLabel(at: number, now: Date): string {
  const minutes = Math.round((now.getTime() - at) / 60_000)
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  if (minutes < 6 * 60) return `há ${Math.round(minutes / 60)} h`
  const d = new Date(at)
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (d.toDateString() === now.toDateString()) return time
  if (d.toDateString() === yesterday.toDateString()) return `ontem ${time}`
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${time}`
}
