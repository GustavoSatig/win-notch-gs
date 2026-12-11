import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LogOut, Lock, Moon, Power, RotateCw, Settings, SquareTerminal, Cpu, ListChecks } from 'lucide-react'
import { powerItems, type PowerIconName, type PowerItemId, type PowerPlatform } from '../lib/power-menu'
import { confirmLabel } from '../lib/menu-confirm'
import { useConfirm } from '../hooks/use-confirm'
import { MenuHeader, MenuRow } from './menu-parts'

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
  const confirm = useConfirm()
  const [active, setActive] = useState(-1)
  const items = powerItems(platform)
  const armedRef = useRef<string | null>(null)
  const activeRef = useRef(active)
  useEffect(() => {
    armedRef.current = confirm.armedId
    activeRef.current = active
  })

  const press = (id: PowerItemId) => {
    const item = items.find((i) => i.id === id)
    if (item && confirm.press(id, item.confirm)) onRun(id)
  }

  // Teclado: setas, Enter e Esc (Esc primeiro desarma, depois fecha)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        if (armedRef.current) confirm.cancel()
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
      <MenuHeader icon={<Power size={14} />} title="Energia e atalhos" />
      {items.map((item, i) => {
        const isArmed = confirm.armedId === item.id
        const separator = i > 0 && items[i - 1].section !== item.section
        return (
          <div key={item.id} className="contents">
            {separator && <div className="my-1 h-px shrink-0 bg-white/10" />}
            <MenuRow
              data-power-item={item.id}
              icon={ICONS[item.icon]}
              label={isArmed ? confirmLabel(item.label) : item.label}
              danger={isArmed}
              active={active === i}
              onClick={() => press(item.id)}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => {
                setActive(-1)
                confirm.cancelIf(item.id)
              }}
            />
          </div>
        )
      })}
    </div>
  )
}
