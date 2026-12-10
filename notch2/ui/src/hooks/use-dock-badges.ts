import { useEffect, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { parseBadgeCounts } from '../lib/dock-badge'

const NONE: ReadonlyMap<string, number> = new Map<string, number>()

// Notificações pendentes por app do dock (chave do app → número), lidas pelo host do banco da Central de Notificações do Windows.
// O host só manda quando o mapa muda e manda {} quando acabam: o estado fica aqui, em quem nunca desmonta (useDock). Zera no hello
// (interface recarregada) e ignora mensagem mal formada
export function useDockBadges(): ReadonlyMap<string, number> {
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(NONE)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'dockBadges') {
          const next = parseBadgeCounts(message.counts)
          if (next) setCounts(next.size ? next : NONE)
        } else if (message.type === 'hello') setCounts(NONE)
      }),
    [],
  )

  return counts
}
