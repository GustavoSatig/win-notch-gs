import { CircleCheck, CircleX, SquareTerminal, X } from 'lucide-react'
import { scriptLabel, type ScriptNotice } from '../lib/script-notice'

// Aviso vindo de script (520x54, 6 s). A primeira linha é do notch ("Script · npm") e o ícone é sempre o terminal cinza, para não passar por aviso do Claude ou do
// sistema; o título e o texto do script são texto puro na segunda linha. Só o × (nenhum link, nenhuma ação)
export function ScriptNoticeCard({ notice, onClose }: { notice: ScriptNotice; onClose: () => void }) {
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-4" role="status" data-script-notice={notice.kind}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.09] text-white/70">
        <SquareTerminal size={17} />
      </span>
      <div className="min-w-0 flex-1" title={notice.text ? `${notice.title}\n${notice.text}` : notice.title}>
        <p className="truncate text-[11px] text-white/50">{scriptLabel(notice.origin)}</p>
        <p className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
          {notice.kind === 'ok' && <CircleCheck size={13} className="shrink-0 text-emerald-300" aria-label="Deu certo" />}
          {notice.kind === 'erro' && <CircleX size={13} className="shrink-0 text-rose-300" aria-label="Deu erro" />}
          <span className={`truncate font-semibold text-white ${notice.text ? 'max-w-[65%] shrink-0' : ''}`}>{notice.title}</span>
          {notice.text && <span className="min-w-0 flex-1 truncate text-white/55">{notice.text}</span>}
        </p>
      </div>
      <button type="button" onClick={onClose} aria-label="Fechar" title="Fechar" className="grid size-7 shrink-0 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white">
        <X size={14} />
      </button>
    </div>
  )
}
