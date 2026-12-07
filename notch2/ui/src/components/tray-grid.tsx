import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AppWindow, ChevronUp, ExternalLink } from 'lucide-react'
import { requestAppIcons } from '../lib/app-icons'
import { TRAY_CELL_H, TRAY_COLUMNS, TRAY_GAP, trayTitle, type TrayItem } from '../lib/tray'
import type { TrayApi } from '../hooks/use-tray'

const MENU_W = 156 // largura do minimenu do botão direito
const MENU_ROW_H = 28

interface TrayGridProps {
  items: TrayItem[]
  /** ícones 'app:*' já recebidos */
  icons: ReadonlyMap<string, string>
  actions: TrayApi['actions']
  /** o item é do Tailscale (ou outro que mora na aba Note): leva para lá */
  onNote: () => void
  /** abriu algo: fecha o painel ou o menu */
  onDone: () => void
}

// Grade dos apps em segundo plano com ícone na bandeja. Clique abre o app; botão direito: "Abrir" e "Menu do Windows"
export function TrayGrid({ items, icons, actions, onNote, onDone }: TrayGridProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<{ item: TrayItem; x: number; y: number } | null>(null)

  // Ícones sem foto vêm pelo pedido normal de ícones (o que já chegou do registro entra sozinho)
  useEffect(() => {
    requestAppIcons(items.map((i) => i.icon))
  }, [items])

  // Minimenu: fecha ao apertar fora dele e com Esc (só ele, não o notch)
  useEffect(() => {
    if (!menu) return
    const onPointer = (event: PointerEvent) => {
      if (!(event.target as Element).closest('[data-tray-menu]')) setMenu(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setMenu(null)
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [menu])

  const open = (item: TrayItem) => {
    if (item.open === 'note') return onNote()
    if (item.open === 'none') actions.windows()
    else actions.open(item.id)
    onDone()
  }

  const windowsMenu = () => {
    actions.windows()
    onDone()
  }

  return (
    <div ref={wrapRef} className="relative min-h-0 flex-1">
      <div className="notch-scroll -mr-1.5 h-full overflow-y-auto pr-1.5">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${TRAY_COLUMNS}, minmax(0, 1fr))`, gridAutoRows: TRAY_CELL_H, gap: TRAY_GAP }}>
          {items.map((item) => {
            const src = item.icon ? icons.get(item.icon) : undefined
            return (
              <button
                key={item.id}
                type="button"
                title={trayTitle(item)}
                onClick={() => open(item)}
                onContextMenu={(event) => {
                  // o menu do ícone não é o menu rápido do notch
                  event.preventDefault()
                  event.stopPropagation()
                  const rect = wrapRef.current?.getBoundingClientRect()
                  if (!rect) return
                  const rows = item.open === 'none' ? 1 : 2
                  const x = Math.max(0, Math.min(event.clientX - rect.left, rect.width - MENU_W))
                  const y = Math.max(0, Math.min(event.clientY - rect.top, rect.height - (rows * MENU_ROW_H + 8)))
                  setMenu({ item, x, y })
                }}
                className="flex flex-col items-center justify-center gap-[3px] rounded-xl px-0.5 transition hover:bg-white/[0.07] active:scale-95"
                style={{ height: TRAY_CELL_H }}
              >
                {src ? (
                  <img src={src} alt="" draggable={false} className="size-[26px] shrink-0 object-contain" />
                ) : (
                  <span className="grid size-[26px] shrink-0 place-items-center rounded-md bg-white/[0.07] text-white/35">
                    <AppWindow size={14} />
                  </span>
                )}
                <span className="w-full truncate text-center text-[10.5px] leading-[14px] text-white/70">{item.name}</span>
              </button>
            )
          })}
        </div>
      </div>

      {menu && (
        <div
          data-tray-menu
          role="menu"
          className="absolute z-20 flex flex-col rounded-xl bg-[#121219] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1),0_6px_18px_rgb(0_0_0/0.45)]"
          style={{ left: menu.x, top: menu.y, width: MENU_W }}
        >
          {menu.item.open !== 'none' && (
            <MenuRow
              icon={<ExternalLink size={13} />}
              label="Abrir"
              onClick={() => {
                const item = menu.item
                setMenu(null)
                open(item)
              }}
            />
          )}
          <MenuRow
            icon={<ChevronUp size={13} />}
            label="Menu do Windows"
            title="Abre a bandeja do Windows (Win+B), onde fica o menu do ícone"
            onClick={() => {
              setMenu(null)
              windowsMenu()
            }}
          />
        </div>
      )}
    </div>
  )
}

function MenuRow({ icon, label, title, onClick }: { icon: ReactNode; label: string; title?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      title={title}
      onClick={onClick}
      className="flex items-center gap-2 rounded-lg px-2 text-left text-[12px] text-white/85 transition hover:bg-white/10 hover:text-white"
      style={{ height: MENU_ROW_H }}
    >
      <span className="text-white/55">{icon}</span>
      {label}
    </button>
  )
}
