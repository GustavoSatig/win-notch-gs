import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent } from 'react'
import { ChevronLeft, Search, X } from 'lucide-react'
import { requestAppIcons, useAppIcons } from '../lib/app-icons'
import { send } from '../lib/bridge'
import type { DockThumbSlot } from '../lib/dock'
import { WINDOWS_COLS, WINDOWS_PAGE, clampSelection, filterWindows, moveSelection, pageCount, pageItems, pageOf, selectionAfterClose, unavailableText, type GridKey, type WindowAction, type WindowItem } from '../lib/windows-view'
import type { useWindowThumbs, useWindowsView } from '../hooks/use-windows-view'

const SETTLE_MS = 340 // a grade só é medida (e as miniaturas pedidas) depois que o painel terminou de animar
const CLOSE_GUARD_MS = 2500 // depois de pedir para fechar, a janela fica "fechando…" (o app pode ter perguntado "Salvar?")
const NAV_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown']

interface WindowsViewProps {
  view: ReturnType<typeof useWindowsView>
  thumbs: ReturnType<typeof useWindowThumbs>
  /** depois de trazer uma janela para a frente: fecha o painel */
  onDone: () => void
  onBack: () => void
  /** teclado do notch ligado (a busca recebe o foco) */
  onTyping: (typing: boolean) => void
  /** muda a cada pedido do teclado (Win+Tab): a busca ganha o foco e o teclado liga */
  focusRequest: number
  /** aberta pelo botão do dock: se o host não abre a visão (anti-cheat, jogo, tela cheia), a do Windows toma o lugar */
  fallbackToWindows: boolean
}

