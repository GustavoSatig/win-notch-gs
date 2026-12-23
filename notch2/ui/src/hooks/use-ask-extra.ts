import { useCallback, useState } from 'react'

// A linha extra do cartão do Claude: o "motivo" (que também serve de "o que mudar" no plano) ou a confirmação do "Sempre". Uma só por vez.
// Vale só para o pedido da tela: pedido que some ou troca fecha a linha (o teclado desliga quando o campo sai da tela: useTypingField)
interface AskExtra {
  id: string
  kind: 'reason' | 'always'
}

export function useAskExtra(askId: string | undefined) {
  const [extra, setExtra] = useState<AskExtra | null>(null)
  if (extra && extra.id !== askId) setExtra(null) // ajuste durante a renderização: sem isso o campo voltaria sozinho se o id voltasse
  const reasonOpen = Boolean(askId && extra && extra.id === askId && extra.kind === 'reason')
  const openReason = useCallback(() => {
    if (askId) setExtra({ id: askId, kind: 'reason' })
  }, [askId])
  const alwaysOpen = Boolean(askId && extra && extra.id === askId && extra.kind === 'always')
  const openAlways = useCallback(() => {
    if (askId) setExtra({ id: askId, kind: 'always' })
  }, [askId])
  const closeReason = useCallback(() => setExtra(null), [])
  return { reasonOpen, openReason, closeReason, alwaysOpen, openAlways, closeAlways: closeReason }
}
