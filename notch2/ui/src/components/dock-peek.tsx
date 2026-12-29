import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { X } from 'lucide-react'
import { badgeLabel, titleCount } from '../lib/dock-badge'
import { useSurfaceWindow } from '../hooks/use-surface-window'
import { DockPeekTabs } from './dock-peek-tabs'
import type { DockTabsWindow } from '../lib/dock-tabs'
import { DOCK_MENU_W, PEEK_CLOSE_GUARD_MS, PEEK_ROW_H, PEEK_THUMB_H, PEEK_TILE_W, dockPeekItems, dockPeekLayout, dockPeekRows, type DockApp, type DockThumbSlot, type PeekItem } from '../lib/dock'

interface DockPeekProps {
  app: DockApp
  /** ícones 'app:*' já recebidos */
  icons: ReadonlyMap<string, string>
  /** blocos lado a lado com miniatura (de 1 a 4 janelas); sem miniatura, sempre a lista */
  thumbs: boolean
  /** a prévia parou (o cartão terminou de animar): só então as miniaturas são medidas e pedidas ao host */
  settled: boolean
  /** janelas com miniatura desenhada pelo host agora (o ícone do bloco some só nelas) */
  thumbsShown: ReadonlySet<string>
  /** caixas das miniaturas (px de CSS); [] tira todas */
  onThumbs: (slots: DockThumbSlot[]) => void
  /** trazer a janela para a frente */
  onFocus: (id: string) => void
  /** fechar a janela (sem confirmação; o cartão continua); o × e o botão do meio chamam isto, no máximo uma vez a cada 2,5 s por janela */
  onClose: (id: string) => void
  /** linhas da lista; sem isto, a conta do dock (pela altura da janela) */
  rows?: number
  /** abas do navegador (Opera GX) para a coluna à direita; sem elas, ou sem `onTab`, o desenho é o de sempre. Só passar com espaço (peekTabsFit): o cartão já vem mais largo */
  tabs?: DockTabsWindow[]
  /** ativar a aba `id` da coluna */
  onTab?: (id: string) => void
  /** o mouse entrou ou saiu do cartão (a prévia não fecha enquanto o mouse está nele) */
  onPointerEnter: () => void
  onPointerLeave: () => void
}

