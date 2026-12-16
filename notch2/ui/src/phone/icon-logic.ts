// Ícones dos apps da lista "Abertos" (lógica pura, sem React nem rede). A tela pede o ícone de cada cartão que aparece; quem busca de verdade é o `load`
// que a tela entrega (phone-api.ts: fetch com o Bearer, porque um <img src> direto não manda o token). Aqui ficam o cache por id, a fila com poucas buscas ao
// mesmo tempo, o que fazer com falha e a limpeza das URLs de blob ao sair da aba. Nada daqui vai para o armazenamento do aparelho: tudo some com a aba.

/** Buscas de ícone ao mesmo tempo (a ponte aguenta 4; aqui ficam poucas para a lista aparecer sem engarrafar a rede do celular) */
export const ICON_CONCURRENCY = 2
/** Tamanho máximo do PNG que a tela aceita (o mesmo limite do host e da ponte) */
export const ICON_MAX_BYTES = 24 * 1024
/** Falha (sem ícone, rede, jogo): depois disto um cartão novo do mesmo app tenta de novo; antes, fica na letra */
export const ICON_RETRY_MS = 60_000

const ID_RE = /^[0-9a-f]{12}$/

export type IconState = { status: 'loading' } | { status: 'ready'; url: string } | { status: 'failed'; at: number }
/** Busca o PNG de um app (id opaco); `null` = não deu (a tela mostra a letra). Nunca deve lançar */
export type IconLoader = (id: string, signal: AbortSignal) => Promise<Blob | null>

export interface IconStore {
  /** Estado de um id (o mesmo objeto até mudar; `undefined` = nunca pedido) */
  get(id: string): IconState | undefined
  /** Um cartão que precisa do ícone: entra na fila (se preciso) e devolve o "não preciso mais" (cartão que sai antes de carregar não gasta busca) */
  want(id: string): () => void
  subscribe(listener: () => void): () => void
  /** A lista mudou: ícones de quem saiu dela são soltos (URL revogada) */
  prune(ids: readonly string[]): void
  /** Sai da aba: revoga todas as URLs, cancela as buscas e esvazia a fila. O objeto continua usável (o React em desenvolvimento monta, desmonta e monta de novo) */
  clear(): void
}

export interface IconStoreOptions {
  load: IconLoader
  limit?: number
  retryMs?: number
  now?: () => number
  makeUrl?: (blob: Blob) => string
  revoke?: (url: string) => void
}

/** Letra do quadrado neutro enquanto o ícone não chega (ou se falhar): a 1ª letra ou número do nome, em maiúscula; sem nenhum, "?" */
export function iconInitial(name: string): string {
  if (typeof name !== 'string') return '?' // nunca desenha objeto ("[object Object]") nem número
  for (const ch of Array.from(name.trim())) {
    if (/[\p{L}\p{N}]/u.test(ch)) return ch.toLocaleUpperCase('pt-BR')
  }
  return '?'
}

export function createIconStore(options: IconStoreOptions): IconStore {
  const limit = Math.max(1, options.limit ?? ICON_CONCURRENCY)
  const retryMs = options.retryMs ?? ICON_RETRY_MS
  const now = options.now ?? (() => Date.now())
  const makeUrl = options.makeUrl ?? ((blob: Blob) => URL.createObjectURL(blob))
  const revoke = options.revoke ?? ((url: string) => URL.revokeObjectURL(url))

  const entries = new Map<string, IconState>()
  const wants = new Map<string, number>()
  const listeners = new Set<() => void>()
  let queue: string[] = []
  let running = 0
  let generation = 0
  let controller = new AbortController()

  const notify = () => {
    for (const listener of [...listeners]) listener()
  }

  const drop = (id: string) => {
    const entry = entries.get(id)
    if (entry?.status === 'ready') revoke(entry.url)
    entries.delete(id)
    queue = queue.filter((queued) => queued !== id)
  }

  const finish = (id: string, gen: number, blob: Blob | null) => {
    if (gen !== generation) return // a aba saiu no meio: nada a guardar (clear já zerou a contagem)
    running -= 1
    if (entries.has(id)) {
      // o id pode ter saído da lista enquanto a busca andava: então o resultado é jogado fora
      let state: IconState = { status: 'failed', at: now() }
      if (blob && blob.size > 0 && blob.size <= ICON_MAX_BYTES) {
        try {
          state = { status: 'ready', url: makeUrl(blob) }
        } catch {
          // sem URL de blob neste navegador: fica na letra
        }
      }
      entries.set(id, state)
      notify()
    }
    pump()
  }

  const pump = () => {
    while (running < limit && queue.length > 0) {
      const id = queue.shift() as string
      if (!((wants.get(id) ?? 0) > 0)) {
        entries.delete(id) // ninguém mais quer: some sem gastar busca
        continue
      }
      running += 1
      const gen = generation
      void options
        .load(id, controller.signal)
        .catch(() => null)
        .then((blob) => finish(id, gen, blob))
    }
  }

  const ensure = (id: string) => {
    const entry = entries.get(id)
    if (entry?.status === 'ready' || entry?.status === 'loading') return
    if (entry?.status === 'failed' && now() - entry.at < retryMs && entry.at <= now()) return
    entries.set(id, { status: 'loading' })
    if (!queue.includes(id)) queue.push(id)
    notify()
    pump()
  }

  return {
    get: (id) => entries.get(id),
    want(id) {
      if (!ID_RE.test(id)) return () => {}
      wants.set(id, (wants.get(id) ?? 0) + 1)
      ensure(id)
      let released = false
      return () => {
        if (released) return
        released = true
        const left = (wants.get(id) ?? 1) - 1
        if (left > 0) wants.set(id, left)
        else wants.delete(id)
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    prune(ids) {
      const keep = new Set(ids)
      let changed = false
      for (const id of [...entries.keys()]) {
        if (keep.has(id)) continue
        drop(id)
        changed = true
      }
      if (changed) notify()
    },
    clear() {
      generation += 1
      controller.abort()
      controller = new AbortController()
      for (const entry of entries.values()) if (entry.status === 'ready') revoke(entry.url)
      entries.clear()
      queue = []
      running = 0
      notify()
    },
  }
}
