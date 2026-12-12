import { useCallback, useEffect, useRef, useState } from 'react'
import { answerRequest, clearToken, fetchState, loadPcName, loadToken, pair, saveToken } from './phone-api'
import { ERROR_TEXT, guessDeviceName, parsePairHash, parseRequestHash, SESSION_LABEL, type AnswerBody, type ApiErrorKind, type PhoneStateData } from './phone-logic'
import { PushCard } from './push-card'
import { RequestCard } from './requests'

const POLL_MS = 3000
const CLOCK_MS = 5000

const DOT = { working: 'bg-sky-400', waiting: 'bg-amber-400', done: 'bg-emerald-400' } as const

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl bg-white/[0.06] p-4">{children}</div>
}

// Tela de pareamento: o código vem do QR (#parear=…), é tirado do endereço na hora e trocado por um token
function PairScreen({ code, onDone }: { code: string; onDone: () => void }) {
  const [name, setName] = useState(() => guessDeviceName(navigator.userAgent))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiErrorKind | null>(null)
  const connect = async () => {
    setBusy(true)
    setError(null)
    const result = await pair(code, name.trim() || 'Celular')
    setBusy(false)
    if (result.ok) {
      saveToken(result.data.token, result.data.pcName)
      onDone()
    } else setError(result.error)
  }
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-5">
      <h1 className="text-xl font-semibold">Conectar ao notch</h1>
      <Card>
        <label className="flex flex-col gap-2 text-sm text-white/70">
          Nome deste aparelho
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            className="h-11 rounded-xl bg-black/40 px-3 text-base text-white outline-none ring-1 ring-white/15 focus:ring-emerald-400/60"
          />
        </label>
      </Card>
      {error && <p role="alert" className="text-sm text-rose-300">{ERROR_TEXT[error]}</p>}
      <button type="button" disabled={busy} onClick={connect} className="h-12 rounded-full bg-emerald-400 text-base font-semibold text-black transition active:scale-[0.98] disabled:opacity-50">
        {busy ? 'Conectando…' : 'Conectar'}
      </button>
    </div>
  )
}

function Dashboard({ token, focusId, onRevoked }: { token: string; focusId: string | null; onRevoked: () => void }) {
  const [data, setData] = useState<PhoneStateData | null>(null)
  const [error, setError] = useState<ApiErrorKind | null>(null)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set())
  const [now, setNow] = useState(() => Date.now())
  const alive = useRef(true)

  const refresh = useCallback(async () => {
    const result = await fetchState(token)
    if (!alive.current) return
    if (result.ok) {
      setData(result.data)
      setError(null)
    } else if (result.error === 'revoked') {
      clearToken()
      onRevoked()
    } else setError(result.error)
  }, [token, onRevoked])

  // Consulta a cada 3 s, só com a tela visível; ao voltar para a tela consulta na hora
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
    document.addEventListener('visibilitychange', onVisible)
    onVisible()
    return () => {
      alive.current = false
      stop()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  // O aviso (push) leva o toque até aqui: o service worker manda uma mensagem e a lista é lida na hora
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { t?: unknown } | null)?.t === 'pedido') void refresh()
    }
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
  }, [refresh])

  // Relógio só para o "há 25 s" dos pedidos
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => window.clearInterval(timer)
  }, [])

  // Responde o pedido; some da lista na hora quando a ponte aceita (a leitura seguinte confirma)
  const send = useCallback(
    async (id: string, body: AnswerBody) => {
      const result = await answerRequest(token, body)
      if (result.ok) {
        setHidden((current) => new Set(current).add(id))
        void refresh()
      } else if (result.error === 'revoked') {
        clearToken()
        onRevoked()
      } else if (result.error === 'gone' || result.error === 'unavailable') void refresh()
      return result
    },
    [token, refresh, onRevoked],
  )

  const pcName = data?.pc.name || loadPcName() || 'PC'
  const requests = (data?.claude.requests ?? []).filter((r) => !hidden.has(r.id))
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col gap-3 p-5">
      <h1 className="text-xl font-semibold">{pcName}</h1>
      {error && <p role="alert" className="text-sm text-amber-300">{ERROR_TEXT[error]}</p>}
      {data && requests.length > 0 && (
        <section aria-label="Pedidos do Claude" className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-amber-300">Claude precisa de você{requests.length > 1 ? ` (${requests.length})` : ''}</p>
          {requests.map((request) => (
            <RequestCard key={request.id} request={request} now={now} highlight={focusId === request.id} onSend={(body) => send(request.id, body)} />
          ))}
        </section>
      )}
      {data && (
        <>
          <Card>
            <div className="flex items-center justify-between text-sm">
              <span className="text-white/60">Notch</span>
              <span className={data.notch.alive ? 'font-semibold text-emerald-300' : 'text-white/45'}>{data.notch.alive ? 'aberto' : 'fechado'}</span>
            </div>
            <div className="mt-2 flex items-center justify-between text-sm">
              <span className="text-white/60">Modo Jogo</span>
              <span className={data.gameMode ? 'font-semibold text-amber-300' : 'text-white/45'}>{data.gameMode ? 'ligado' : 'desligado'}</span>
            </div>
          </Card>
          <Card>
            <p className="mb-2 text-sm font-semibold text-white/80">Claude</p>
            {data.claude.sessions.length === 0 ? (
              <p className="text-sm text-white/45">Nenhuma sessão aberta.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {data.claude.sessions.map((s, i) => (
                  <li key={`${s.project}-${i}`} className="flex items-start gap-2.5">
                    <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${DOT[s.state]}`} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{s.project || 'sessão'}</p>
                      <p className="truncate text-xs text-white/50">{s.title ? `${s.title} · ` : ''}{SESSION_LABEL[s.state]}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
      {!data && !error && <p className="text-sm text-white/45">Carregando…</p>}
      {data && <PushCard token={token} onRevoked={onRevoked} />}
    </div>
  )
}

export function PhoneApp() {
  // O código sai do endereço no primeiro render (replaceState): não fica no histórico nem em Referer
  const [{ pairCode, focusId }] = useState(() => {
    const code = parsePairHash(window.location.hash)
    const focus = parseRequestHash(window.location.hash)
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search)
    return { pairCode: code, focusId: focus?.id || null }
  })
  const [token, setToken] = useState<string | null>(() => loadToken())
  const [code, setCode] = useState<string | null>(pairCode)
  const [revoked, setRevoked] = useState(false)

  if (code) {
    return (
      <PairScreen
        code={code}
        onDone={() => {
          setCode(null)
          setRevoked(false)
          setToken(loadToken())
        }}
      />
    )
  }
  if (token) {
    return (
      <Dashboard
        token={token}
        focusId={focusId}
        onRevoked={() => {
          setToken(null)
          setRevoked(true)
        }}
      />
    )
  }
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-3 p-5">
      <h1 className="text-xl font-semibold">Notch</h1>
      <p className="text-sm text-white/65">{revoked ? ERROR_TEXT.revoked : 'Para conectar, abra Ajustes › Celular no notch do PC e leia o QR com a câmera deste aparelho.'}</p>
    </div>
  )
}
