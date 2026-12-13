import { useCallback, useEffect, useState } from 'react'
import { disablePush, enablePush, readPushStatus, syncPush, type PushNote } from './panel-push'
import { ERROR_TEXT, PUSH_TEXT, type PushStatus } from './phone-logic'

// Cartão "Avisos": liga e desliga o push deste note neste aparelho (a permissão do navegador só sai de um toque)
export function PushCard({ note, onRevoked }: { note: PushNote; onRevoked: () => void }) {
  const [status, setStatus] = useState<PushStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState('') // motivo técnico da falha, para poder dizer o que o navegador respondeu

  const { id, host, token } = note
  const reload = useCallback(() => void readPushStatus({ id, host, token }).then(setStatus), [id, host, token])
  useEffect(() => {
    reload()
    void syncPush({ id, host, token }).then(reload)
  }, [id, host, token, reload])

  const turnOn = async () => {
    setBusy(true)
    setError('')
    setDetail('')
    const result = await enablePush({ id, host, token })
    setBusy(false)
    if (!result.ok) {
      if (result.reason === 'revoked') return onRevoked()
      if (result.reason === 'failed' && result.detail) setDetail(result.detail)
      if (result.reason !== 'denied' && result.reason !== 'unsupported') setError(result.reason === 'failed' ? 'Não consegui ligar os avisos neste navegador. Tente de novo.' : ERROR_TEXT[result.reason])
    }
    reload()
  }
  const turnOff = async () => {
    setBusy(true)
    await disablePush({ id, host, token })
    setBusy(false)
    reload()
  }

  if (!status) return null
  return (
    <div className="rounded-2xl bg-white/[0.06] p-4">
      <p className="mb-1 text-sm font-semibold text-white/80">Avisos neste celular</p>
      <p className="text-sm text-white/60">{PUSH_TEXT[status]}</p>
      {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
      {error && detail && <p data-push-detail="" className="mt-1 break-words text-xs text-white/40">Motivo: {detail}</p>}
      {status === 'off' && (
        <button type="button" disabled={busy} onClick={() => void turnOn()} className="mt-3 h-11 w-full rounded-full bg-white/10 text-sm font-semibold ring-1 ring-white/20 transition active:scale-[0.98] disabled:opacity-50">
          {busy ? 'Ligando…' : 'Ativar avisos'}
        </button>
      )}
      {status === 'on' && (
        <button type="button" disabled={busy} onClick={() => void turnOff()} className="mt-3 h-11 w-full rounded-full text-sm text-white/60 underline decoration-white/25 underline-offset-4 disabled:opacity-50">
          Desligar avisos
        </button>
      )}
    </div>
  )
}
