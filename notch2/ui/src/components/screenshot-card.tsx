import { useEffect } from 'react'
import { ClipboardCheck, ClipboardCopy, Image as ImageIcon, Smartphone, TriangleAlert, X } from 'lucide-react'
import { usePhoneInfo } from '../hooks/use-phone'
import { usePhoneTransferInfo } from '../hooks/use-phone-transfer'
import type { ScreenshotCardState } from '../hooks/use-screenshot'
import type { LineTone } from '../lib/phone-transfer'
import { canSendShot, shotDetail, shotHasButtons, shotLine, type Screenshot } from '../lib/screenshot'

const TONE: Record<LineTone, string> = { idle: 'text-white/55', busy: 'text-amber-200/90', ok: 'text-emerald-300', warn: 'text-amber-300' }

interface ScreenshotCardProps {
  shot: Screenshot
  card: ScreenshotCardState
  /** Ajustes › Celular ligado */
  phoneEnabled: boolean
  /** em chamada a tela pode estar compartilhada: ícone no lugar da miniatura */
  discreet: boolean
}

// Print novo (600x76, 8 s, parado com o mouse em cima): miniatura (clicar abre), tamanho e [Copiar caminho] [Celular] [Abrir] ×.
// A margem da esquerda deixa livre o canto de baixo, onde fica o chip "+2" dos avisos empilhados (ask-stack.tsx)
export function ScreenshotCard({ shot, card, phoneEnabled, discreet }: ScreenshotCardProps) {
  const phone = usePhoneInfo()
  const { out } = usePhoneTransferInfo()
  const { step, pending, act, hover, dismiss } = card
  // Coberto por outro cartão ou fechado: o pointerleave não vem, então o mouse conta como fora
  useEffect(() => () => hover(false), [hover])
  const line = shotLine(step, out)
  const buttons = shotHasButtons(step)
  const button = 'flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-semibold transition active:scale-95 disabled:opacity-50'
  const plain = `${button} bg-white/10 text-white/85 hover:bg-white/15`
  return (
    <div className="flex h-full items-center gap-2 pr-3 pl-9" role="status" data-screenshot={step} onPointerEnter={() => hover(true)} onPointerLeave={() => hover(false)}>
      {shot.thumb && !discreet ? (
        <button type="button" title="Abrir o print" aria-label="Abrir o print" disabled={pending !== null || !buttons} onClick={() => act('open')} className="grid h-[60px] w-24 shrink-0 place-items-center">
          <img src={shot.thumb} alt="" draggable={false} className="max-h-[60px] max-w-24 rounded-md ring-1 ring-white/15" />
        </button>
      ) : (
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.09] text-white/70">
          <ImageIcon size={17} />
        </span>
      )}
      <div className="min-w-0 flex-1 pl-1">
        <p className="truncate text-[12.5px] font-semibold text-white">Print</p>
        <p className={`flex min-w-0 items-center gap-1.5 text-[11.5px] ${line ? TONE[line.tone] : 'text-white/55'}`} data-screenshot-line={line?.tone ?? 'detail'}>
          {line?.tone === 'busy' && <Smartphone size={12} className="shrink-0" />}
          {line?.tone === 'ok' && <ClipboardCheck size={13} className="shrink-0" />}
          {line?.tone === 'warn' && !buttons && <TriangleAlert size={13} className="shrink-0" />}
          <span className="truncate" title={line?.text}>
            {line?.text ?? shotDetail(shot)}
          </span>
        </p>
      </div>
      {buttons && (
        <>
          <button type="button" disabled={pending !== null} onClick={() => act('copyPath')} className={`${button} bg-sky-400/25 text-sky-50 hover:bg-sky-400/35`}>
            <ClipboardCopy size={13} />
            Copiar caminho
          </button>
          {canSendShot(phoneEnabled, phone) && (
            <button type="button" title="Mandar para o celular" disabled={pending !== null} onClick={() => act('send')} className={plain}>
              <Smartphone size={13} />
              Celular
            </button>
          )}
          <button type="button" disabled={pending !== null} onClick={() => act('open')} className={plain}>
            Abrir
          </button>
        </>
      )}
      <button type="button" title="Fechar" aria-label="Fechar" onClick={dismiss} className="grid size-7 shrink-0 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white">
        <X size={14} />
      </button>
    </div>
  )
}
