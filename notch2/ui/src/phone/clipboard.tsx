import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchClip, sendClip, takeClip, type NoteTarget } from './phone-api'
import { BTN, BTN_ON } from './control-parts'
import { canCopyWithPromise, CLIP_ERROR_TEXT, COPIED_TEXT, DONE_MS, FALLBACK_HINT, PASTE_HINT, SEND_PROBLEM_TEXT, SENT_TEXT, sendProblem, stripTitle, visibleClip, type ClipInfo } from './clipboard-logic'

// Área de transferência no celular. Dois pedaços:
//   ClipStrip: a faixa "Texto do PC (123 caracteres) [Copiar] [Descartar]" no topo do note, em qualquer aba. Só aparece quando o PC mandou um texto (botão no notch);
//     [Copiar] pega o texto na ponte (uso único) e o põe na área de transferência do celular. O texto fica só na memória desta página.
//   ClipSend: a seção "Área de transferência" da aba Controle: [Mandar para o PC] lê a área de transferência do celular e manda ao PC.

const POLL_MS = 3000
const FIELD = 'min-h-24 w-full rounded-xl bg-black/40 px-3 py-2 text-base text-white outline-none ring-1 ring-white/15 focus:ring-emerald-400/60'

/** Texto em memória para o campo "Toque e segure para copiar" (o navegador não deixou copiar pelo botão) */
interface Fallback {
  text: string
}

