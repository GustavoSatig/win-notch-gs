// Notificações por app do dock (Ajustes › Modo › "Notificações no selo"): a lista que o host manda (dockNotifList) e o mapa manual
// id do app no banco da Central -> app do dock. Só funções puras (testadas em tools/testes/dock-notif-mapa.test.mjs).
// Privacidade: só o nome do app e o número; o texto das notificações nunca passa por aqui.

/** unmatched = sem ícone no dock; auto = casou sozinho; mapped = associado por você; forgotten = esquecido por você */
export type NotifAppState = 'unmatched' | 'auto' | 'mapped' | 'forgotten'

export interface NotifApp {
  /** id do app no banco da Central (AUMID ou o que o app escolheu) */
  id: string
  /** nome legível, ou '' (a interface mostra o id) */
  name: string
  /** notificações pendentes; 0 = entrada do mapa sem pendência agora */
  count: number
  state: NotifAppState
  /** chave do app do dock (auto e mapped; mapped pode apontar para app que não está no dock agora); null nos outros */
  target: string | null
  /** unmatched que tem app no Menu Iniciar: dá para fixar no dock */
  pinnable?: boolean
}

/** App do dock que pode receber o selo */
export interface NotifTarget {
  key: string
  name: string
  /** chave 'app:*' do ícone (useAppIcons) */
  icon: string | null
}

export interface NotifList {
  /** há leitura agora (senão o host está pausado: Modo Jogo, tela cheia ou dock fora da tela) */
  available: boolean
  /** o mapa tem o máximo de entradas */
  full: boolean
  apps: NotifApp[]
  targets: NotifTarget[]
}

export const NOTIF_APPS_MAX = 100
export const NOTIF_TARGETS_MAX = 60
const TEXT_MAX = 300
const TARGET_MAX = 1100 // chave do app do dock guardada no mapa (até 1024)
const STATES: readonly NotifAppState[] = ['unmatched', 'auto', 'mapped', 'forgotten']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown, max: number): string | null => (typeof value === 'string' && value.length <= max ? value : null)

function parseApp(raw: unknown): NotifApp | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id, TEXT_MAX)
  const count = raw.count
  if (!id || typeof count !== 'number' || !Number.isInteger(count) || count < 0) return null
  if (typeof raw.state !== 'string' || !STATES.includes(raw.state as NotifAppState)) return null
  const state = raw.state as NotifAppState
  let target: string | null = null
  if (raw.target !== undefined && raw.target !== null) {
    target = text(raw.target, TARGET_MAX)
    if (target === null) return null // alvo que não é texto: item inválido
  }
  const name = typeof raw.name === 'string' ? raw.name.slice(0, TEXT_MAX) : ''
  const app: NotifApp = { id, name, count, state, target }
  if (raw.pinnable === true) app.pinnable = true
  return app
}

function parseTarget(raw: unknown): NotifTarget | null {
  if (!isRecord(raw)) return null
  const key = text(raw.key, TEXT_MAX)
  if (!key) return null
  return { key, name: typeof raw.name === 'string' ? raw.name.slice(0, TEXT_MAX) : '', icon: text(raw.icon, TEXT_MAX) }
}

/** Mensagem `dockNotifList` do host → lista limpa. Exige `apps` e `targets` como listas; item inválido sai, o resto entra; null = mensagem mal formada (ignorada) */
export function parseNotifList(msg: unknown): NotifList | null {
  if (!isRecord(msg) || !Array.isArray(msg.apps) || !Array.isArray(msg.targets)) return null
  const apps: NotifApp[] = []
  for (const raw of msg.apps) {
    const app = parseApp(raw)
    if (app) apps.push(app)
    if (apps.length >= NOTIF_APPS_MAX) break
  }
  const targets: NotifTarget[] = []
  for (const raw of msg.targets) {
    const target = parseTarget(raw)
    if (target) targets.push(target)
    if (targets.length >= NOTIF_TARGETS_MAX) break
  }
  return { available: msg.available === true, full: msg.full === true, apps, targets }
}

/** Texto do chip na linha "Notificações no selo": "N sem ícone" (âmbar) se há app pendente sem ícone; "Apps" (neutro) se há algo para mostrar; null = nada */
export function notifChipLabel(list: NotifList | null): string | null {
  if (!list) return null
  const unmatched = list.apps.filter((app) => app.state === 'unmatched' && app.count > 0).length
  if (unmatched > 0) return `${unmatched} sem ícone`
  return list.apps.length > 0 ? 'Apps' : null
}

/** O chip chama atenção (âmbar) quando há app pendente sem ícone */
export const notifChipUrgent = (list: NotifList | null): boolean => (list ? list.apps.some((app) => app.state === 'unmatched' && app.count > 0) : false)

/** Nome para mostrar: o nome legível ou, sem ele, o id */
export const notifAppLabel = (app: NotifApp): string => app.name || app.id

/** Nome do app do dock de uma chave; null = a chave não está no dock agora */
export function notifTargetName(list: NotifList, key: string | null): string | null {
  if (!key) return null
  return list.targets.find((target) => target.key === key)?.name || null
}

/** Quem pede a lista ao host: o chip e a folha usam a mesma lista ao mesmo tempo. O primeiro assinante manda `on(true)` e o último, `on(false)`.
 *  Devolve `subscribe()`, que devolve o `unsubscribe` (chamar duas vezes não conta duas vezes) */
export function createNotifWatch(on: (value: boolean) => void): () => () => void {
  let subscribers = 0
  return () => {
    subscribers++
    if (subscribers === 1) on(true)
    let done = false
    return () => {
      if (done) return
      done = true
      subscribers--
      if (subscribers === 0) on(false)
    }
  }
}