// Visão de tarefas do notch: grade 4×2 com as janelas abertas (miniatura ao vivo do DWM), busca, fechar. Escolher = trazer à frente
export function WindowsView({ view, thumbs, onDone, onBack, onTyping, focusRequest, fallbackToWindows }: WindowsViewProps) {
  const { state, actions } = view
  const icons = useAppIcons()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const [closing, setClosing] = useState<ReadonlySet<string>>(() => new Set())
  const closeTimers = useRef(new Map<string, number>())
  const inputRef = useRef<HTMLInputElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const keyboardOn = useRef(false)
  const offTimer = useRef<number | undefined>(undefined)

  const list = useMemo(() => filterWindows(state.items, query), [state.items, query])
  const index = clampSelection(selected, list.length)
  const page = pageOf(index)
  const pages = pageCount(list.length)
  const visible = pageItems(list, page)

  useEffect(() => {
    requestAppIcons(visible.map((item) => item.icon))
  }, [visible])

  // Anti-cheat, jogo ou tela cheia: o host não lista as janelas. Pelo botão do dock a visão do Windows toma o lugar
  const blocked = state.loaded && !state.available
  useEffect(() => {
    if (!blocked || !fallbackToWindows) return
    send({ type: 'taskbarKey', key: 'taskview' })
    onDone()
  }, [blocked, fallbackToWindows, onDone])

  // Teclado do notch: liga ao focar a busca; desliga só se o foco não voltar logo (ativar a janela tira e devolve o foco)
  const keyboardOnFocus = () => {
    window.clearTimeout(offTimer.current)
    if (keyboardOn.current) return
    keyboardOn.current = true
    onTyping(true)
    send({ type: 'keyboard', on: true })
  }
  const keyboardOnBlur = () => {
    window.clearTimeout(offTimer.current)
    offTimer.current = window.setTimeout(() => {
      if (document.hasFocus() && document.activeElement === inputRef.current) return
      keyboardOn.current = false
      onTyping(false)
      send({ type: 'keyboard', on: false })
    }, 200)
  }
  useEffect(() => {
    if (!focusRequest) return
    keyboardOnFocus()
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
    return () => cancelAnimationFrame(frame)
    // só no pedido novo: keyboardOnFocus muda a cada desenho
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest])
  useEffect(() => {
    const timers = closeTimers.current
    return () => {
      window.clearTimeout(offTimer.current)
      for (const t of timers.values()) window.clearTimeout(t)
      timers.clear()
      if (keyboardOn.current) {
        onTyping(false)
        send({ type: 'keyboard', on: false })
      }
    }
  }, [onTyping])

  // Miniaturas: as caixas só saem com a grade parada; qualquer mudança (página, busca, outra lista de janelas) tira antes.
  // Janela minimizada não tem imagem: fica o ícone
  const thumbKey = visible.map((item) => (item.minimized ? '' : item.id)).join(',')
  const report = thumbs.report
  useEffect(() => {
    if (!thumbKey || !gridRef.current) return
    const root = gridRef.current
    const timer = window.setTimeout(() => {
      const slots: DockThumbSlot[] = []
      for (const el of root.querySelectorAll<HTMLElement>('[data-thumb-slot]')) {
        const r = el.getBoundingClientRect()
        if (el.dataset.thumbSlot && r.width > 0 && r.height > 0) slots.push({ id: el.dataset.thumbSlot, x: r.x, y: r.y, w: r.width, h: r.height })
      }
      report(slots)
    }, SETTLE_MS)
    return () => {
      window.clearTimeout(timer)
      report([])
    }
  }, [thumbKey, report])

  const closeWindow = useCallback(
    (item: WindowItem) => {
      if (closeTimers.current.has(item.id)) return // um segundo WM_CLOSE com o "Salvar?" aberto poderia abrir outro diálogo
      closeTimers.current.set(
        item.id,
        window.setTimeout(() => {
          closeTimers.current.delete(item.id)
          setClosing((prev) => {
            const next = new Set(prev)
            next.delete(item.id)
            return next
          })
        }, CLOSE_GUARD_MS),
      )
      setClosing((prev) => new Set(prev).add(item.id))
      actions.act(item.id, 'close')
      setSelected(selectionAfterClose(index, list.length - 1))
    },
    [actions, index, list.length],
  )
  const focusWindow = (item: WindowItem) => {
    report([]) // o DWM não pode deixar a miniatura por cima do que vem depois
    actions.act(item.id, 'focus' satisfies WindowAction)
    onDone()
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const current = list[index]
    if (NAV_KEYS.includes(event.key)) {
      event.preventDefault()
      if (list.length) setSelected(moveSelection(index, list.length, event.key as GridKey))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (current) focusWindow(current)
    } else if (event.key === 'w' && event.ctrlKey) {
      event.preventDefault()
      if (current) closeWindow(current)
    } else if (event.key === 'Delete' && current && event.currentTarget.selectionStart === event.currentTarget.value.length) {
      event.preventDefault() // no fim do texto o Delete não apaga nada: fecha a janela selecionada
      closeWindow(current)
    } else if (event.key === 'Escape' && query) {
      event.stopPropagation() // Esc com texto limpa a busca; sem texto, fecha o notch
      setQuery('')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" onClick={onBack} className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white">
          <ChevronLeft size={15} />
          Janelas
        </button>
        <label className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-full bg-white/[0.06] px-3 ring-white/20 transition focus-within:bg-white/[0.09] focus-within:ring-1">
          <Search size={13} className="shrink-0 text-white/45" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setSelected(0)
            }}
            onFocus={keyboardOnFocus}
            onBlur={keyboardOnBlur}
            onKeyDown={onKeyDown}
            placeholder="Buscar janela"
            aria-label="Buscar janela"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-white/90 outline-none placeholder:text-white/30"
          />
          {query && (
            <button type="button" title="Limpar a busca" onClick={() => setQuery('')} className="grid size-5 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white">
              <X size={12} />
            </button>
          )}
        </label>
        {pages > 1 && (
          <span className="shrink-0 text-[11px] text-white/45 tabular-nums" aria-label={`Página ${page + 1} de ${pages}`}>
            {page + 1}/{pages}
          </span>
        )}
      </div>

      {blocked && !fallbackToWindows ? (
        <p className="grid min-h-0 flex-1 place-items-center px-6 text-center text-[12.5px] text-white/50">{unavailableText(state.reason)}</p>
      ) : !state.loaded ? (
        <p className="grid min-h-0 flex-1 place-items-center text-[12.5px] text-white/40">Lendo as janelas…</p>
      ) : list.length === 0 ? (
        <p data-empty className="grid min-h-0 flex-1 place-items-center text-[12.5px] text-white/50">{query ? 'Nenhuma janela com esse texto.' : 'Nenhuma janela aberta.'}</p>
      ) : (
        <div ref={gridRef} className="grid min-h-0 flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${WINDOWS_COLS}, minmax(0, 1fr))`, gridAutoRows: 'minmax(0, 1fr)' }}>
          {visible.map((item, i) => (
            <WindowTile
              key={item.id}
              item={item}
              icon={item.icon ? icons.get(item.icon) : undefined}
              selected={page * WINDOWS_PAGE + i === index}
              thumbShown={thumbs.shown.has(item.id)}
              closing={closing.has(item.id)}
              onPick={() => focusWindow(item)}
              onClose={() => closeWindow(item)}
              onHover={() => setSelected(page * WINDOWS_PAGE + i)}
            />
          ))}
        </div>
      )}
      <p className="shrink-0 px-1 text-[10.5px] text-white/35">Enter traz à frente · setas escolhem · PgUp/PgDn trocam de página · Delete ou Ctrl+W fecha · Esc sai</p>
    </div>
  )
}

