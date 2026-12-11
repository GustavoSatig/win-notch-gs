import { useEffect, useRef, useState } from 'react'
import { Accessibility, AppWindow, Bell, Cast, ChevronDown, ChevronUp, Grid2x2, MonitorUp, Moon, Plane, SlidersVertical, Wifi, type LucideIcon } from 'lucide-react'
import { send } from '../lib/bridge'
import type { LaunchTarget } from '../lib/device'
import type { TaskbarKey } from '../lib/taskbar'

type Item = { label: string; icon: LucideIcon } & ({ key: TaskbarKey } | { target: LaunchTarget })
// Duas colunas (com os itens novos a lista de uma coluna só passaria da altura do painel).
// Esquerda: tudo que ainda abre o Windows (o que o notch tem no lugar fica fora): o texto sempre diz "do Windows".
// Direita: atalhos rápidos que só o Windows tem (Win+P, Win+K e as telas de Configurações, por launch)
const COLUMNS: Item[][] = [
  [
    { key: 'start', label: 'Iniciar do Windows', icon: Grid2x2 },
    { key: 'notifications', label: 'Notificações do Windows', icon: Bell },
    { key: 'quick', label: 'Configurações rápidas do Windows', icon: SlidersVertical },
    { key: 'tray', label: 'Bandeja do Windows', icon: ChevronUp },
  ],
  [
    { key: 'project', label: 'Projetar a tela', icon: MonitorUp },
    { key: 'cast', label: 'Transmitir para uma tela', icon: Cast },
    { target: 'airplane', label: 'Modo avião', icon: Plane },
    { target: 'nightlight', label: 'Luz noturna', icon: Moon },
    { target: 'hotspot', label: 'Zona Wi-Fi (hotspot)', icon: Wifi },
    { target: 'access', label: 'Acessibilidade', icon: Accessibility },
  ],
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
          className="absolute top-[calc(100%+4px)] right-0 z-30 flex w-max rounded-xl bg-[#121219] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1),0_6px_18px_rgb(0_0_0/0.45)]"
        >
          {COLUMNS.map((column, i) => (
            <div key={i} className={`flex flex-col ${i > 0 ? 'ml-1 border-l border-white/10 pl-1' : ''}`}>
              {column.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false)
                    onDone()
                    if ('key' in item) send({ type: 'taskbarKey', key: item.key })
                    else send({ type: 'launch', target: item.target })
                  }}
                  className="flex h-[30px] items-center gap-2.5 rounded-lg px-2.5 text-left text-[12px] whitespace-nowrap text-white/85 transition hover:bg-white/10 hover:text-white"
                >
                  <item.icon size={14} className="shrink-0 text-white/55" />
                  {item.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
