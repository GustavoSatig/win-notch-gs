import { Eye, MousePointer2, X } from 'lucide-react'
import { useClock } from '../hooks/use-clock'
import { formatScreenLeft, screenShareHeadline, screenShareLeft, screenShareWhich, type ScreenShare } from '../lib/screen-share'

// Aviso na tela (440x54): "O celular está vendo a tela" (ou "...controlando a tela", num vermelho mais forte), qual tela e quanto falta. [Parar] corta a
// sessão na hora (vista e controle); o × só fecha o aviso (o chip vermelho continua enquanto o celular vê). Aparece por alguns segundos ao começar,
// ao ligar o controle e reabre pelo chip
export function ScreenViewCard({ share, onStop, onClose }: { share: ScreenShare; onStop: () => void; onClose: () => void }) {
  const now = useClock(1000)
  const left = screenShareLeft(share, now.getTime())
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-4">
      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${share.control ? 'bg-red-500/50 text-white' : 'bg-red-400/15 text-red-300'}`}>
        {share.control ? <MousePointer2 size={17} /> : <Eye size={17} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white">{screenShareHeadline(share)}</p>
        <p className="truncate text-[11.5px] text-white/55 tabular-nums">
          {screenShareWhich(share)}
          {left > 0 && ` · ${formatScreenLeft(left)}`}
        </p>
      </div>
      <button
        type="button"
        onClick={onStop}
        className="flex h-8 shrink-0 items-center rounded-full bg-red-400/20 px-3 text-[12px] font-semibold text-red-100 transition hover:bg-red-400/30 active:scale-95"
      >
        Parar
      </button>
      <button
        type="button"
        title="Fechar o aviso"
        aria-label="Fechar o aviso"
        onClick={onClose}
        className="grid size-7 shrink-0 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
      >
        <X size={13} />
      </button>
    </div>
  )
}
