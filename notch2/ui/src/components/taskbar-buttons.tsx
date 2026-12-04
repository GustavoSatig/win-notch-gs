import { Bell, Grid2x2, SlidersVertical, type LucideIcon } from 'lucide-react'
import { send } from '../lib/bridge'
import type { TaskbarKey } from '../lib/taskbar'

const BUTTONS: { key: TaskbarKey; label: string; icon: LucideIcon }[] = [
  { key: 'start', label: 'Iniciar (Win)', icon: Grid2x2 },
  { key: 'notifications', label: 'Notificações (Win+N)', icon: Bell },
  { key: 'quick', label: 'Configurações rápidas (Win+A)', icon: SlidersVertical },
]

// Botões da barra do Windows (Iniciar, Notificações, Configurações rápidas): funcionam com a barra escondida
export function TaskbarButtons({ onDone }: { onDone: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      {BUTTONS.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          type="button"
          title={label}
          aria-label={label}
          onClick={() => {
            onDone()
            send({ type: 'taskbarKey', key })
          }}
          className="grid size-8 place-items-center rounded-full bg-white/[0.06] text-white/60 transition hover:bg-white/[0.12] hover:text-white active:scale-95"
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  )
}
