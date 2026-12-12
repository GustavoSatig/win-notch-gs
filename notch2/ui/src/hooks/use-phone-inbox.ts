import { useCallback, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { inboxCard, parsePhoneInbox, INBOX_FILE_CARD_MS, type PhoneInboxItem } from '../lib/phone-inbox'

// O que o celular mandou para o PC: o host manda phoneInbox (lista) no ready e a cada mudança. Fica no módulo.
// Link esperando = cartão até responder (o host vence em 2 min). Arquivo guardado = cartão por INBOX_FILE_CARD_MS a partir do momento
// em que ESTA interface viu o item mudar (o relógio do host não entra). Fechar o cartão no × só some o cartão; o link continua esperando no host
interface Snapshot {
  items: PhoneInboxItem[]
  /** itens cujo cartão o usuário fechou aqui */
  closed: ReadonlySet<string>
  /** `${id}|${state}` -> quando a interface viu esse estado */
  shownAt: ReadonlyMap<string, number>
  /** relógio da última publicação (o render não chama Date.now) */
  now: number
}

let snapshot: Snapshot = { items: [], closed: new Set(), shownAt: new Map(), now: 0 }
let timer = 0
const listeners = new Set<() => void>()
const publish = (next: Omit<Snapshot, 'now'>) => {
  snapshot = { ...next, now: Date.now() }
  listeners.forEach((l) => l())
}

onHostMessage((message) => {
  if (message.type !== 'phoneInbox') return
  const items = parsePhoneInbox(message)
  const shownAt = new Map(snapshot.shownAt)
  const now = Date.now()
  let fresh = false
  for (const i of items) {
    const key = `${i.id}|${i.state}`
    if (!shownAt.has(key)) {
      shownAt.set(key, now)
      if (i.kind === 'file' && (i.state === 'saved' || i.state === 'failed')) fresh = true
    }
  }
  // lembra só dos itens que ainda estão na lista
  const alive = new Set(items.map((i) => i.id))
  for (const key of [...shownAt.keys()]) if (!alive.has(key.split('|')[0])) shownAt.delete(key)
  const closed = new Set([...snapshot.closed].filter((id) => alive.has(id)))
  publish({ items, closed, shownAt })
  if (fresh) {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => publish(snapshot), INBOX_FILE_CARD_MS + 50)
  }
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Cartão do que chegou do celular e as respostas dele */
export function usePhoneInbox() {
  const snap = useSyncExternalStore(subscribe, () => snapshot)
  const card = inboxCard(snap.items, snap.closed, snap.shownAt, snap.now)
  const act = useCallback((id: string, action: 'open' | 'copy' | 'dismiss' | 'reveal') => send({ type: 'phoneInboxAct', id, action }), [])
  const hide = useCallback((id: string) => publish({ ...snapshot, closed: new Set([...snapshot.closed, id]) }), [])
  return { card, act, hide }
}
