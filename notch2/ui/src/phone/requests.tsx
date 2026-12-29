import { useEffect, useRef, useState } from 'react'
import type { ApiResult } from './phone-api'
import { canSubmitAnswers, ERROR_TEXT, KIND_LABEL, requestAgeText, requestHeading, togglePick, type AnswerBody, type ApiErrorKind, type Picks, type PhoneRequest } from './phone-logic'

// Pedidos do Claude esperando resposta: Permitir / Negar / Terminal, perguntas com opções e a fila ("rodar o próximo?")

const BUTTON = 'h-12 flex-1 rounded-full text-base font-semibold transition active:scale-[0.98] disabled:opacity-40'

function Option({ label, description, selected, multiple, disabled, onPick }: { label: string; description: string; selected: boolean; multiple: boolean; disabled: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role={multiple ? 'checkbox' : 'radio'}
      aria-checked={selected}
      disabled={disabled}
      onClick={onPick}
      className={`flex min-h-12 w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition active:scale-[0.99] disabled:opacity-50 ${selected ? 'bg-emerald-400/20 ring-1 ring-emerald-400/70' : 'bg-white/[0.06] ring-1 ring-white/10'}`}
    >
      <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center border text-[11px] leading-none ${multiple ? 'rounded-md' : 'rounded-full'} ${selected ? 'border-emerald-300 bg-emerald-300 text-black' : 'border-white/35'}`}>{selected ? '✓' : ''}</span>
      <span className="min-w-0">
        <span className="block break-words text-sm font-medium">{label}</span>
        {description && <span className="block break-words text-xs text-white/55">{description}</span>}
      </span>
    </button>
  )
}

export function RequestCard({ request, now, highlight, scrollKey = 0, onSend }: { request: PhoneRequest; now: number; highlight: boolean; /** muda a cada toque no aviso: leva o cartão ao topo de novo, mesmo já destacado */ scrollKey?: number; onSend: (body: AnswerBody) => Promise<ApiResult<null>> }) {
  const [picks, setPicks] = useState<Picks>(() => request.questions.map(() => []))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiErrorKind | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: 'start' })
  }, [highlight, scrollKey])

  const send = async (body: AnswerBody) => {
    setBusy(true)
    setError(null)
    const result = await onSend(body)
    setBusy(false)
    if (!result.ok) setError(result.error)
  }
  const disabled = busy || !request.answerable
  const age = requestAgeText(request.createdAt, now)
  const where = [request.project, request.conversation].filter(Boolean).join(' · ')
  const { heading, detail } = requestHeading(request)
  const danger = request.kind === 'permission' && request.danger !== ''

  return (
    <div ref={ref} className={`scroll-mt-40 rounded-2xl bg-white/[0.08] p-4 ring-1 ${highlight ? 'ring-emerald-400/70' : 'ring-amber-300/30'}`}>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="font-semibold uppercase tracking-wide text-amber-300">{KIND_LABEL[request.kind]}</span>
        <span className="shrink-0 text-white/45">{age}</span>
      </div>
      {where && <p className="mt-1 truncate text-xs text-white/55">{where}</p>}
      <p className="mt-2 break-words text-base font-semibold">{heading}</p>
      {detail && <p className="mt-0.5 break-words text-sm text-white/65">{detail}</p>}
      {danger && (
        <p className="mt-2 break-words text-sm font-semibold text-rose-300" data-danger>
          Parece perigoso: {request.danger}. Este pedido só pode ser permitido no PC.
        </p>
      )}
      {request.kind !== 'question' && request.target && <pre className={`mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-all rounded-lg p-2.5 font-mono text-xs ${danger ? 'bg-rose-950/40 text-rose-100 ring-1 ring-rose-400/50' : 'bg-black/40 text-white/80'}`}>{request.target}</pre>}
      {request.cut && <p className="mt-1 text-xs text-amber-200">Comando cortado: o texto inteiro está no PC.</p>}

      {request.kind === 'question' && (
        <div className="mt-3 flex flex-col gap-4">
          {request.questions.map((q, qi) => (
            <fieldset key={qi} className="flex flex-col gap-2">
              <legend className="mb-1 break-words text-sm font-medium">
                {q.header && <span className="mr-2 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] text-white/70">{q.header}</span>}
                {q.question}
                {q.multiple && <span className="ml-2 text-xs text-white/45">(pode marcar mais de uma)</span>}
              </legend>
              {q.options.map((o, oi) => (
                <Option key={oi} label={o.label} description={o.description} multiple={q.multiple} selected={picks[qi]?.includes(oi) ?? false} disabled={disabled} onPick={() => setPicks((p) => p.map((cur, i) => (i === qi ? togglePick(q, cur, oi) : cur)))} />
              ))}
            </fieldset>
          ))}
        </div>
      )}

      {!request.answerable && <p className="mt-3 text-sm text-amber-200">Responda no PC: o notch está fechado, em Modo Jogo ou o Claude já parou de esperar.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-300">{ERROR_TEXT[error]}</p>}

      {request.answerable && (
        <>
          <div className="mt-4 flex gap-3">
            {request.kind === 'permission' && (
              <>
                <button type="button" disabled={disabled} onClick={() => void send({ id: request.id, decision: 'deny' })} className={`${BUTTON} bg-white/10 text-rose-200 ring-1 ring-white/15`}>Negar</button>
                {!danger && <button type="button" disabled={disabled} onClick={() => void send({ id: request.id, decision: 'allow' })} className={`${BUTTON} bg-emerald-400 text-black`}>Permitir</button>}
              </>
            )}
            {request.kind === 'queue' && (
              <>
                <button type="button" disabled={disabled} onClick={() => void send({ id: request.id, decision: 'deny' })} className={`${BUTTON} bg-white/10 text-white/80 ring-1 ring-white/15`}>Agora não</button>
                <button type="button" disabled={disabled} onClick={() => void send({ id: request.id, decision: 'allow' })} className={`${BUTTON} bg-emerald-400 text-black`}>Rodar</button>
              </>
            )}
            {request.kind === 'question' && (
              <button type="button" disabled={disabled || !canSubmitAnswers(request.questions, picks)} onClick={() => void send({ id: request.id, decision: 'answer', answers: picks })} className={`${BUTTON} bg-emerald-400 text-black`}>
                {busy ? 'Enviando…' : 'Responder'}
              </button>
            )}
          </div>
          {request.kind !== 'queue' && (
            <button type="button" disabled={disabled} onClick={() => void send({ id: request.id, decision: 'terminal' })} className="mt-3 w-full text-center text-sm text-white/55 underline decoration-white/25 underline-offset-4 disabled:opacity-40">
              Responder no terminal
            </button>
          )}
        </>
      )}
    </div>
  )
}
