import { pendingExpired, SHARE_DB, SHARE_KEY, SHARE_STORE } from './share-logic'

// IndexedDB `notch-share` (store `pending`, um registro): o service worker grava o que o Android compartilhou (POST ./compartilhar); a página
// lê, manda e apaga. O registro leva os File de verdade ({ at, title, text, url, files: File[] }) e some depois de mandar, ao cancelar ou em 30 min.
// O sw.js repete SHARE_DB, SHARE_STORE e SHARE_KEY de share-logic.ts (ele não importa módulos).

export interface StoredShare {
  at: number
  title: string
  text: string
  url: string
  files: File[]
}

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null)
    const request = indexedDB.open(SHARE_DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(SHARE_STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
}

const done = <T,>(request: IDBRequest<T>) =>
  new Promise<T | null>((resolve) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })

/** O que está guardado e ainda vale (vencido é apagado e vira null) */
export async function loadShare(now = Date.now()): Promise<StoredShare | null> {
  const db = await open()
  if (!db) return null
  try {
    const raw = (await done(db.transaction(SHARE_STORE, 'readonly').objectStore(SHARE_STORE).get(SHARE_KEY))) as Partial<StoredShare> | null
    if (!raw || typeof raw !== 'object' || typeof raw.at !== 'number') return null
    if (pendingExpired(raw.at, now)) {
      await clearShare()
      return null
    }
    return {
      at: raw.at,
      title: typeof raw.title === 'string' ? raw.title : '',
      text: typeof raw.text === 'string' ? raw.text : '',
      url: typeof raw.url === 'string' ? raw.url : '',
      files: Array.isArray(raw.files) ? raw.files.filter((f): f is File => typeof Blob !== 'undefined' && f instanceof Blob).slice(0, 50) : [],
    }
  } catch {
    return null
  } finally {
    db.close()
  }
}

export async function clearShare(): Promise<void> {
  const db = await open()
  if (!db) return
  try {
    await done(db.transaction(SHARE_STORE, 'readwrite').objectStore(SHARE_STORE).delete(SHARE_KEY))
  } catch {
    // já era
  } finally {
    db.close()
  }
}