interface WindowTileProps {
  item: WindowItem
  icon?: string
  selected: boolean
  thumbShown: boolean
  closing: boolean
  onPick: () => void
  onClose: () => void
  onHover: () => void
}

function WindowTile({ item, icon, selected, thumbShown, closing, onPick, onClose, onHover }: WindowTileProps) {
  // Botão do meio fecha a janela, como no dock (o mousedown do meio é cancelado para o navegador não ligar a rolagem automática)
  const middle = {
    onMouseDown: (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault()
    },
    onAuxClick: (e: MouseEvent) => {
      if (e.button !== 1) return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    },
  }
  return (
    <div
      data-window-tile={item.id}
      data-selected={selected || undefined}
      onMouseEnter={onHover}
      {...middle}
      className={`group relative flex min-h-0 min-w-0 flex-col gap-1 rounded-xl p-1.5 transition ${selected ? 'bg-white/[0.13] ring-1 ring-white/35' : 'bg-white/[0.05] hover:bg-white/[0.09]'} ${closing ? 'opacity-50' : ''}`}
    >
      <button type="button" onClick={onPick} aria-label={`Trazer ${item.title || item.app} para a frente`} className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-black/40 focus-visible:ring-1 focus-visible:ring-white/50 focus-visible:outline-none">
        {/* a caixa que o host cobre com a miniatura do DWM; sem miniatura (minimizada, host sem DWM, recusada) fica o ícone */}
        <span data-thumb-slot={item.minimized ? undefined : item.id} className="absolute inset-0" />
        {!thumbShown && <TileIcon icon={icon} name={item.app} size={34} />}
        {item.minimized && <span className="absolute right-1 bottom-1 rounded bg-black/60 px-1 text-[9.5px] text-white/60">minimizada</span>}
      </button>
      <div className="flex h-[18px] shrink-0 items-center gap-1.5 px-0.5">
        <TileIcon icon={icon} name={item.app} size={14} inline />
        <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-white/90" title={item.title}>
          {closing ? 'Fechando…' : item.title || item.app}
        </span>
        {item.screen && <span className="shrink-0 rounded-full bg-white/10 px-1.5 text-[9.5px] leading-4 text-white/60">{item.screen}</span>}
      </div>
      <button
        type="button"
        title="Fechar a janela"
        aria-label={`Fechar ${item.title || item.app}`}
        onClick={onClose}
        className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-black/60 text-white/70 opacity-0 transition group-hover:opacity-100 hover:bg-rose-500/80 hover:text-white focus-visible:opacity-100"
      >
        <X size={11} />
      </button>
    </div>
  )
}

function TileIcon({ icon, name, size, inline }: { icon?: string; name: string; size: number; inline?: boolean }) {
  const box = inline ? '' : 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
  return icon ? (
    <img src={icon} alt="" draggable={false} className={`shrink-0 object-contain ${box}`} style={{ width: size, height: size }} />
  ) : (
    <span className={`grid shrink-0 place-items-center rounded bg-white/10 text-[10px] font-bold text-white/70 ${box}`} style={{ width: size, height: size }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}
