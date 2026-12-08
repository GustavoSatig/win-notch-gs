import { useEffect, useRef } from 'react'
import { finishedItems, type WorkItem } from '../lib/work'
import { pushNotice } from '../lib/notices'

const TITLE = { ok: 'pronto', failed: 'falhou', error: 'erro' } as const

// Aviso na central quando um build do trabalho termina (estava rodando e ficou pronto, falhou ou deu erro).
// A primeira lista só vira referência (o que já tinha terminado antes do notch abrir não avisa). Sem URL no aviso.
export function useWorkNotices(items: WorkItem[], on: boolean): void {
  const before = useRef<WorkItem[] | null>(null)

  useEffect(() => {
    if (!on) {
      before.current = null
      return
    }
    const prev = before.current
    before.current = items
    if (!prev) return
    for (const item of finishedItems(prev, items)) {
      const phase = item.phase as keyof typeof TITLE
      const ok = phase === 'ok'
      const text = [item.phaseText, item.container === 'up' ? 'no ar' : ''].filter(Boolean).join(' · ')
      const at = Date.now()
      pushNotice({
        id: `work:${item.id}:${at}`,
        source: 'work',
        priority: ok ? 'normal' : 'high',
        title: `${item.id} · ${TITLE[phase]}`,
        text,
        actions: [],
        at,
        color: ok ? '#4ADE80' : '#F87171',
      })
    }
  }, [items, on])
}