export function ClipStrip({ note, onRevoked }: { note: NoteTarget; onRevoked: () => void }) {
  const { host, token } = note
  const [info, setInfo] = useState<ClipInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [fallback, setFallback] = useState<Fallback | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const dismissed = useRef<Set<string>>(new Set()) // só nesta página: o "Descartar" esconde o aviso e o texto vence sozinho no PC (2 min)
  const alive = useRef(true)
  const busyRef = useRef(false)
  const field = useRef<HTMLTextAreaElement>(null)

  const refresh = useCallback(async () => {
    const result = await fetchClip({ host, token })
    if (!alive.current || busyRef.current) return
    if (result.ok) setInfo(visibleClip(result.data, dismissed.current))
    else if (result.error === 'revoked') onRevoked()
  }, [host, token, onRevoked])

  // Consulta a cada 3 s, só com a tela visível; ao voltar para a tela, e quando o aviso (push) leva o toque até aqui, consulta na hora
  useEffect(() => {
    alive.current = true
    let timer: number | undefined
    const stop = () => window.clearInterval(timer)
    const start = () => {
      stop()
      void refresh()
      timer = window.setInterval(() => void refresh(), POLL_MS)
    }
    const onVisible = () => (document.visibilityState === 'visible' ? start() : stop())
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { t?: unknown } | null)?.t === 'area') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    navigator.serviceWorker?.addEventListener('message', onMessage)
    onVisible()
    return () => {
      alive.current = false
      stop()
      document.removeEventListener('visibilitychange', onVisible)
      navigator.serviceWorker?.removeEventListener('message', onMessage)
    }
  }, [refresh])

  // O campo de "Toque e segure" nasce com o texto selecionado
  useEffect(() => {
    if (fallback) field.current?.select()
  }, [fallback])

  // "Copiado" some sozinho
  useEffect(() => {
    if (!message?.ok) return
    const timer = window.setTimeout(() => setMessage(null), DONE_MS)
    return () => window.clearTimeout(timer)
  }, [message])

  const finish = (ok: boolean, text: string) => {
    busyRef.current = false
    if (!alive.current) return
    setBusy(false)
    setMessage({ ok, text })
  }

  // Copiar: a chamada da ponte começa AGORA, dentro do toque, e a promessa vai para a área de transferência (ClipboardItem aceita uma promessa
  // do texto: o navegador espera por ela sem perder a permissão do toque). Se o navegador recusar, o texto (já pego) vai para o campo de "Toque e segure"
  const copy = () => {
    if (!info || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setMessage(null)
    dismissed.current.add(info.id)
    setInfo(null)
    const taken = takeClip({ host, token }, info.id)
    const failed = (error: keyof typeof CLIP_ERROR_TEXT) => {
      if (error === 'revoked') onRevoked()
      finish(false, CLIP_ERROR_TEXT[error])
    }
    const toField = (text: string) => {
      busyRef.current = false
      if (!alive.current) return
      setBusy(false)
      setFallback({ text })
    }
    const env = { ClipboardItem: (window as { ClipboardItem?: unknown }).ClipboardItem, clipboard: navigator.clipboard }
    if (canCopyWithPromise(env)) {
      try {
        const blob = taken.then((r) => {
          if (!r.ok) throw new Error(r.error)
          return new Blob([r.text], { type: 'text/plain' })
        })
        navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]).then(
          () => finish(true, COPIED_TEXT),
          async () => {
            const r = await taken
            if (r.ok) toField(r.text)
            else failed(r.error)
          },
        )
        return
      } catch {
        // o navegador não aceitou nem montar o item: segue pelo caminho simples
      }
    }
    void taken.then(async (r) => {
      if (!r.ok) return failed(r.error)
      try {
        await navigator.clipboard.writeText(r.text)
        finish(true, COPIED_TEXT)
      } catch {
        toField(r.text)
      }
    })
  }

  const discard = () => {
    if (info) dismissed.current.add(info.id)
    setInfo(null)
  }

  if (!info && !fallback && !message) return null
  return (
    <section aria-label="Texto do PC" className="flex flex-col gap-3 rounded-2xl bg-emerald-400/10 p-4 ring-1 ring-emerald-400/30" data-clip-strip>
      {info && (
        <>
          <p className="text-sm font-semibold text-emerald-200">{stripTitle(info)}</p>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={copy} className={BTN_ON}>
              Copiar
            </button>
            <button type="button" disabled={busy} onClick={discard} className={BTN}>
              Descartar
            </button>
          </div>
        </>
      )}
      {fallback && (
        <>
          <p className="text-sm font-semibold text-emerald-200">Toque e segure para copiar</p>
          <textarea ref={field} readOnly value={fallback.text} rows={4} aria-label="Texto do PC" className={FIELD} onFocus={(e) => e.currentTarget.select()} />
          <p className="text-xs text-white/50">{FALLBACK_HINT}</p>
          <button type="button" onClick={() => setFallback(null)} className={BTN}>
            Fechar
          </button>
        </>
      )}
      {message && (
        <p role="status" className={`text-sm ${message.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
          {message.text}
        </p>
      )}
    </section>
  )
}

export function ClipSend({ note, disabled, onRevoked }: { note: NoteTarget; disabled: boolean; onRevoked: () => void }) {
  const { host, token } = note
  const [busy, setBusy] = useState(false)
  const [paste, setPaste] = useState<string | null>(null) // null = campo de colar fechado
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // "Mandado" some sozinho
  useEffect(() => {
    if (!message?.ok) return
    const timer = window.setTimeout(() => alive.current && setMessage(null), DONE_MS)
    return () => window.clearTimeout(timer)
  }, [message])

  const submit = async (text: string) => {
    const problem = sendProblem(text)
    if (problem) {
      setMessage({ ok: false, text: SEND_PROBLEM_TEXT[problem] })
      return
    }
    setBusy(true)
    setMessage(null)
    const result = await sendClip({ host, token }, text)
    if (!alive.current) return
    setBusy(false)
    if (result.ok) {
      setPaste(null)
      setMessage({ ok: true, text: SENT_TEXT })
    } else {
      if (result.error === 'revoked') onRevoked()
      setMessage({ ok: false, text: CLIP_ERROR_TEXT[result.error] })
    }
  }

  // [Mandar para o PC]: lê a área de transferência do celular; se o navegador não deixar, abre o campo de colar
  const push = async () => {
    setMessage(null)
    let text: string
    try {
      text = await navigator.clipboard.readText()
    } catch {
      if (alive.current) {
        setPaste('')
        setMessage({ ok: false, text: PASTE_HINT })
      }
      return
    }
    if (alive.current) await submit(text)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <button type="button" disabled={disabled || busy} onClick={() => void push()} className={BTN}>
          {busy ? 'Mandando…' : 'Mandar para o PC'}
        </button>
      </div>
      {paste !== null && (
        <div className="flex flex-col gap-2">
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={4} aria-label="Cole aqui o texto para o PC" placeholder="Cole aqui" className={FIELD} autoFocus />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => setPaste(null)} className={BTN}>
              Cancelar
            </button>
            <button type="button" disabled={disabled || busy || paste.trim() === ''} onClick={() => void submit(paste)} className={BTN_ON}>
              Mandar
            </button>
          </div>
        </div>
      )}
      {message && (
        <p role="status" className={`text-sm ${message.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
          {message.text}
        </p>
      )}
      <p className="text-xs text-white/45">Só texto, até 20 000 caracteres, e só quando você toca. Vai para a área de transferência do PC: é só colar lá.</p>
    </div>
  )
}
