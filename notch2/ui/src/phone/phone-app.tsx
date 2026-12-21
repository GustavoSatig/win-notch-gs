import { useCallback, useEffect, useRef, useState } from 'react'
import { answerRequest, fetchState, linkHealth } from './phone-api'
import { linkState, phoneBanner, RETRYING_TEXT, SLOW_TEXT, type LinkState } from './link-health'
import { TailscaleBanner } from './tailscale-banner'
import { useOnline } from './use-online'
import { readPushStatus } from './panel-push'
import { ClipStrip } from './clipboard'
import { FileStrip } from './download'
import { PcControl } from './control'
import type { PcBattery } from './control-logic'
import { REMOVAL_RISK_TEXT, REMOVAL_RISK_TITLE } from './panel-carry'
import { cleanLabel, type RemovalRisk, type TailnetNote } from './panel-store'
import { dateText, ERROR_TEXT, guessDeviceName, type AnswerBody, type ApiErrorKind, type NoteTab, type PhoneStateData, type PushStatus } from './phone-logic'
import { ClaudeSessions, TabBar } from './note-tabs'
import { PhoneErrorBoundary } from './error-boundary'
import { ConnectionSeal } from './connection'
import { PhoneNotch } from './notch-remote'
import { PushCard } from './push-card'
import { RequestCard } from './requests'

// Detalhe de um note: as telas das partes 1 e 2 (estado do PC, sessões, pedidos do Claude, avisos) mais a Conexão deste aparelho com ele

const POLL_MS = 3000
const CLOCK_MS = 5000

const FIELD = 'h-11 w-full rounded-xl bg-black/40 px-3 text-base text-white outline-none ring-1 ring-white/15 focus:ring-emerald-400/60'

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl bg-white/[0.06] p-4">{children}</div>
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="shrink-0 text-white/60">{label}</span>
      <span className="min-w-0 break-all text-right text-white/85">{value}</span>
    </div>
  )
}

/** Conexão: endereço, nome deste aparelho, conectado desde, aviso ligado/desligado, renomear e "Remover do painel" */
function Connection({ note, onRename, onRemove, onReconnect, revoked, removeRisk, onCarry }: { note: TailnetNote; onRename: (label: string) => void; onRemove: () => Promise<void>; onReconnect: () => void; revoked: boolean; removeRisk: RemovalRisk | null; onCarry: () => void }) {
  const [label, setLabel] = useState(note.label)
  const [push, setPush] = useState<PushStatus | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const { id, host, token } = note
  useEffect(() => {
    let alive = true
    void readPushStatus({ id, host, token }).then((status) => alive && setPush(status))
    return () => {
      alive = false
    }
  }, [id, host, token])
  const remove = async () => {
    setBusy(true)
    await onRemove()
    setBusy(false)
  }
  const pushText = push === 'on' ? 'ligado' : push === 'denied' ? 'bloqueado no navegador' : push === 'unsupported' ? 'sem suporte' : push === 'off' ? 'desligado' : '…'
  return (
    <Card>
      <p className="mb-3 text-sm font-semibold text-white/80">Conexão</p>
      <div className="flex flex-col gap-2">
        <Row label="Endereço" value={host} />
        <Row label="Este aparelho" value={note.deviceName || guessDeviceName(navigator.userAgent)} />
        <Row label="Conectado desde" value={dateText(note.addedAt) || '—'} />
        <Row label="Avisos" value={pushText} />
      </div>
      {revoked && (
        <button type="button" onClick={onReconnect} className="mt-4 h-11 w-full rounded-full bg-emerald-400 text-sm font-semibold text-black transition active:scale-[0.98]">
          Conectar de novo
        </button>
      )}
      <label className="mt-4 flex flex-col gap-2 text-sm text-white/70">
        Nome no painel
        <div className="flex gap-2">
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} className={FIELD} />
          <button
            type="button"
            disabled={!cleanLabel(label, '') || cleanLabel(label, '') === note.label}
            onClick={() => onRename(label)}
            className="h-11 shrink-0 rounded-full bg-white/10 px-4 text-sm font-semibold ring-1 ring-white/20 transition active:scale-[0.98] disabled:opacity-40"
          >
            Salvar
          </button>
        </div>
      </label>
      {confirm ? (
        <div className="mt-4 flex flex-col gap-2">
          {removeRisk && (
            <div role="alert" className="flex flex-col gap-2 rounded-xl bg-amber-300/10 p-3 text-sm text-amber-200">
              <p className="font-semibold">{REMOVAL_RISK_TITLE[removeRisk]}</p>
              <p>{REMOVAL_RISK_TEXT}</p>
              <button type="button" disabled={busy} onClick={onCarry} className="h-11 w-full rounded-full bg-amber-300/90 text-sm font-semibold text-black transition active:scale-[0.98] disabled:opacity-40">
                Levar o painel para outro endereço
              </button>
            </div>
          )}
          <p className="text-sm text-amber-200">Este celular deixa de ver este PC e a conexão dele é desfeita (quando o PC estiver ao alcance).</p>
          <div className="flex gap-3">
            <button type="button" disabled={busy} onClick={() => setConfirm(false)} className="h-11 flex-1 rounded-full bg-white/10 text-sm font-semibold text-white/85 ring-1 ring-white/15 disabled:opacity-40">
              Cancelar
            </button>
            <button type="button" disabled={busy} onClick={() => void remove()} className="h-11 flex-1 rounded-full bg-rose-400/90 text-sm font-semibold text-black transition active:scale-[0.98] disabled:opacity-40">
              {busy ? 'Removendo…' : 'Remover'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="mt-4 w-full text-center text-sm text-rose-200/80 underline decoration-white/25 underline-offset-4">
          Remover do painel
        </button>
      )}
    </Card>
  )
}