// Prévia das janelas de um app do dock (mouse parado no ícone): lista ou blocos lado a lado
export function DockPeek({ app, icons, thumbs, settled, thumbsShown, onThumbs, onFocus, onClose, rows: rowsProp, tabs, onTab, onPointerEnter, onPointerLeave }: DockPeekProps) {
  const icon = app.icon ? icons.get(app.icon) : undefined
  const items = dockPeekItems(app)
  const n = items.length
  const tiles = dockPeekLayout(app, thumbs) === 'tiles'
  const surfaceWin = useSurfaceWindow() // a janela em que a prévia está (a do dock, em "Os dois")
  const rows = rowsProp ?? dockPeekRows(n, { h: surfaceWin.innerHeight })
  const shown = items.slice(0, rows)
  const extra = n - shown.length
  const root = useRef<HTMLDivElement>(null)

  // Janelas com pedido de fechar em andamento: a linha fica "fechando…" até sair da lista ou até o prazo (o app pode ter perguntado "Salvar?")
  const [closing, setClosing] = useState<ReadonlySet<string>>(() => new Set())
  const closeTimers = useRef(new Map<string, number>())
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  const close = useCallback((id: string) => {
    if (closeTimers.current.has(id)) return // já pediu: um segundo WM_CLOSE com o "Salvar?" aberto poderia abrir outro diálogo
    closeTimers.current.set(
      id,
      window.setTimeout(() => {
        closeTimers.current.delete(id)
        setClosing((prev) => {
          const next = new Set(prev)
          next.delete(id)
          return next
        })
      }, PEEK_CLOSE_GUARD_MS),
    )
    setClosing((prev) => new Set(prev).add(id))
    closeRef.current(id)
  }, [])
  useEffect(() => {
    const timers = closeTimers.current
    return () => {
      for (const t of timers.values()) window.clearTimeout(t)
      timers.clear()
    }
  }, [])

  // Miniatura ao vivo: o DWM desenha por cima do WebView2, então a caixa de cada bloco só é medida com o cartão parado.
  // Qualquer mudança (outro app, outras janelas, cartão animando de novo, fechar) tira as miniaturas antes
  const slotIds = tiles ? items.map((item) => item.id).join(',') : ''
  useEffect(() => {
    if (!tiles || !settled || !root.current) return
    const slots: DockThumbSlot[] = []
    for (const el of root.current.querySelectorAll<HTMLElement>('[data-thumb-slot]')) {
      const r = el.getBoundingClientRect()
      if (el.dataset.thumbSlot && r.width > 0 && r.height > 0) slots.push({ id: el.dataset.thumbSlot, x: r.x, y: r.y, w: r.width, h: r.height })
    }
    onThumbs(slots)
    return () => onThumbs([])
  }, [tiles, settled, slotIds, onThumbs])

  const withTabs = Boolean(tabs && tabs.length && onTab)
  const content = (
    <>
      {tiles ? (
        <div className="flex min-h-0 gap-2">
          {items.map((item) => (
            <PeekTile key={item.id} item={item} app={app} icon={icon} thumbShown={thumbsShown.has(item.id)} closing={closing.has(item.id)} onFocus={onFocus} onClose={close} />
          ))}
        </div>
      ) : (
        <>
          <div className="flex h-[30px] shrink-0 items-center gap-2 px-1.5">
            <AppIcon icon={icon} name={app.name} size={18} />
            <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">{app.name}</span>
            <span className="shrink-0 text-[10.5px] text-white/40">{`${n} ${n === 1 ? 'janela' : 'janelas'}`}</span>
          </div>
          <div className="flex shrink-0 flex-col">
            {shown.map((item) => (
              <PeekRow key={item.id} item={item} app={app} closing={closing.has(item.id)} onFocus={onFocus} onClose={close} />
            ))}
          </div>
          {extra > 0 && <p className="h-4 shrink-0 px-2 text-[10.5px] leading-4 text-white/40">e mais {extra} {extra === 1 ? 'janela' : 'janelas'}</p>}
        </>
      )}
    </>
  )

  // Com abas: o conteúdo de sempre fica à esquerda, com a largura de antes (o cartão só alargou), e a coluna das abas à direita
  if (withTabs && tabs && onTab) {
    const leftW = tiles ? n * PEEK_TILE_W + (n - 1) * 8 : DOCK_MENU_W - 16
    return (
      <div ref={root} className="flex h-full gap-2 p-2" onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
        <div className="flex h-full min-w-0 shrink-0 flex-col gap-1" style={{ width: leftW }}>
          {content}
        </div>
        <DockPeekTabs windows={tabs} onTab={onTab} />
      </div>
    )
  }
  return (
    <div ref={root} className="flex h-full flex-col gap-1 p-2" onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      {content}
    </div>
  )
}

function AppIcon({ icon, name, size }: { icon?: string; name: string; size: number }) {
  return icon ? (
    <img src={icon} alt="" draggable={false} className="shrink-0 object-contain" style={{ width: size, height: size }} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded bg-white/10 text-[10px] font-bold text-white/70" style={{ width: size, height: size }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}

/** Ponto de estado da janela: âmbar piscando, apagado minimizada, claro normal */
const dotClass = (item: PeekItem) => (item.flashing ? 'bg-amber-300' : item.minimized ? 'bg-white/20' : 'bg-white/60')

/** Título de uma janela e, ao lado, o selo de não lidos que o título anuncia ("(3) Discord") */
function PeekTitle({ item, app, className }: { item: PeekItem; app: DockApp; className?: string }) {
  const count = titleCount(item.title)
  return (
    <>
      <span className={`min-w-0 flex-1 truncate ${className ?? ''}`}>{item.title || app.name}</span>
      {count !== null && (
        <span className={`grid h-[14px] min-w-[14px] shrink-0 place-items-center rounded-full px-[3px] text-[9px] leading-none font-bold tabular-nums ${item.flashing ? 'bg-amber-300 text-black' : 'bg-rose-500 text-white'}`}>{badgeLabel(count)}</span>
      )}
    </>
  )
}

/** Botão do meio fecha a janela; cancela o mousedown do meio para o navegador não ligar a rolagem automática */
function middleClose(id: string, close: (id: string) => void) {
  return {
    onMouseDown: (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault()
    },
    onAuxClick: (e: MouseEvent) => {
      if (e.button !== 1) return
      e.preventDefault()
      e.stopPropagation()
      close(id)
    },
  }
}

function CloseButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      title="Fechar esta janela (ou botão do meio)"
      aria-label="Fechar esta janela"
      onClick={onClick}
      className={`grid size-6 shrink-0 place-items-center rounded-full text-white/40 transition hover:bg-rose-500/20 hover:text-rose-300 focus-visible:opacity-100 ${className ?? ''}`}
    >
      <X size={12} />
    </button>
  )
}

