import { useEffect, useRef, useState } from 'react'
import type { PanelNote } from './panel-store'
import { cardStateFromError, type CardState } from './phone-logic'
import { fetchState, sendInboxLink, sendInboxText, startInbox, uploadInbox, type InboxResult } from './phone-api'
import { clearShare, loadShare, type StoredShare } from './share-store'
import { choosableNotes, pendingExpired, planShare, SHARE_ERROR_TEXT, SHARE_PLAN_TITLE, sharePlanSummary, TEXT_MAX, type ShareError, type SharePlan } from './share-logic'

// "Mandar para qual note?": a tela que abre quando o Android compartilha algo com o app (Share Target). Nada é mandado sozinho: escolhe-se o note.
// Link vira um cartão no PC ("Abrir link do celular?"), texto vai para a área de transferência, arquivo cai em Downloads\Do celular.

const BUTTON = 'h-12 w-full rounded-full text-base font-semibold transition active:scale-[0.98] disabled:opacity-40'

type Step = { kind: 'loading' } | { kind: 'empty' } | { kind: 'failed' } | { kind: 'choose' } | { kind: 'sending'; label: string; part: number; parts: number; percent: number } | { kind: 'done'; message: string } | { kind: 'error'; error: ShareError; done: number; parts: number }

/** Manda tudo ao note escolhido; devolve null se deu certo ou o motivo da primeira falha (e quantas partes já foram) */
async function runShare(note: PanelNote & { kind: 'tailnet' }, plan: SharePlan, share: StoredShare, progress: (label: string, part: number, parts: number, percent: number) => void, abort: AbortSignal): Promise<{ error: ShareError; done: number } | null> {
  const fail = (r: Extract<InboxResult<unknown>, { ok: false }>, done: number) => ({ error: r.error, done })
  if (plan.kind === 'link') {
    progress('Mandando o link…', 1, 1, 0)
    const r = await sendInboxLink(note, plan.url)
    return r.ok ? null : fail(r, 0)
  }
  if (plan.kind === 'text') {
    if (plan.text.length > TEXT_MAX) return { error: 'texto', done: 0 }
    progress('Mandando o texto…', 1, 1, 0)
    const r = await sendInboxText(note, plan.text)
    return r.ok ? null : fail(r, 0)
  }
  if (plan.kind !== 'files') return { error: 'falhou', done: 0 }
  for (let n = 0; n < plan.files.length; n++) {
    const file = share.files[plan.files[n]]
    if (!file) continue
    progress(file.name, n + 1, plan.files.length, 0)
    const started = await startInbox(note, { name: file.name || 'arquivo', size: file.size, type: file.type })
    if (!started.ok) return fail(started, n)
    const sent = await uploadInbox(note, started.data.uploadId, file, (sentBytes, total) => progress(file.name, n + 1, plan.files.length, total > 0 ? Math.round((sentBytes / total) * 100) : 0), abort)
    if (!sent.ok) return fail(sent, n)
  }
  return null
}

