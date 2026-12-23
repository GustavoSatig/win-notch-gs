import { useCallback, useState } from 'react'

// O campo extra do cartão do Claude (hoje só o "motivo", que também serve de "o que mudar" no plano). Vale só para o pedido da tela:
// pedido que some ou troca fecha o campo (o teclado desliga quando o campo sai da tela: useTypingField)
interface AskExtra {
  id: string
  kind: 'reason'
}

export function useAskExtra(askId: string | undefined) {
  const [extra, setExtra] = useState<AskExtra | null>(null)
  if (extra && extra.id !== askId) setExtra(null) // ajuste durante a renderização: sem isso o campo voltaria sozinho se o id voltasse
  const reasonOpen = Boolean(askId && extra && extra.id === askId && extra.kind === 'reason')
  const openReason = useCallback(() => {
    if (askId) setExtra({ id: askId, kind: 'reason' })
  }, [askId])
  const closeReason = useCallback(() => setExtra(null), [])
  return { reasonOpen, openReason, closeReason }
}