function PeekRow({ item, app, closing, onFocus, onClose }: { item: PeekItem; app: DockApp; closing: boolean; onFocus: (id: string) => void; onClose: (id: string) => void }) {
  return (
    <div {...middleClose(item.id, onClose)} data-closing={closing || undefined} className="group flex shrink-0 items-center rounded-lg transition hover:bg-white/[0.07]" style={{ height: PEEK_ROW_H }}>
      <button type="button" title={item.title} onClick={() => onFocus(item.id)} className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left">
        <span className={`size-1.5 shrink-0 rounded-full ${dotClass(item)}`} />
        <PeekTitle item={item} app={app} className={closing ? 'text-[12px] text-white/50' : `text-[12px] ${item.minimized ? 'text-white/50' : 'text-white/90'}`} />
        {closing ? <span className="shrink-0 text-[10.5px] text-white/40">fechando…</span> : item.minimized && <span className="shrink-0 text-[10.5px] text-white/40">minimizada</span>}
      </button>
      {!closing && <CloseButton onClick={() => onClose(item.id)} className="mr-1 opacity-0 group-hover:opacity-100" />}
    </div>
  )
}

// Bloco (com miniatura): cabeçalho com ícone, título e ×; embaixo o espaço da miniatura (data-thumb-slot): o host desenha a janela ao vivo
// por cima dele; enquanto isso (ou sem miniatura: minimizada sem imagem, falha) fica o ícone grande
function PeekTile({ item, app, icon, thumbShown, closing, onFocus, onClose }: { item: PeekItem; app: DockApp; icon?: string; thumbShown: boolean; closing: boolean; onFocus: (id: string) => void; onClose: (id: string) => void }) {
  return (
    <div {...middleClose(item.id, onClose)} data-closing={closing || undefined} className="group flex shrink-0 flex-col gap-1" style={{ width: PEEK_TILE_W }}>
      <div className="flex h-6 items-center rounded-lg transition group-hover:bg-white/[0.07]">
        <button type="button" title={item.title} onClick={() => onFocus(item.id)} className="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1.5 text-left">
          <AppIcon icon={icon} name={app.name} size={14} />
          <PeekTitle item={item} app={app} className={closing ? 'text-[11.5px] text-white/50' : `text-[11.5px] ${item.minimized ? 'text-white/50' : 'text-white/90'}`} />
          {closing ? <span className="shrink-0 text-[10px] text-white/40">fechando…</span> : item.minimized && thumbShown && <span className="shrink-0 text-[10px] text-white/40">minimizada</span>}
          {item.flashing && !closing && <span className="size-1.5 shrink-0 rounded-full bg-amber-300" />}
        </button>
        {!closing && <CloseButton onClick={() => onClose(item.id)} className="size-5 opacity-0 group-hover:opacity-100" />}
      </div>
      <button
        type="button"
        tabIndex={-1}
        aria-label={item.title || app.name}
        onClick={() => onFocus(item.id)}
        className={`relative grid place-items-center overflow-hidden bg-white/[0.06] transition group-hover:bg-white/[0.1] group-hover:ring-1 group-hover:ring-white/25 ${thumbShown ? 'rounded-[3px]' : 'rounded-lg'}`}
        style={{ width: PEEK_TILE_W, height: PEEK_THUMB_H }}
        data-thumb-slot={item.id}
      >
        {!thumbShown && (icon ? <img src={icon} alt="" draggable={false} className="size-12 object-contain opacity-80" /> : <AppIcon name={app.name} size={40} />)}
        {!thumbShown && item.minimized && !closing && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[10.5px] text-white/40">minimizada</span>}
      </button>
    </div>
  )
}
