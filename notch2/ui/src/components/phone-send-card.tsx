import { ChevronLeft, ClipboardCheck, ClipboardCopy, FileCheck, FileUp, LoaderCircle, Smartphone, TriangleAlert, X } from 'lucide-react'
import { useNow } from '../hooks/use-now'
import { usePhoneTransfer } from '../hooks/use-phone-transfer'
import { FILE_TTL_MIN, fileActive, fileLine, lengthText, outLine, type LineTone } from '../lib/phone-transfer'
import type { PhoneDevice } from '../lib/phone'

const TONE: Record<LineTone, string> = { idle: 'text-white/45', busy: 'text-amber-200/90', ok: 'text-emerald-300', warn: 'text-amber-300' }

interface PhoneSendCardProps {
  devices: PhoneDevice[]
  onBack: () => void
}

// Tela Note › Celular: [Mandar o texto copiado] lê a área de transferência do PC (o host, nunca esta tela) e deixa o texto para o celular pegar (2 min, uso único).
// A linha de baixo conta o estado: lendo, esperando, copiado no aparelho, venceu ou recusado (com o motivo). O texto não aparece em lugar nenhum daqui
export function PhoneSendCard({ devices, onBack }: PhoneSendCardProps) {
  const { info, at, sendClip, sendPick, cancelFile } = usePhoneTransfer()
  const now = useNow(1000, true)
  const age = at ? Math.max(0, now - at) : 0
  const line = outLine(info.out, age)
  const fileState = fileLine(info.out, age)
  const active = fileActive(info.out)
  const reading = info.out?.state === 'reading'
  const waiting = info.out?.kind !== 'file' && info.out?.state === 'waiting' // a linha do texto; o arquivo tem a dele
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
      {/* centrado quando cabe; quando não cabe, rola por dentro (a margem automática, ao contrário do justify-center, não corta o topo) */}
      <section className="card card-scroll flex min-h-0 flex-1 flex-col gap-3 py-3 [&>:first-child]:mt-auto [&>:last-child]:mb-auto">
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
        <div data-phone-send-file className="flex items-center gap-3 border-t border-white/10 pt-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/[0.07] text-white/70">
            <FileUp size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-white">Arquivo do PC para o celular</p>
            <p data-phone-send-file-line={fileState.tone} title={fileState.text} className={`flex items-center gap-1.5 text-[12px] ${TONE[fileState.tone]}`}>
              {active && <LoaderCircle size={12} className="shrink-0 animate-spin" />}
              {fileState.tone === 'ok' && <FileCheck size={13} className="shrink-0" />}
              {fileState.tone === 'warn' && <TriangleAlert size={13} className="shrink-0" />}
              <span className="min-w-0 flex-1 truncate">{fileState.text}</span>
            </p>
          </div>
          {active ? (
            <button
              type="button"
              data-phone-send-cancel
              onClick={cancelFile}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.12] px-4 text-[12.5px] font-semibold text-white transition hover:bg-white/[0.2] active:scale-95"
            >
              <X size={14} />
              Cancelar
            </button>
          ) : (
            <button
              type="button"
              data-phone-send-pick
              onClick={sendPick}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.12] px-4 text-[12.5px] font-semibold text-white transition hover:bg-white/[0.2] active:scale-95"
            >
              <FileUp size={14} />
              Mandar arquivo…
            </button>
          )}
        </div>
        <p className="px-1 text-[11.5px] leading-snug text-white/40">
          Um arquivo por vez, até 100 MB. Também dá para arrastar para a pílula ou o dock. O celular recebe um aviso e baixa com um toque; o link vale {FILE_TTL_MIN} minutos e uma única vez.
        </p>
      </section>
    </div>
  )
}
