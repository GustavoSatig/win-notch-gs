import { Volume1, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import { osdFill, osdIcon, osdLabel, type KeyOsdIcon, type KeyOsdInfo } from '../lib/key-osd'

const ICONS: Record<KeyOsdIcon, LucideIcon> = { muted: VolumeX, off: VolumeX, low: Volume1, high: Volume2 }

// Aviso das teclas de volume e mudo: ícone, barra e número (ou "Mudo"). Só a barra anima, e só enquanto o número muda (sem animação em loop)
// Com `overlay` (painel aberto): uma faixa de 260 x 30 no topo do painel, por cima do cabeçalho, sem pegar o mouse
export function KeyOsd({ info, overlay = false }: { info: KeyOsdInfo; overlay?: boolean }) {
  const Icon = ICONS[osdIcon(info)]
  const muted = info.muted
  return (
    <div
      className={overlay ? 'pointer-events-none absolute top-1 left-1/2 z-30 flex h-[30px] w-[260px] -translate-x-1/2 items-center gap-2.5 rounded-full bg-[#121219] px-3.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12),0_4px_14px_rgb(0_0_0/0.5)]' : 'flex h-full items-center gap-3 px-5'}
      data-key-osd={info.kind}
      data-key-osd-overlay={overlay ? '' : undefined}
    >
      <Icon size={overlay ? 15 : 18} className={muted ? 'shrink-0 text-rose-300' : 'shrink-0 text-white/90'} />
      <div className="h-[5px] min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.16]">
        <div className="h-full rounded-full bg-white transition-[width] duration-100 ease-out" style={{ width: `${osdFill(info)}%` }} />
      </div>
      <span className={`${overlay ? 'w-[38px]' : 'w-[42px]'} shrink-0 text-right text-[12.5px] font-semibold tabular-nums ${muted ? 'text-rose-300' : 'text-white'}`}>{osdLabel(info)}</span>
    </div>
  )
}
