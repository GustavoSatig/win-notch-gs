import { CircleCheck, Flame, X } from 'lucide-react'
import { noticeText, noticeTitle, type PrinterNotice } from '../lib/printer'

// Aviso da impressora 3D na tela (500x54): "aquecida e parada" ou "impressão terminou", com os alvos ou a duração.
// [Ver] abre Note › Impressora; o × dispensa. Sem botão que mude a impressora (o esfriar fica só na tela, com confirmação)
export function PrinterPeek({ notice, name, onOpen, onClose }: { notice: PrinterNotice; name: string; onOpen: () => void; onClose: () => void }) {
  const hot = notice.kind === 'hotIdle'
  const text = noticeText(notice)
  const Icon = hot ? Flame : CircleCheck
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-4">
      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${hot ? 'bg-amber-400/15 text-amber-300' : 'bg-emerald-400/15 text-emerald-300'}`}>
        <Icon size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white" title={noticeTitle(notice, name)}>
          {noticeTitle(notice, name)}
        </p>
        {text && <p className="truncate text-[11.5px] text-white/55 tabular-nums">{text}</p>}
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="flex h-8 shrink-0 items-center rounded-full bg-white/[0.1] px-3 text-[12px] font-semibold text-white/90 transition hover:bg-white/[0.18] active:scale-95"
      >
        Ver
      </button>
      <button
        type="button"
        title="Dispensar"
        aria-label="Dispensar aviso"
        onClick={onClose}
        className="grid size-7 shrink-0 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
      >
        <X size={13} />
      </button>
    </div>
  )
}
