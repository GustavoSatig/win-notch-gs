import { scopeToNoteId } from './phone-logic'

// Limpeza da bandeja de avisos com o app aberto (service worker: phone-public/sw.js):
//  · a cada resumo (ou estado) do note, fecha o aviso de pedido cujo pedido já não está aberto (respondido no PC, em outro aparelho, ou passou do prazo);
//  · abrir a folha de uma sessão que terminou fecha o aviso dela.
// Só olha os registros do service worker deste note (a raiz é o note do painel; ./n/<id>/ são os outros) e só avisos de pedido (sem `kind`): texto do PC, arquivo,
// teste e "terminou" não são desta limpeza. Nada do texto do aviso é lido nem guardado: só os ids opacos `r` e `id` e a hora em que ele foi mostrado.

/** Aviso mais novo que isto não é fechado: o resumo que chegou agora pode ser mais velho que o push (rede devagar) e ainda não listar o pedido */
export const CLEANUP_MIN_AGE_MS = 5000

/** De qual note é a limpeza: o id dele e se é o note do painel (o do endereço aberto: usa o service worker da raiz) */
export interface CleanupNote {
  id: string
  panel: boolean
}

type Container = Pick<ServiceWorkerContainer, 'getRegistrations'>

const defaultContainer = (): Container | undefined => (typeof navigator === 'undefined' ? undefined : navigator.serviceWorker)

/** O registro é do service worker deste note? (escopo ./n/<id>/ pelo id; a raiz só vale para o note do painel) */
export function registrationBelongs(scope: string, note: CleanupNote): boolean {
  const id = scopeToNoteId(scope)
  return id !== null ? id === note.id : note.panel
}

/** Aviso de pedido (o do Claude, "Não deu" ou "Respondido no PC"): sem `kind` e com o id do pedido mais recente (`r`) ou do único (`id`) */
function requestIds(data: unknown): string[] | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  if (d.kind !== undefined) return null
  const ids = [d.r, d.id].filter((v): v is string => typeof v === 'string' && v !== '')
  return ids.length > 0 ? ids : null
}

/**
 * Decide se um aviso da bandeja deve ser fechado: é aviso de pedido, nenhum dos pedidos dele (`r`, `id`) está aberto e ele não é novo demais.
 * `age` = há quanto tempo o aviso foi mostrado (ms; desconhecido = antigo).
 */
export function shouldCloseRequestNotice(data: unknown, open: ReadonlySet<string>, age: number): boolean {
  const ids = requestIds(data)
  if (!ids || age < CLEANUP_MIN_AGE_MS) return false
  return ids.every((id) => !open.has(id))
}

/**
 * Fecha os avisos de pedido deste note cujo pedido já não está aberto. `open` = os ids dos pedidos que o resumo (ou o estado) acabou de listar. Devolve quantos fechou.
 * Qualquer falha (sem service worker, sem bandeja) deixa tudo como está.
 */
export async function closeGoneRequestNotices(note: CleanupNote, open: ReadonlySet<string>, container: Container | undefined = defaultContainer(), now: number = Date.now()): Promise<number> {
  if (!container || typeof container.getRegistrations !== 'function') return 0
  let closed = 0
  try {
    for (const registration of await container.getRegistrations()) {
      if (!registrationBelongs(registration.scope, note)) continue
      for (const shown of await registration.getNotifications()) {
        const shownAt = (shown as { timestamp?: unknown }).timestamp // a hora em que o aviso foi mostrado (o tipo do navegador no TS não traz)
        const age = typeof shownAt === 'number' && shownAt > 0 ? now - shownAt : Infinity
        if (shouldCloseRequestNotice(shown.data, open, age)) {
          shown.close()
          closed++
        }
      }
    }
  } catch {
    // sem bandeja para consultar: os avisos ficam até ele dispensar
  }
  return closed
}

/** Abriu a folha de uma sessão que terminou: fecha o aviso dela (o de "terminou" com a mesma chave `s`) em qualquer registro deste note. Devolve quantos fechou */
export async function closeSessionNotice(note: CleanupNote, key: string, container: Container | undefined = defaultContainer()): Promise<number> {
  if (!key || !container || typeof container.getRegistrations !== 'function') return 0
  let closed = 0
  try {
    for (const registration of await container.getRegistrations()) {
      if (!registrationBelongs(registration.scope, note)) continue
      for (const shown of await registration.getNotifications()) {
        const data = shown.data as Record<string, unknown> | null
        if (data && data.kind === 'done' && data.s === key) {
          shown.close()
          closed++
        }
      }
    }
  } catch {
    // sem bandeja para consultar: o aviso fica até ele dispensar
  }
  return closed
}
