import { useEffect, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { createTasksStore, type TasksSnapshot, type TasksStore } from '../lib/tasks-store'
import { onSurfaceEvent } from '../lib/surface-docs'

// Um store só para o notch inteiro (módulo): a gravação e as repetições não podem morrer com o painel. A lógica fica em lib/tasks-store.ts
const store: TasksStore = createTasksStore({
  send,
  now: () => Date.now(),
  after: (fn, ms) => window.setTimeout(fn, ms),
  cancel: (handle) => window.clearTimeout(handle as number),
})

export type TasksActions = Pick<TasksStore, 'add' | 'toggle' | 'edit' | 'remove' | 'up' | 'quickAdd' | 'retry' | 'flushNow' | 'load'>

const actions: TasksActions = {
  add: store.add,
  toggle: store.toggle,
  edit: store.edit,
  remove: store.remove,
  up: store.up,
  quickAdd: store.quickAdd,
  retry: store.retry,
  flushNow: store.flushNow,
  load: store.load,
}

/**
 * Lista de hoje (capacidade `tasks`): assina o host, pede a lista uma vez e manda o que estiver esperando uma repetição quando a janela some (ocultar, fechar).
 * Usar uma vez, no topo do notch; sem a capacidade (host antigo, Linux, celular) não pede nada e a lista fica vazia
 */
export function useTasks(enabled: boolean): { tasks: TasksSnapshot; actions: TasksActions } {
  const tasks = useSyncExternalStore(store.subscribe, store.getSnapshot)

  useEffect(() => {
    if (!enabled) return
    const off = onHostMessage(store.onHostMessage)
    store.load()
    const onHidden = () => {
      if (document.visibilityState === 'hidden') store.flushNow()
    }
    document.addEventListener('visibilitychange', onHidden)
    const offPageHide = onSurfaceEvent('pagehide', () => store.flushNow()) // a principal e a janela do dock
    return () => {
      off()
      document.removeEventListener('visibilitychange', onHidden)
      offPageHide()
    }
  }, [enabled])

  return { tasks, actions }
}