export function ShareScreen({ notes, failedNoWorker, onClose }: { notes: readonly PanelNote[]; failedNoWorker: boolean; onClose: () => void }) {
  const [step, setStep] = useState<Step>(failedNoWorker ? { kind: 'failed' } : { kind: 'loading' })
  const [share, setShare] = useState<StoredShare | null>(null)
  const [states, setStates] = useState<Record<string, CardState>>({})
  const abortRef = useRef<AbortController | null>(null)
  const plan: SharePlan = share ? planShare({ title: share.title, text: share.text, url: share.url, files: share.files.map((f) => ({ name: f.name, size: f.size, type: f.type })) }) : { kind: 'empty' }

  useEffect(() => {
    if (failedNoWorker) return
    let alive = true
    void (async () => {
      const loaded = await loadShare()
      if (!alive) return
      if (!loaded || pendingExpired(loaded.at, Date.now())) return setStep({ kind: 'empty' })
      setShare(loaded)
      setStep({ kind: 'choose' })
      // quem responde agora é quem pode receber
      for (const note of notes) {
        if (note.kind !== 'tailnet') continue
        void fetchState(note).then((result) => {
          if (alive) setStates((prev) => ({ ...prev, [note.id]: result.ok ? 'ok' : cardStateFromError(result.error) }))
        })
      }
    })()
    return () => {
      alive = false
      abortRef.current?.abort()
    }
  }, [failedNoWorker, notes])

  const send = async (note: PanelNote & { kind: 'tailnet' }) => {
    if (!share || plan.kind === 'empty') return
    const abort = new AbortController()
    abortRef.current = abort
    const parts = plan.kind === 'files' ? plan.files.length : 1
    setStep({ kind: 'sending', label: '', part: 1, parts, percent: 0 })
    const failure = await runShare(note, plan, share, (label, part, total, percent) => setStep({ kind: 'sending', label, part, parts: total, percent }), abort.signal)
    abortRef.current = null
    if (failure) return setStep({ kind: 'error', error: failure.error, done: failure.done, parts })
    await clearShare() // o registro some depois de mandar
    setStep({ kind: 'done', message: plan.kind === 'files' ? (parts === 1 ? 'Arquivo guardado no PC (Downloads › Do celular).' : `${parts} arquivos guardados no PC (Downloads › Do celular).`) : plan.kind === 'link' ? 'O link está no cartão do notch do PC.' : 'Texto copiado para a área de transferência do PC.' })
  }

  const cancel = async () => {
    abortRef.current?.abort()
    await clearShare() // cancelar também apaga
    onClose()
  }

  const choices = choosableNotes(notes, states)
  const waiting = notes.some((n) => n.kind === 'tailnet' && states[n.id] === undefined)

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col gap-3 p-5">
      <h1 className="text-xl font-semibold">Mandar para qual note?</h1>
      {step.kind === 'loading' && <p className="text-sm text-white/55">Lendo o que você compartilhou…</p>}
      {step.kind === 'failed' && (
        <div role="alert" className="rounded-2xl bg-white/[0.06] p-4 text-sm text-white/70">
          <p className="font-semibold text-amber-300">O app ainda não estava pronto para receber.</p>
          <p className="mt-1">Abra o app Notch uma vez (ele guarda uma cópia para abrir sozinho) e compartilhe de novo.</p>
        </div>
      )}
      {step.kind === 'empty' && (
        <div className="rounded-2xl bg-white/[0.06] p-4 text-sm text-white/70">
          <p className="font-semibold">Nada para mandar.</p>
          <p className="mt-1">O que foi compartilhado já foi enviado ou venceu (30 min). Compartilhe de novo.</p>
        </div>
      )}
      {step.kind === 'choose' && share && (
        <>
          {plan.kind === 'empty' ? (
            <div className="rounded-2xl bg-white/[0.06] p-4 text-sm text-white/70">Isto não tem link, texto nem arquivo que eu consiga mandar.</div>
          ) : (
            <div className="rounded-2xl bg-white/[0.06] p-4">
              <p className="text-xs font-semibold tracking-wide text-white/45 uppercase">{SHARE_PLAN_TITLE[plan.kind]}</p>
              <p className="mt-1 text-sm break-words text-white/85">{sharePlanSummary(plan, { files: share.files.map((f) => ({ name: f.name, size: f.size, type: f.type })) })}</p>
            </div>
          )}
          {plan.kind !== 'empty' && !(plan.kind === 'files' && plan.files.length === 0) && (
            <div className="flex flex-col gap-2">
              {choices.map((note) => (
                <button key={note.id} type="button" onClick={() => void send(note)} className={`${BUTTON} bg-emerald-400 text-black`}>
                  {note.label}
                </button>
              ))}
              {choices.length === 0 && <p className="text-sm text-white/55">{waiting ? 'Procurando os PCs que respondem…' : 'Nenhum PC respondeu agora. Confira o Tailscale e o notch do PC.'}</p>}
            </div>
          )}
          {plan.kind === 'files' && plan.files.length === 0 && <p className="text-sm text-amber-300">Os arquivos passam de 100 MB: não dá para mandar por aqui.</p>}
        </>
      )}
      {step.kind === 'sending' && (
        <div role="status" className="rounded-2xl bg-white/[0.06] p-4">
          <p className="truncate text-sm font-semibold">{step.label}</p>
          <p className="mt-1 text-xs text-white/55">{step.parts > 1 ? `Arquivo ${step.part} de ${step.parts} · ` : ''}{step.percent}%</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-emerald-400 transition-[width]" style={{ width: `${step.percent}%` }} />
          </div>
        </div>
      )}
      {step.kind === 'done' && (
        <div role="status" className="rounded-2xl bg-emerald-400/10 p-4 text-sm text-emerald-100">
          <p className="font-semibold">Enviado.</p>
          <p className="mt-1">{step.message}</p>
        </div>
      )}
      {step.kind === 'error' && (
        <div role="alert" className="rounded-2xl bg-white/[0.06] p-4 text-sm text-white/75">
          <p className="font-semibold text-amber-300">{SHARE_ERROR_TEXT[step.error]}</p>
          {step.done > 0 && <p className="mt-1 text-white/55">{step.done} de {step.parts} já foi.</p>}
          <button type="button" onClick={() => setStep({ kind: 'choose' })} className={`${BUTTON} mt-3 bg-white/10 ring-1 ring-white/15`}>
            Tentar de novo
          </button>
        </div>
      )}
      <button type="button" onClick={step.kind === 'done' ? onClose : () => void cancel()} className={`${BUTTON} mt-1 bg-white/10 ring-1 ring-white/15`}>
        {step.kind === 'done' ? 'Voltar ao painel' : step.kind === 'sending' ? 'Cancelar o envio' : 'Cancelar'}
      </button>
    </div>
  )
}
