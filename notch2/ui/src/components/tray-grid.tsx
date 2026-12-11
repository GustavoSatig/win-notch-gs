import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AppWindow, ChevronUp, ExternalLink, MousePointerClick, Power, X, Zap } from 'lucide-react'
import { requestAppIcons } from '../lib/app-icons'
import { TRAY_CELL_H, TRAY_COLUMNS, TRAY_GAP, TRAY_MINIMENU_MAX_ROWS, TRAY_MINIMENU_ROW_H, TRAY_MINIMENU_W, trayMenuRows, trayMiniMenuHeight, trayTitle, type TrayItem, type TrayMenuRow, type TrayRowKind } from '../lib/tray'
import type { TrayApi } from '../hooks/use-tray'

interface TrayGridProps {
  items: TrayItem[]
  /** ícones 'app:*' já recebidos */
  icons: ReadonlyMap<string, string>
  actions: TrayApi['actions']
  /** como anda o "Fechar" de cada item (id → estado) */
  closing: TrayApi['closing']
  /** o item é do Tailscale (ou outro que mora na aba Note): leva para lá */
  onNote: () => void
  /** abriu algo: fecha o painel ou o menu */
  onDone: () => void
}

// Grade dos apps em segundo plano com ícone na bandeja. Clique abre o app (ou manda o clique ao ícone dele); botão direito: minimenu com
// "Menu do app", "Abrir" e "Fechar" (trayMenuRows); sem os dados ao vivo do app, "Menu do Windows" no lugar do "Menu do app"
export function TrayGrid({ items, icons, actions, closing, onNote, onDone }: TrayGridProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  // o item do minimenu vem sempre da lista de agora (a lista muda por baixo: menu, close, nome)
  const menuItem = menu ? items.find((i) => i.id === menu.id) : undefined
  const menuState = menu ? closing[menu.id] : undefined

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

  // O item saiu da lista ou terminou de fechar: o minimenu some (e não volta se o app voltar mais tarde)
  if (menu && (!menuItem || menuState === 'closed')) setMenu(null)
  // "Fechou" é só o aviso do momento: depois dele o estado do item se esquece (se o item ficou na lista, volta ao normal)
  useEffect(() => {
    for (const [id, state] of Object.entries(closing)) if (state === 'closed') actions.dismissClose(id)
  }, [closing, actions])

  const open = (item: TrayItem) => {
    if (item.open === 'note') return onNote()
    if (item.open === 'none') actions.windows()
    else actions.open(item.id)
    onDone()
  }

  // Cada linha do minimenu: fechar/forçar/cancelar ficam abertos (mostram o andamento); o resto fecha o minimenu e age
  const pick = (item: TrayItem, kind: TrayRowKind) => {
    if (kind === 'close') return actions.close(item.id)
    if (kind === 'kill') return actions.kill(item.id)
    if (kind === 'cancel') {
      actions.dismissClose(item.id)
      return setMenu(null)
    }
    setMenu(null)
    if (kind === 'menu') {
      actions.menu(item.id)
      onDone()
    } else if (kind === 'open') {
      if (item.open === 'note') return onNote()
      actions.open(item.id, 'app')
      onDone()
    } else if (kind === 'windows') windowsMenu()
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
                  // quem pode fechar chega a 3 linhas ("Não fechou. Forçar?"): a altura já conta com elas
                  const height = trayMiniMenuHeight(Math.max(trayMenuRows(item).length, item.close ? TRAY_MINIMENU_MAX_ROWS : 0))
                  const x = Math.max(0, Math.min(event.clientX - rect.left, rect.width - TRAY_MINIMENU_W))
                  const y = Math.max(0, Math.min(event.clientY - rect.top, rect.height - height))
                  setMenu({ id: item.id, x, y })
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

      {menu && menuItem && (
        <div
          data-tray-menu
          role="menu"
          className="absolute z-20 flex flex-col rounded-xl bg-[#121219] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1),0_6px_18px_rgb(0_0_0/0.45)]"
          style={{ left: menu.x, top: menu.y, width: TRAY_MINIMENU_W }}
        >
          {trayMenuRows(menuItem, menuState).map((row) => (
            <MenuRow key={row.kind} row={row} onClick={() => pick(menuItem, row.kind)} />
          ))}
        </div>
      )}
    </div>
  )
}

const ROW_ICONS: Partial<Record<TrayRowKind, ReactNode>> = {
  menu: <MousePointerClick size={13} />,
  open: <ExternalLink size={13} />,
  close: <Power size={13} />,
  kill: <Zap size={13} />,
  cancel: <X size={13} />,
  windows: <ChevronUp size={13} />,
}

function MenuRow({ row, onClick }: { row: TrayMenuRow; onClick: () => void }) {
  if (row.kind === 'info') {
    return (
      <div role="status" className="flex items-center px-2 text-[11.5px] font-medium text-amber-200/90" style={{ height: TRAY_MINIMENU_ROW_H }}>
        {row.label}
      </div>
    )
  }
  return (
    <button
      type="button"
      role="menuitem"
      title={row.title}
      onClick={onClick}
      className={`flex items-center gap-2 rounded-lg px-2 text-left text-[12px] transition hover:bg-white/10 hover:text-white ${row.kind === 'kill' ? 'text-red-300' : 'text-white/85'}`}
      style={{ height: TRAY_MINIMENU_ROW_H }}
    >
      <span className="text-white/55">{ROW_ICONS[row.kind]}</span>
      {row.label}
    </button>
  )
}
