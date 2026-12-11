import { useCallback, useEffect, useRef, useState } from 'react'
import { CONFIRM_MS, pressConfirm, type Armed } from '../lib/menu-confirm'

// Confirmação em dois cliques dos menus: o 1º arma o item por CONFIRM_MS, o 2º no mesmo item executa.
// Sair do item (cancelIf), Esc (cancel) ou o prazo desarmam
export function useConfirm() {
  const [armed, setArmed] = useState<Armed | null>(null)
  const ref = useRef<Armed | null>(null)

  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => {
      ref.current = null
      setArmed(null)
    }, CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [armed])

  /** Clique no item: true = executar agora; false = armou (ou o item não pede confirmação e não há o que fazer) */
  const press = useCallback((id: string, needsConfirm = true) => {
    const r = pressConfirm(ref.current, id, Date.now(), needsConfirm)
    ref.current = r.armed
    setArmed(r.armed)
    return r.run
  }, [])
  const cancel = useCallback(() => {
    ref.current = null
    setArmed(null)
  }, [])
  /** Sair do item: desarma só se era ele */
  const cancelIf = useCallback((id: string) => {
    if (ref.current?.id !== id) return
    ref.current = null
    setArmed(null)
  }, [])

  return { armedId: armed?.id ?? null, press, cancel, cancelIf }
}
