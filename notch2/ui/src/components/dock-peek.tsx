import { X } from 'lucide-react'
import { badgeLabel, titleCount } from '../lib/dock-badge'
import { PEEK_ROW_H, PEEK_THUMB_H, PEEK_TILE_W, dockPeekItems, dockPeekLayout, dockPeekRows, type DockApp, type PeekItem } from '../lib/dock'

interface DockPeekProps {
  app: DockApp
  /** ícones 'app:*' já recebidos */
  icons: ReadonlyMap<string, string>
  /** blocos lado a lado com miniatura (de 1 a 4 janelas); sem miniatura, sempre a lista */
  thumbs: boolean
  /** trazer a janela para a frente */
  onFocus: (id: string) => void
  /** fechar a janela (sem confirmação; o cartão continua) */
  onClose: (id: string) => void
  /** o mouse entrou ou saiu do cartão (a prévia não fecha enquanto o mouse está nele) */
  onPointerEnter: () => void
  onPointerLeave: () => void
}

// Prévia das janelas de um app do dock (mouse parado no ícone): lista ou blocos lado a lado
export function DockPeek({ app, icons, thumbs, onFocus, onClose, onPointerEnter, onPointerLeave }: DockPeekProps) {
  const icon = app.icon ? icons.get(app.icon) : undefined
  const items = dockPeekItems(app)
  const n = items.length
  const tiles = dockPeekLayout(app, thumbs) === 'tiles'
  const rows = dockPeekRows(n, { h: window.innerHeight })
  const shown = items.slice(0, rows)
  const extra = n - shown.length

  return (
    <div className="flex h-full flex-col gap-1 p-2" onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      {tiles ? (
        <div className="flex min-h-0 gap-2">
          {items.map((item) => (
            <PeekTile key={item.id} item={item} app={app} icon={icon} onFocus={onFocus} onClose={onClose} />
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
              <PeekRow key={item.id} item={item} app={app} onFocus={onFocus} onClose={onClose} />
            ))}
          </div>
          {extra > 0 && <p className="h-4 shrink-0 px-2 text-[10.5px] leading-4 text-white/40">e mais {extra} {extra === 1 ? 'janela' : 'janelas'}</p>}
        </>
      )}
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

function CloseButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      title="Fechar esta janela"
      aria-label="Fechar esta janela"
      onClick={onClick}
      className={`grid size-6 shrink-0 place-items-center rounded-full text-white/40 transition hover:bg-rose-500/20 hover:text-rose-300 focus-visible:opacity-100 ${className ?? ''}`}
    >
      <X size={12} />
    </button>
  )
}

function PeekRow({ item, app, onFocus, onClose }: { item: PeekItem; app: DockApp; onFocus: (id: string) => void; onClose: (id: string) => void }) {
  return (
    <div className="group flex shrink-0 items-center rounded-lg transition hover:bg-white/[0.07]" style={{ height: PEEK_ROW_H }}>
      <button type="button" title={item.title} onClick={() => onFocus(item.id)} className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left">
        <span className={`size-1.5 shrink-0 rounded-full ${dotClass(item)}`} />
        <PeekTitle item={item} app={app} className={`text-[12px] ${item.minimized ? 'text-white/50' : 'text-white/90'}`} />
        {item.minimized && <span className="shrink-0 text-[10.5px] text-white/40">minimizada</span>}
      </button>
      <CloseButton onClick={() => onClose(item.id)} className="mr-1 opacity-0 group-hover:opacity-100" />
    </div>
  )
}

// Bloco (com miniatura): cabeçalho com ícone, título e ×; embaixo o espaço da miniatura (por enquanto o ícone grande como marcador)
function PeekTile({ item, app, icon, onFocus, onClose }: { item: PeekItem; app: DockApp; icon?: string; onFocus: (id: string) => void; onClose: (id: string) => void }) {
  return (
    <div className="group flex shrink-0 flex-col gap-1" style={{ width: PEEK_TILE_W }}>
      <div className="flex h-6 items-center rounded-lg transition group-hover:bg-white/[0.07]">
        <button type="button" title={item.title} onClick={() => onFocus(item.id)} className="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1.5 text-left">
          <AppIcon icon={icon} name={app.name} size={14} />
          <PeekTitle item={item} app={app} className={`text-[11.5px] ${item.minimized ? 'text-white/50' : 'text-white/90'}`} />
          {item.flashing && <span className="size-1.5 shrink-0 rounded-full bg-amber-300" />}
        </button>
        <CloseButton onClick={() => onClose(item.id)} className="size-5 opacity-0 group-hover:opacity-100" />
      </div>
      <button
        type="button"
        tabIndex={-1}
        aria-label={item.title || app.name}
        onClick={() => onFocus(item.id)}
        className="relative grid place-items-center overflow-hidden rounded-lg bg-white/[0.06] transition group-hover:bg-white/[0.1]"
        style={{ width: PEEK_TILE_W, height: PEEK_THUMB_H }}
        data-thumb-slot={item.id}
      >
        {icon ? <img src={icon} alt="" draggable={false} className="size-12 object-contain opacity-80" /> : <AppIcon name={app.name} size={40} />}
        {item.minimized && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[10.5px] text-white/40">minimizada</span>}
      </button>
    </div>
  )
}
