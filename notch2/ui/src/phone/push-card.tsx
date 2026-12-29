import { useCallback, useEffect, useState } from 'react'
import { disablePush, enablePush, readPushStatus, syncPush, type PushNote } from './panel-push'
import { fetchPushInfo, sendPushTest } from './phone-api'
import { deliveredText, ERROR_TEXT, NOTICE_TEXT_DETAIL, NOTICE_TEXT_LABEL, PUSH_RELINK_TEXT, PUSH_TEST_TEXT, PUSH_TEXT, type PushInfo, type PushStatus } from './phone-logic'

// Cartão "Avisos": liga e desliga o push deste note neste aparelho (a permissão do navegador só sai de um toque), mostra se a ponte está entregando
// (última entrega), manda um aviso de teste e guarda o interruptor "Mostrar o conteúdo nos avisos" (só neste aparelho, por note). A renovação da inscrição ao abrir o app é de panel-app.tsx (syncAllPush), para todos os notes.
export function PushCard({ note, wantPush, noticeText, onWantPush, onNoticeText, onRevoked }: { note: PushNote; wantPush?: boolean; noticeText?: boolean; onWantPush: (want: boolean) => void; onNoticeText: (on: boolean) => void; onRevoked: () => void }) {
  const [status, setStatus] = useState<PushStatus | null>(null)
  /** O que a ponte diz do aparelho e a hora em que respondeu (para o "há N min" não depender do relógio durante o desenho da tela) */
  const [bridge, setBridge] = useState<{ info: PushInfo; at: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testText, setTestText] = useState('')
  const [error, setError] = useState('')
  const [detail, setDetail] = useState('') // motivo técnico da falha, para poder dizer o que o navegador respondeu

  const { id, host, token } = note
  const reload = useCallback(() => {
    void readPushStatus({ id, host, token }).then(setStatus)
    // ponte antiga (sem a rota) ou sem resposta: o cartão só não mostra a última entrega
    void fetchPushInfo({ host, token }).then((result) => setBridge(result.ok ? { info: result.data, at: Date.now() } : null))
  }, [id, host, token])
  useEffect(() => {
    reload()
  }, [reload])

  const turnOn = async () => {
    setBusy(true)
    setError('')
    setDetail('')
    setTestText('')
    const result = await enablePush({ id, host, token })
    setBusy(false)
    if (result.ok) onWantPush(true)
    else {
      if (result.reason === 'revoked') return onRevoked()
      if (result.reason === 'failed' && result.detail) setDetail(result.detail)
      if (result.reason !== 'denied' && result.reason !== 'unsupported') setError(result.reason === 'failed' ? 'Não consegui ligar os avisos neste navegador. Tente de novo.' : ERROR_TEXT[result.reason])
    }
    reload()
  }
  const turnOff = async () => {
    setBusy(true)
    setTestText('')
    onWantPush(false) // antes de tudo: nenhuma sincronização pode religar o que ele acabou de desligar
    await disablePush({ id, host, token })
    setBusy(false)
    reload()
  }
  const runTest = async () => {
    setTesting(true)
    setTestText('')
    const { kind } = await sendPushTest({ host, token })
    if (kind === 'revoked') {
      setTesting(false)
      return onRevoked()
    }
    setTestText(PUSH_TEST_TEXT[kind])
    if (kind === 'lost') {
      // a inscrição acabou no servidor de push: troca por uma nova (a permissão já está concedida; nunca pede de novo)
      const again = await syncPush({ id, host, token, wantPush: true }, { fresh: true })
      setTestText(again.sent ? PUSH_RELINK_TEXT.ok : PUSH_RELINK_TEXT.fail)
    }
    setTesting(false)
    reload()
  }

  if (!status) return null
  const lost = status === 'on' && bridge?.info.state === 'lost'
  const showText = noticeText !== false // ausente = ligado
  return (
    <div className="rounded-2xl bg-white/[0.06] p-4">
      <p className="mb-1 text-sm font-semibold text-white/80">Avisos neste celular</p>
      {status === 'on' && !lost && <p className="mb-1 text-sm font-semibold text-emerald-300">Avisos ligados neste celular</p>}
      {lost && <p className="mb-1 text-sm font-semibold text-amber-300">O Google encerrou a inscrição dos avisos. Toque em "Mandar um aviso de teste" para ligar de novo.</p>}
      <p className="text-sm text-white/60">{PUSH_TEXT[status]}</p>
      {status === 'on' && bridge && !lost && <p data-push-delivered="" className="mt-1 text-xs text-white/45">{deliveredText(bridge.info.lastOkAt, bridge.at)}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
      {error && detail && <p data-push-detail="" className="mt-1 break-words text-xs text-white/40">Motivo: {detail}</p>}
      {status === 'off' && (
        <button type="button" disabled={busy} onClick={() => void turnOn()} className="mt-3 h-11 w-full rounded-full bg-white/10 text-sm font-semibold ring-1 ring-white/20 transition active:scale-[0.98] disabled:opacity-50">
          {busy ? 'Ligando…' : 'Ativar avisos'}
        </button>
      )}
      {status === 'on' && (
        <>
          <button type="button" disabled={busy || testing} onClick={() => void runTest()} className="mt-3 h-11 w-full rounded-full bg-white/10 text-sm font-semibold ring-1 ring-white/20 transition active:scale-[0.98] disabled:opacity-50">
            {testing ? 'Mandando…' : 'Mandar um aviso de teste'}
          </button>
          {testText && (
            <p role="status" data-push-test="" className="mt-2 text-sm text-white/70">
              {testText}
            </p>
          )}
          <button type="button" disabled={busy || testing} onClick={() => void turnOff()} className="mt-3 h-11 w-full rounded-full text-sm text-white/60 underline decoration-white/25 underline-offset-4 disabled:opacity-50">
            Desligar avisos
          </button>
        </>
      )}
      {wantPush === false && status === 'off' && <p className="mt-2 text-xs text-white/40">Você desligou os avisos deste note: o app não liga sozinho.</p>}
      {(status === 'on' || status === 'off') && (
        <button type="button" role="switch" aria-checked={showText} data-notice-text="" onClick={() => onNoticeText(!showText)} className="mt-3 flex min-h-11 w-full items-center gap-3 rounded-xl bg-white/[0.06] px-3 py-2 text-left text-sm transition active:scale-[0.99]">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-white">{NOTICE_TEXT_LABEL}</span>
            <span className="block text-xs text-white/45">{NOTICE_TEXT_DETAIL}</span>
          </span>
          <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${showText ? 'bg-emerald-400' : 'bg-white/20'}`}>
            <span className={`h-5 w-5 rounded-full bg-white transition ${showText ? 'translate-x-5' : ''}`} />
          </span>
        </button>
      )}
    </div>
  )
}
