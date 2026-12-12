import { useEffect, useId, useState } from 'react'
import { BTN, BTN_DANGER } from './control-parts'
import { ARM_MS } from './power-confirm'

// Uma tela de confirmação no lugar do conteúdo da seção (sem janela por cima). O botão de confirmar só vale `armMs` depois de aparecer:
// o toque que abriu a tela não confirma. Quem usa troca a `key` a cada etapa (o botão trava de novo)

export interface ConfirmStepProps {
  title: string
  text: string
  cancel: string
  ok: string
  /** "Confirmação 2 de 3" */
  progress?: string
  armMs?: number
  disabled?: boolean
  onCancel: () => void
  onOk: () => void
}

export function ConfirmStep({ title, text, cancel, ok, progress, armMs = ARM_MS, disabled = false, onCancel, onOk }: ConfirmStepProps) {
  const [armed, setArmed] = useState(false)
  const titleId = useId()
  useEffect(() => {
    const timer = window.setTimeout(() => setArmed(true), armMs)
    return () => window.clearTimeout(timer)
  }, [armMs])
  return (
    <div role="alertdialog" aria-labelledby={titleId} aria-describedby={`${titleId}-t`} className="flex flex-col gap-2 rounded-xl bg-rose-400/10 p-3 ring-1 ring-rose-300/25">
      {progress && <p className="text-xs text-white/50">{progress}</p>}
      <p id={titleId} className="text-base font-semibold text-white">
        {title}
      </p>
      <p id={`${titleId}-t`} className="text-sm text-rose-100/90">
        {text}
      </p>
      <div className="mt-1 flex gap-2">
        <button type="button" disabled={disabled} onClick={onCancel} className={BTN}>
          {cancel}
        </button>
        <button type="button" disabled={disabled || !armed} onClick={onOk} className={BTN_DANGER}>
          {ok}
        </button>
      </div>
    </div>
  )
}
