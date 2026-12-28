import { useEffect, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { createNotesStore, type NotesSnapshot, type NotesStore } from '../lib/notes-store'
import { onSurfaceEvent } from '../lib/surface-docs'

// Um store só para o notch inteiro (módulo): o timer de gravação não pode morrer com o painel. A lógica fica em lib/notes-store.ts
const store: NotesStore = createNotesStore({
  send,
  now: () => Date.now(),
  after: (fn, ms) => window.setTimeout(fn, ms),
  cancel: (handle) => window.clearTimeout(handle as number),
})

export type NotesActions = Pick<NotesStore, 'setText' | 'flush' | 'flushAll' | 'leave' | 'settle' | 'newNote' | 'remove' | 'quickSave' | 'load'>

const actions: NotesActions = {
  setText: store.setText,
  flush: store.flush,
  flushAll: store.flushAll,
  leave: store.leave,
  settle: store.settle,
  newNote: store.newNote,
  remove: store.remove,
  quickSave: store.quickSave,
  load: store.load,
}

/**
 * Notas rápidas (capacidade `notes`): assina o host, pede a lista uma vez e grava o que estiver à espera quando a janela some (ocultar, fechar).
 * Usar uma vez, no topo do notch; sem a capacidade (host antigo, Linux, celular) não pede nada e a lista fica vazia
 */
export function useNotes(enabled: boolean): { notes: NotesSnapshot; actions: NotesActions } {
  const notes = useSyncExternalStore(store.subscribe, store.getSnapshot)

  useEffect(() => {
    if (!enabled) return
    const off = onHostMessage(store.onHostMessage)
    store.load()
    const onHidden = () => {
      if (document.visibilityState === 'hidden') store.flushAll()
    }
    document.addEventListener('visibilitychange', onHidden)
    const offPageHide = onSurfaceEvent('pagehide', () => store.flushAll()) // a principal e a janela do dock
    return () => {
      off()
      document.removeEventListener('visibilitychange', onHidden)
      offPageHide()
    }
  }, [enabled])

  return { notes, actions }
}
