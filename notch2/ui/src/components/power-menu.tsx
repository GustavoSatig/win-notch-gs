import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LogOut, Lock, Moon, Power, RotateCw, Settings, SquareTerminal, Cpu, ListChecks, Snowflake, RefreshCw, X } from 'lucide-react'
import { POWER_GRID_COLS, powerItems, type PowerIconName, type PowerItem, type PowerOptions, type PowerPlatform } from '../lib/power-menu'
import { confirmLabel } from '../lib/menu-confirm'
import { useConfirm } from '../hooks/use-confirm'
import { MenuHeader, MenuRow } from './menu-parts'

const ICONS: Record<PowerIconName, ReactNode> = {
  lock: <Lock size={14} />,
  moon: <Moon size={14} />,
  snowflake: <Snowflake size={14} />,
  restart: <RotateCw size={14} />,
  power: <Power size={14} />,
  logout: <LogOut size={14} />,
  taskmgr: <ListChecks size={14} />,
  devices: <Cpu size={14} />,
  terminal: <SquareTerminal size={14} />,
  settings: <Settings size={14} />,
  notch: <RefreshCw size={14} />,
  close: <X size={14} />,
}

interface PowerMenuProps extends PowerOptions {
  platform: PowerPlatform
  /** executa o item (o notch decide o que mandar ao host: powerAsk, launch, quit ou reabrir) e fecha o menu */
  onRun: (item: PowerItem) => void
  /** Esc sem nada armado: fecha o menu */
  onClose: () => void
  /** sem o título "Desligar e mais" (o menu suspenso do cabeçalho) */
  compact?: boolean
}

// Menu "Desligar e mais": Energia (Bloquear, Suspender, Hibernar, Reiniciar…, Desligar…, Sair…), Atalhos (Gerenciadores, Terminal, Configurações) e Notch (Reiniciar, Fechar).
// Bloquear, Suspender e Hibernar rodam no primeiro clique; Reiniciar…, Desligar… e Sair… (com "…") abrem a contagem de 10 s no notch, com Agora e Cancelar;
// sem a contagem do host (e "Fechar o notch") pedem um segundo clique em 4 s ("Reiniciar? Clique de novo"); sair do item, Esc ou o prazo cancelam.
// `sections` escolhe as seções (o menu do cabeçalho só tem Energia). Altura do cartão: powerMenuHeight (lib/power-menu.ts)
export function PowerMenu({ platform, onRun, onClose, compact = false, ...power }: PowerMenuProps) {
  const confirm = useConfirm()
  const [active, setActive] = useState(-1)
  const items = powerItems(platform, power)
  const armedRef = useRef<string | null>(null)
  const activeRef = useRef(active)
  useEffect(() => {
    armedRef.current = confirm.armedId
    activeRef.current = active
  })

  const press = (item: PowerItem) => {
    if (confirm.press(item.id, item.run === 'twice')) onRun(item)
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
        press(items[activeRef.current])
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, platform, power.hibernate, power.countdown])

  const row = (item: PowerItem, i: number, grid: boolean) => {
    const isArmed = confirm.armedId === item.id
    // Na grade (duas colunas) o item armado diz só "Clique de novo": o texto inteiro não cabe
    const label = isArmed ? (grid ? 'Clique de novo' : confirmLabel(item.label)) : item.label
    return (
      <MenuRow
        key={item.id}
        data-power-item={item.id}
        title={isArmed && grid ? confirmLabel(item.label) : undefined}
        icon={ICONS[item.icon]}
        label={label}
        danger={isArmed}
        active={active === i}
        onClick={() => press(item)}
        onPointerEnter={() => setActive(i)}
        onPointerLeave={() => {
          setActive(-1)
          confirm.cancelIf(item.id)
        }}
      />
    )
  }
  // Energia numa coluna; atalhos e notch numa grade de duas colunas (o cartão inteiro cabe na janela G com o dock)
  const column = items.filter((i) => i.section === 'power')
  const grid = items.filter((i) => i.section !== 'power')

  return (
    <div data-power-menu className={`flex h-full flex-col ${compact ? 'p-1.5' : 'p-2'}`} role="menu">
      {!compact && <MenuHeader icon={<Power size={14} />} title="Desligar e mais" />}
      {column.map((item) => row(item, items.indexOf(item), false))}
      {column.length > 0 && grid.length > 0 && <div className="my-1 h-px shrink-0 bg-white/10" />}
      {grid.length > 0 && (
        <div className="grid shrink-0 gap-x-1" style={{ gridTemplateColumns: `repeat(${POWER_GRID_COLS}, minmax(0, 1fr))` }}>
          {grid.map((item) => row(item, items.indexOf(item), true))}
        </div>
      )}
    </div>
  )
}
