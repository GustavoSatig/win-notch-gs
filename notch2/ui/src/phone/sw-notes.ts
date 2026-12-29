import type { PanelNote } from './panel-store'

// Notes do painel para o service worker (public/sw.js). O sw.js roda fora da página e precisa de duas coisas dos notes: o nome (título do
// aviso "<nome> · Claude precisa de você") e o Bearer (Permitir/Negar direto da notificação). Guarda no IndexedDB da mesma origem: mesmo
// nível de segurança do localStorage do painel (qualquer script da origem lê os dois; o CSP `default-src 'self'` é a defesa).
// A lista inteira é regravada a cada mudança do painel: o note que sai do painel (ou o token trocado) sai daqui na mesma hora.
// O sw.js repete estes três nomes (ele é um arquivo solto, sem build): o teste confere que são iguais.

export const SW_DB_NAME = 'notch-phone'
export const SW_DB_VERSION = 1
export const SW_STORE = 'notes'

/** O que o service worker lê de cada note */
export interface SwNote {
  id: string
  host: string
  label: string
  token: string
  /** false = o aparelho desligou os avisos deste note (o service worker não recria a inscrição sozinho). Só vai quando o painel sabe */
  wantPush?: boolean
  /** false = sem conteúdo nos avisos deste note. Ausente = ligado */
  noticeText?: boolean
}

/** Só os notes com conexão (o "sem Tailscale" não tem endereço nem token). Os ajustes só entram quando existem: sem eles o registro é o de sempre */
export function swNotes(notes: readonly PanelNote[]): SwNote[] {
  const out: SwNote[] = []
  for (const n of notes) {
    if (n.kind !== 'tailnet') continue
    out.push({ id: n.id, host: n.host, label: n.label, token: n.token, ...(n.wantPush !== undefined ? { wantPush: n.wantPush } : {}), ...(n.noticeText !== undefined ? { noticeText: n.noticeText } : {}) })
  }
  return out
}

/** Troca o conteúdo do IndexedDB pela lista dos notes. false = sem IndexedDB ou com erro (o aviso então sai sem nome e sem ações) */
export function syncSwNotes(notes: readonly PanelNote[], factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB): Promise<boolean> {
  return new Promise((resolve) => {
    if (!factory) return resolve(false)
    try {
      const open = factory.open(SW_DB_NAME, SW_DB_VERSION)
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(SW_STORE)) open.result.createObjectStore(SW_STORE, { keyPath: 'id' })
      }
      open.onerror = () => resolve(false)
      open.onsuccess = () => {
        const db = open.result
        const finish = (ok: boolean) => {
          db.close()
          resolve(ok)
        }
        try {
          const tx = db.transaction(SW_STORE, 'readwrite')
          const store = tx.objectStore(SW_STORE)
          store.clear()
          for (const note of swNotes(notes)) store.put(note)
          tx.oncomplete = () => finish(true)
          tx.onerror = () => finish(false)
          tx.onabort = () => finish(false)
        } catch {
          finish(false)
        }
      }
    } catch {
      resolve(false)
    }
  })
}
