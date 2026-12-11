import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LogOut, Lock, Moon, Power, RotateCw, Settings, SquareTerminal, Cpu, ListChecks } from 'lucide-react'
import { POWER_ARM_MS, cancelPower, powerItems, powerLabel, pressPowerItem, type PowerIconName, type PowerItemId, type PowerMenuState, type PowerPlatform, POWER_MENU_IDLE } from '../lib/power-menu'

const ICONS: Record<PowerIconName, ReactNode> = {
  lock: <Lock size={14} />,
  moon: <Moon size={14} />,
  restart: <RotateCw size={14} />,
  power: <Power size={14} />,
  logout: <LogOut size={14} />,
  taskmgr: <ListChecks size={14} />,
  devices: <Cpu size={14} />,
  terminal: <SquareTerminal size={14} />,
  settings: <Settings size={14} />,
}

interface PowerMenuProps {
  platform: PowerPlatform
  /** executa o item (o notch manda o launch ao host e fecha o menu) */
  onRun: (id: PowerItemId) => void
  /** Esc sem nada armado: fecha o menu */
  onClose: () => void
}

// Menu do botão direito no ⊞ do dock: Energia (Bloquear, Suspender, Reiniciar, Desligar, Sair) e Atalhos (Gerenciadores, Terminal, Configurações).
// Suspender, Reiniciar, Desligar e Sair pedem um segundo clique em 4 s ("Reiniciar? Clique de novo"); sair do item, Esc ou o prazo cancelam.
// Altura do cartão: powerMenuHeight (lib/power-menu.ts)
export function PowerMenu({ platform, onRun, onClose }: PowerMenuProps) {
  const [state, setState] = useState<PowerMenuState>(POWER_MENU_IDLE)
  const [active, setActive] = useState(-1)
  const items = powerItems(platform)
  const armed = state.armed?.id ?? null
  const stateRef = useRef(state)
  const activeRef = useRef(active)
  useEffect(() => {
    stateRef.current = state
    activeRef.current = active
  })

  // Prazo do item armado
  useEffect(() => {
    if (!state.armed) return
    const timer = window.setTimeout(() => setState(cancelPower()), POWER_ARM_MS)
    return () => window.clearTimeout(timer)
  }, [state.armed])

  const press = (id: PowerItemId) => {
    const r = pressPowerItem(stateRef.current, id, Date.now(), platform)
    setState(r.state)
    if (r.run) onRun(r.run)
  }

  // Teclado: setas, Enter e Esc (Esc primeiro desarma, depois fecha)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        if (stateRef.current.armed) setState(cancelPower())
        else onClose()
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const n = items.length
        setActive((a) => (event.key === 'ArrowDown' ? (a + 1) % n : (a - 1 + n) % n))
      } else if (event.key === 'Enter' && activeRef.current >= 0) {
        event.preventDefault()
        press(items[activeRef.current].id)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, platform])

  return (
    <div data-power-menu className="flex h-full flex-col p-2" role="menu">
      <div className="flex h-[26px] shrink-0 items-center gap-2 px-1.5">
        <Power size={14} className="shrink-0 text-white/55" />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">Energia e atalhos</span>
      </div>
      {items.map((item, i) => {
        const isArmed = armed === item.id
        const separator = i > 0 && items[i - 1].section !== item.section
        return (
          <div key={item.id} className="contents">
            {separator && <div className="my-1 h-px shrink-0 bg-white/10" />}
            <button
              type="button"
              role="menuitem"
              data-power-item={item.id}
              onClick={() => press(item.id)}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => {
                setActive(-1)
                if (stateRef.current.armed?.id === item.id) setState(cancelPower())
              }}
              className={`flex h-7 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-[12px] whitespace-nowrap transition ${
                isArmed ? 'bg-red-500/25 font-semibold text-red-200' : active === i ? 'bg-white/10 text-white' : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className={`shrink-0 ${isArmed ? 'text-red-300' : 'text-white/55'}`}>{ICONS[item.icon]}</span>
              <span className="min-w-0 flex-1 truncate">{powerLabel(item, isArmed)}</span>
            </button>
          </div>
        )
      })}
    </div>
  )
}
