import { Volume1, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import { osdFill, osdIcon, osdLabel, type KeyOsdIcon, type KeyOsdInfo } from '../lib/key-osd'

const ICONS: Record<KeyOsdIcon, LucideIcon> = { muted: VolumeX, off: VolumeX, low: Volume1, high: Volume2 }

// Aviso das teclas de volume e mudo: ícone, barra e número (ou "Mudo"). Só a barra anima, e só enquanto o número muda (sem animação em loop)
export function KeyOsd({ info }: { info: KeyOsdInfo }) {
  const Icon = ICONS[osdIcon(info)]
  const muted = info.muted
  return (
    <div className="flex h-full items-center gap-3 px-5" data-key-osd={info.kind}>
      <Icon size={18} className={muted ? 'shrink-0 text-rose-300' : 'shrink-0 text-white/90'} />
      <div className="h-[5px] min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.16]">
        <div className="h-full rounded-full bg-white transition-[width] duration-100 ease-out" style={{ width: `${osdFill(info)}%` }} />
      </div>
      <span className={`w-[42px] shrink-0 text-right text-[12.5px] font-semibold tabular-nums ${muted ? 'text-rose-300' : 'text-white'}`}>{osdLabel(info)}</span>
    </div>
  )
}
