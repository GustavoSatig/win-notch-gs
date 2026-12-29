import type { ApiResult } from './phone-api'
import { RequestCard } from './requests'
import { endedText, GONE_TEXT, SESSION_CONTINUE_TEXT, SESSION_GONE_TEXT, SESSION_WORKING_TEXT, type AnswerBody, type NoticeData, type NoticeOutcome, type PhoneRequest, type RequestFocusView } from './phone-logic'

// Destino do toque num aviso: o pedido do aviso no topo (destacado, sem esperar pelo espelho) ou a folha da sessão que terminou. Sempre cai em algo claro:
// o cartão, o resumo, ou a frase dizendo o que aconteceu. A consulta ao aviso (GET /api/notice) corre ao mesmo tempo que o resumo do note; vale o que chegar primeiro.

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" onClick={onClose} className="mt-3 h-11 w-full rounded-full bg-white/10 text-sm font-semibold text-white/85 ring-1 ring-white/15 transition active:scale-[0.98]">
      Fechar
    </button>
  )
}

/** O pedido do aviso, no topo e destacado; se ele já saiu, a frase de como saiu (mais "Fechar") */
export function NoticeRequest({ view, now, seq, others, onSend, onClose }: { view: RequestFocusView; now: number; seq: number; others: number; onSend: (request: PhoneRequest, body: AnswerBody) => Promise<ApiResult<null>>; onClose: () => void }) {
  if (view.kind === 'request') {
    return (
      <section aria-label="Pedido do aviso" className="flex flex-col gap-3">
        <p className="text-sm font-semibold text-amber-300">Claude precisa de você</p>
        <RequestCard request={view.request} now={now} highlight scrollKey={seq} onSend={(body) => onSend(view.request, body)} />
      </section>
    )
  }
  if (view.kind === 'loading') {
    return (
      <section aria-label="Pedido do aviso" className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-emerald-400/40">
        <p role="status" className="text-sm text-white/70">
          Procurando o pedido…
        </p>
      </section>
    )
  }
  return (
    <section aria-label="Pedido do aviso" className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/15">
      <p role="status" className="text-base font-semibold text-white/90">
        {GONE_TEXT[view.how]}
      </p>
      {others > 0 && <p className="mt-1 text-sm text-amber-300">{others === 1 ? 'Há outro pedido esperando você, logo abaixo.' : `Há outros ${others} pedidos esperando você, logo abaixo.`}</p>}
      <CloseButton onClose={onClose} />
    </section>
  )
}

/** Folha da sessão que terminou: título, projeto, há quanto tempo, o resumo e como continuar a conversa */
export function NoticeSession({ outcome, now, onClose }: { outcome: NoticeOutcome; now: number; onClose: () => void }) {
  const data: NoticeData | null = outcome && outcome !== 'old' && outcome !== 'fail' && outcome.kind === 'session' ? outcome : null
  if (outcome === null) {
    return (
      <section aria-label="Sessão que terminou" className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-emerald-400/40">
        <p role="status" className="text-sm text-white/70">
          Abrindo o resumo…
        </p>
      </section>
    )
  }
  if (!data || data.kind !== 'session' || data.state === 'gone') {
    return (
      <section aria-label="Sessão que terminou" className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/15">
        <p role="status" className="text-base font-semibold text-white/90">
          {data ? SESSION_GONE_TEXT : 'Uma sessão do Claude terminou. Veja a lista abaixo.'}
        </p>
        <CloseButton onClose={onClose} />
      </section>
    )
  }
  const name = [data.project, data.title].filter(Boolean).join(' · ') || 'Sessão do Claude'
  return (
    <section aria-label="Sessão que terminou" className="rounded-2xl bg-white/[0.08] p-4 ring-1 ring-emerald-400/50">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">{data.error ? 'Parou com erro' : 'Claude terminou'}</p>
      <p className="mt-1 break-words text-base font-semibold">{name}</p>
      <p className="mt-0.5 text-xs text-white/55">{data.working ? SESSION_WORKING_TEXT : endedText(data.endedAt, now)}</p>
      {data.summary && <p className="mt-3 break-words text-sm text-white/80">{data.summary}</p>}
      <p className="mt-3 text-xs text-white/55">{SESSION_CONTINUE_TEXT}</p>
      <CloseButton onClose={onClose} />
    </section>
  )
}
