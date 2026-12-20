// Histórico de aberturas da busca da aba Apps: quantas vezes cada app foi aberto e quando foi a última.
// Só serve para desempatar a busca (searchApps em lib/apps.ts): o uso nunca põe na frente um app que casa pior com o texto.
// Fica só neste aparelho (localStorage), só o AppID e dois números; nada vai ao host e o celular (useRemote) nem lê nem grava.

export const LAUNCH_HISTORY_KEY = 'notch.launchHistory.v1'
/** quantos apps o histórico guarda: passando disso, sai o que foi aberto há mais tempo */
export const LAUNCH_HISTORY_MAX = 200

export interface LaunchEntry {
  /** AppID do app (o mesmo `id` de StartApp) */
  id: string
  /** quantas vezes foi aberto pela busca ou pelos fixados */
  n: number
  /** quando foi a última (ms desde 1970) */
  last: number
}

/** O que a busca precisa para desempatar: AppID → uso */
export type LaunchUsage = ReadonlyMap<string, Pick<LaunchEntry, 'n' | 'last'>>

export const NO_USAGE: LaunchUsage = new Map()

/** Lê o que está guardado; texto inválido, entradas quebradas e repetidas são descartados (nunca lança) */
export function parseHistory(raw: string | null | undefined): LaunchEntry[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  const seen = new Set<string>()
  const out: LaunchEntry[] = []
  for (const item of data) {
    if (!item || typeof item !== 'object') continue
    const { id, n, last } = item as Record<string, unknown>
    if (typeof id !== 'string' || !id || seen.has(id)) continue
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 1) continue
    if (typeof last !== 'number' || !Number.isFinite(last)) continue
    seen.add(id)
    out.push({ id, n: Math.floor(n), last })
  }
  return trim(out)
}

/** Fica com os LAUNCH_HISTORY_MAX abertos mais recentemente */
function trim(list: LaunchEntry[]): LaunchEntry[] {
  if (list.length <= LAUNCH_HISTORY_MAX) return list
  return [...list].sort((a, b) => b.last - a.last).slice(0, LAUNCH_HISTORY_MAX)
}

/** Registra uma abertura: soma 1 ao app (ou o cria) e marca o instante. Não altera a lista de entrada */
export function recordLaunch(list: readonly LaunchEntry[], id: string, now: number): LaunchEntry[] {
  if (!id) return list as LaunchEntry[]
  const found = list.find((e) => e.id === id)
  const next = found ? list.map((e) => (e.id === id ? { id, n: e.n + 1, last: now } : e)) : [...list, { id, n: 1, last: now }]
  return trim(next)
}

/** AppID → uso, para o desempate da busca */
export function toUsage(list: readonly LaunchEntry[]): LaunchUsage {
  return new Map(list.map((e) => [e.id, { n: e.n, last: e.last }]))
}

/**
 * Compara dois apps de mesma nota de texto: mais abertos primeiro; empate no número, o aberto mais recentemente; quem nunca foi aberto vem depois.
 * Devolve 0 quando o uso não separa (a busca segue com o tamanho e a ordem alfabética do nome).
 */
export function compareUsage(a: string, b: string, usage: LaunchUsage): number {
  const ua = usage.get(a)
  const ub = usage.get(b)
  return (ub?.n ?? 0) - (ua?.n ?? 0) || (ub?.last ?? 0) - (ua?.last ?? 0)
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

const defaultStore = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null // armazenamento bloqueado
  }
}

/** Lê o histórico guardado (vazio se não houver ou se o armazenamento estiver bloqueado) */
export function loadHistory(store: Store | null = defaultStore()): LaunchEntry[] {
  try {
    return parseHistory(store?.getItem(LAUNCH_HISTORY_KEY))
  } catch {
    return []
  }
}

/** Guarda o histórico; se o armazenamento recusar (cheio, bloqueado), segue sem guardar */
export function saveHistory(list: readonly LaunchEntry[], store: Store | null = defaultStore()): void {
  try {
    store?.setItem(LAUNCH_HISTORY_KEY, JSON.stringify(list))
  } catch {
    // sem histórico nesta sessão: a busca volta a só olhar o texto
  }
}
