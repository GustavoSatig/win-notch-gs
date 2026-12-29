import { useEffect, useState } from 'react'
import { fetchNotice, type NoteTarget } from './phone-api'
import { resolveRequestFocus, type NoteFocus, type NoticeOutcome, type PhoneRequest, type RequestFocusView } from './phone-logic'

// Consulta do destino do toque num aviso (GET /api/notice) junto com o resumo do note: vale o que chegar primeiro (a tela está em notice-view.tsx).

export interface NoticeFocusState {
  /** O que o espaço do pedido mostra; null = o toque não trouxe pedido, ou já foi fechado */
  request: RequestFocusView | null
  /** O que a folha da sessão mostra; null = o toque não trouxe sessão, ou já foi fechada */
  session: NoticeOutcome | undefined
  dismiss: () => void
}

/**
 * Consulta o destino do toque e o junta com a lista de pedidos do resumo. `requests` = os pedidos do resumo (null = ainda não chegou), `summaryKey` = marca dele (muda a cada
 * resumo novo: é o que faz conferir de novo um pedido que o resumo já não lista), `answered` = pedidos que este celular acabou de responder.
 */
export function useNoticeFocus(note: NoteTarget, focus: NoteFocus | null, requests: readonly PhoneRequest[] | null, summaryKey: string, answered: ReadonlySet<string>): NoticeFocusState {
  const seq = focus?.seq ?? -1
  const request = focus?.request ?? null
  const session = focus?.session ?? null
  const [outcome, setOutcome] = useState<{ seq: number; value: NoticeOutcome }>({ seq: -1, value: null })
  const [dismissedSeq, setDismissedSeq] = useState(-1)
  const [seenSeq, setSeenSeq] = useState(-1)
  const { host, token } = note

  // O pedido já apareceu no resumo (se sumir depois, saiu: não vale mais o cartão da consulta)
  const inSummary = request !== null && requests !== null && requests.some((r) => r.id === request)
  if (inSummary && seenSeq !== seq) setSeenSeq(seq)

  // A consulta deu o pedido como aberto, mas o resumo (mais novo) já não o lista: a cada resumo novo confere de novo como ele saiu
  const lastOutcome = outcome.seq === seq ? outcome.value : null
  const openByNotice = lastOutcome !== null && lastOutcome !== 'old' && lastOutcome !== 'fail' && lastOutcome.kind === 'request' && lastOutcome.state === 'open'
  const recheck = summaryKey && request && openByNotice && requests !== null && !inSummary ? summaryKey : ''

  // Um toque novo (seq novo) consulta de novo; `recheck` repete a consulta quando o resumo muda e o pedido deixou de aparecer nele
  useEffect(() => {
    if (!request && !session) return
    const abort = new AbortController()
    void fetchNotice({ host, token }, request ? { r: request } : { s: session as string }, abort.signal).then((result) => {
      if (abort.signal.aborted) return
      setOutcome({ seq, value: result.ok ? result.data : result.error === 'old' ? 'old' : 'fail' })
    })
    return () => abort.abort()
  }, [seq, request, session, host, token, recheck])

  const current = lastOutcome

  const open = dismissedSeq !== seq
  const requestView = request && open ? resolveRequestFocus({ id: request, notice: current, summary: requests, answered: answered.has(request), seenInSummary: seenSeq === seq }) : null
  return { request: requestView, session: session && open ? current : undefined, dismiss: () => setDismissedSeq(seq) }
}
