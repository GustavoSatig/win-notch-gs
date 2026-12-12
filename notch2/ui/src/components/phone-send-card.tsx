import { ChevronLeft, ClipboardCheck, ClipboardCopy, LoaderCircle, Smartphone, TriangleAlert } from 'lucide-react'
import { useNow } from '../hooks/use-now'
import { usePhoneTransfer } from '../hooks/use-phone-transfer'
import { lengthText, outLine, type LineTone } from '../lib/phone-transfer'
import type { PhoneDevice } from '../lib/phone'

const TONE: Record<LineTone, string> = { idle: 'text-white/45', busy: 'text-amber-200/90', ok: 'text-emerald-300', warn: 'text-amber-300' }

interface PhoneSendCardProps {
  devices: PhoneDevice[]
  onBack: () => void
}

// Tela Note › Celular: [Mandar o texto copiado] lê a área de transferência do PC (o host, nunca esta tela) e deixa o texto para o celular pegar (2 min, uso único).
// A linha de baixo conta o estado: lendo, esperando, copiado no aparelho, venceu ou recusado (com o motivo). O texto não aparece em lugar nenhum daqui
export function PhoneSendCard({ devices, onBack }: PhoneSendCardProps) {
  const { info, at, sendClip } = usePhoneTransfer()
  const now = useNow(1000, true)
  const line = outLine(info.out, at ? Math.max(0, now - at) : 0)
  const reading = info.out?.state === 'reading'
  const waiting = info.out?.state === 'waiting'
  const names = devices.map((d) => d.name).join(', ')

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2" data-phone-send>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Celular
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40">{names}</span>
      </div>
      <section className="card flex min-h-0 flex-1 flex-col justify-center gap-3 py-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/[0.07] text-white/70">
            <Smartphone size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-white">Texto do PC para o celular</p>
            <p data-phone-send-line={line.tone} className={`flex items-center gap-1.5 text-[12px] ${TONE[line.tone]}`}>
              {(reading || waiting) && <LoaderCircle size={12} className="shrink-0 animate-spin" />}
              {line.tone === 'ok' && <ClipboardCheck size={13} className="shrink-0" />}
              {line.tone === 'warn' && <TriangleAlert size={13} className="shrink-0" />}
              <span className="min-w-0 flex-1 truncate">{line.text}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={reading}
            onClick={sendClip}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.12] px-4 text-[12.5px] font-semibold text-white transition hover:bg-white/[0.2] active:scale-95 disabled:opacity-50"
          >
            <ClipboardCopy size={14} />
            Mandar o texto copiado
          </button>
        </div>
        <p className="px-1 text-[11.5px] leading-snug text-white/40">
          Só texto, até 20 000 caracteres, e só quando você aperta o botão. O celular recebe um aviso e copia com um toque; o texto some em 2 minutos ou depois da primeira cópia.
          {info.inbox.length > 0 && (
            <>
              {' '}
              Do celular para o PC: {info.inbox.length === 1 ? '1 texto' : `${info.inbox.length} textos`} nesta sessão (o último com {lengthText(info.inbox[0].length)}).
            </>
          )}
        </p>
      </section>
    </div>
  )
}