export function NoteDetail({
  note,
  focusId,
  onBack,
  onRename,
  onRemove,
  onReconnect,
  removeRisk,
  onCarry,
}: {
  note: TailnetNote
  focusId: string | null
  onBack: () => void
  onRename: (label: string) => void
  onRemove: () => Promise<void>
  onReconnect: () => void
  /** o que remover este note faz perder (último note com token ou o note de origem): avisa antes e sugere levar o painel para outro endereço */
  removeRisk: RemovalRisk | null
  onCarry: () => void
}) {
  const [data, setData] = useState<PhoneStateData | null>(null)
  const [error, setError] = useState<ApiErrorKind | null>(null)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set())
  const [now, setNow] = useState(() => Date.now())
  const [tab, setTab] = useState<NoteTab>('now')
  // estado da conexão com este note (link-health.ts): "Reconectando…" na 1ª falha, sem apagar o que já está na tela
  const [link, setLink] = useState<LinkState>('ok')
  const online = useOnline()
  const alive = useRef(true)
  const { id, host, token } = note
  const revoked = error === 'revoked'

  const refresh = useCallback(async () => {
    const result = await fetchState({ host, token })
    if (!alive.current) return
    const state = linkState(linkHealth(host), Date.now())
    setLink(state)
    if (result.ok) {
      setData(result.data)
      setError(null)
    } else if ((result.error === 'network' || result.error === 'starting') && state === 'retrying') {
      setError(null) // 1ª ou 2ª falha: faixa "Reconectando…", o que já estava na tela fica
    } else {
      if (result.error === 'revoked') setData(null)
      setError(result.error)
    }
  }, [host, token])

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
    const onBack = () => {
      if (document.visibilityState === 'visible') start() // a internet voltou ou a página saiu do cache: tenta na hora
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onBack)
    window.addEventListener('pageshow', onBack)
    onVisible()
    return () => {
      alive.current = false
      stop()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onBack)
      window.removeEventListener('pageshow', onBack)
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

  // Relógio só para o "há 25 s" dos pedidos e o tempo da atividade das sessões
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => window.clearInterval(timer)
  }, [])

  // Responde o pedido; some da lista na hora quando a ponte aceita (a leitura seguinte confirma)
  const send = useCallback(
    async (requestId: string, body: AnswerBody) => {
      const result = await answerRequest({ host, token }, body)
      if (result.ok) {
        setHidden((current) => new Set(current).add(requestId))
        void refresh()
      } else if (result.error === 'revoked') setError('revoked')
      else if (result.error === 'gone' || result.error === 'unavailable') void refresh()
      return result
    },
    [host, token, refresh],
  )

  const markRevoked = useCallback(() => setError('revoked'), [])
  const [battery, setBattery] = useState<PcBattery | null>(null) // bateria do PC, vinda do PcControl, para o ícone da aba Energia
  const requests = (data?.claude.requests ?? []).filter((r) => !hidden.has(r.id))
  // Com "Notch inteiro no celular" ligado no PC, a aba Agora é o notch espelhado (ele mesmo mostra e responde os pedidos do Claude) e a aba Controle é a aba Note dele
  const mirrorOn = data?.mirror === true
  const mirroredNow = mirrorOn && tab === 'now'
  const mirrored = mirrorOn && (tab === 'now' || tab === 'control')
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col gap-3 p-5 pb-24">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Voltar ao painel" className="flex h-10 shrink-0 items-center rounded-full bg-white/10 px-4 text-sm font-semibold ring-1 ring-white/15 transition active:scale-[0.98]">
          ‹ Painel
        </button>
        <h1 className="min-w-0 truncate text-xl font-semibold">{note.label}</h1>
      </div>
      <ConnectionSeal key={`seal-${id}-${token}`} note={{ host, token }} />
      {link === 'retrying' && !error && (
        <p role="status" className="rounded-xl bg-white/[0.06] px-3 py-2 text-sm text-white/70">
          {RETRYING_TEXT}
        </p>
      )}
      {link === 'slow' && !error && (
        <p role="status" className="text-xs text-white/45">
          {SLOW_TEXT}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-amber-300">
          {ERROR_TEXT[error]}
        </p>
      )}
      {error === 'network' && (() => {
        const problem = phoneBanner(['network'], online)
        return problem ? <TailscaleBanner kind={problem} /> : null
      })()}
      {/* na 1ª falha da conexão o que já estava na tela fica, esmaecido, sob a faixa "Reconectando…" */}
      <div className={`flex flex-col gap-3 transition-opacity ${link === 'retrying' && !error ? 'opacity-50' : ''}`}>
      {/* texto que o PC deixou para este celular (botão no notch): em qualquer aba, no topo; só aparece quando há um */}
      {data && <ClipStrip key={`clip-${id}-${token}`} note={{ host, token }} onRevoked={markRevoked} />}
      {/* arquivo que o PC deixou para baixar (arrastar para a pílula ou Note › Celular › Mandar arquivo…): em qualquer aba, no topo */}
      {data && <FileStrip key={`file-${id}-${token}`} note={{ host, token }} onRevoked={markRevoked} />}
      {data && !mirroredNow && requests.length > 0 && (
        <section aria-label="Pedidos do Claude" className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-amber-300">Claude precisa de você{requests.length > 1 ? ` (${requests.length})` : ''}</p>
          {requests.map((request) => (
            <RequestCard key={request.id} request={request} now={now} highlight={focusId === request.id} onSend={(body) => send(request.id, body)} />
          ))}
        </section>
      )}
      {data && mirrored && (
        <PhoneErrorBoundary key={`notchb-${id}-${token}`} resetKey={tab} name={tab === 'control' ? 'Controle' : 'Agora'}>
          <PhoneNotch key={`notch-${id}-${token}`} note={{ host, token }} tab={tab === 'control' ? 'control' : 'now'} onRevoked={markRevoked} />
        </PhoneErrorBoundary>
      )}
      {data && tab === 'now' && !mirrored && <ClaudeSessions sessions={data.claude.sessions} now={now} />}
      {data && <PhoneErrorBoundary key={`pcb-${id}-${token}`} resetKey={tab} name={`Controlar o PC (${tab})`}><PcControl key={`pc-${id}-${token}`} onBattery={setBattery} note={{ host, token }} pcName={note.pcName || note.label} gameMode={data.gameMode} notchAlive={data.notch.alive} tab={tab} mirrored={mirrored} onRevoked={markRevoked} /></PhoneErrorBoundary>}
      {!data && !error && <p className="text-sm text-white/45">Carregando…</p>}
      </div>
      {tab === 'settings' && (
        <>
          {data && <PushCard key={id} note={{ id, host, token }} onRevoked={markRevoked} />}
          <Connection key={`${id}-${token}`} note={note} onRename={onRename} onRemove={onRemove} onReconnect={onReconnect} revoked={revoked} removeRisk={removeRisk} onCarry={onCarry} />
        </>
      )}
      <TabBar tab={tab} onChange={setTab} battery={battery} badge={{ now: requests.length > 0 && tab !== 'now' }} />
    </div>
  )
}
