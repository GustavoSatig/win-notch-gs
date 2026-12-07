import { useEffect, useRef, useState } from 'react'
import { AppWindow, Bell, ChevronDown, ChevronUp, Grid2x2, SlidersVertical, type LucideIcon } from 'lucide-react'
import { send } from '../lib/bridge'
import type { TaskbarKey } from '../lib/taskbar'

// Tudo que ainda abre o Windows (o que o notch tem no lugar fica fora): o texto sempre diz "do Windows"
const ITEMS: { key: TaskbarKey; label: string; icon: LucideIcon }[] = [
  { key: 'start', label: 'Iniciar do Windows', icon: Grid2x2 },
  { key: 'notifications', label: 'Notificações do Windows', icon: Bell },
  { key: 'quick', label: 'Configurações rápidas do Windows', icon: SlidersVertical },
  { key: 'tray', label: 'Bandeja do Windows', icon: ChevronUp },
]

// Botão "Windows" da aba Apps: lista com o que só o Windows abre (funciona com a barra escondida)
export function WindowsMenu({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // Fecha ao apertar fora e com Esc (só a lista, não o notch)
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        title="Abrir algo do Windows"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition hover:bg-white/10 hover:text-white active:scale-95 ${
          open ? 'bg-white/[0.14] text-white' : 'bg-white/[0.06] text-white/65'
        }`}
      >
        <AppWindow size={14} />
        Windows
        <ChevronDown size={12} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute top-[calc(100%+4px)] right-0 z-30 flex w-[270px] flex-col rounded-xl bg-[#121219] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1),0_6px_18px_rgb(0_0_0/0.45)]"
        >
          {ITEMS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onDone()
                send({ type: 'taskbarKey', key })
              }}
              className="flex h-[30px] items-center gap-2.5 rounded-lg px-2.5 text-left text-[12px] whitespace-nowrap text-white/85 transition hover:bg-white/10 hover:text-white"
            >
              <Icon size={14} className="shrink-0 text-white/55" />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
