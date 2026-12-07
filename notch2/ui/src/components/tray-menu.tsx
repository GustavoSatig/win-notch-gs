import { ChevronUp, Layers } from 'lucide-react'
import { TrayGrid } from './tray-grid'
import type { TrayApi } from '../hooks/use-tray'

interface TrayMenuProps {
  /** null = ainda lendo */
  items: TrayApi['items']
  /** ícones 'app:*' já recebidos */
  icons: ReadonlyMap<string, string>
  actions: TrayApi['actions']
  /** abre a aba Note (item do Tailscale) */
  onNote: () => void
  /** fecha o menu (depois de qualquer ação) */
  onDone: () => void
}

// Menu do "^" do dock: os apps em segundo plano com ícone na bandeja. A altura vem de trayMenuHeight (lib/tray.ts)
export function TrayMenu({ items, icons, actions, onNote, onDone }: TrayMenuProps) {
  return (
    <div className="flex h-full flex-col gap-1 p-2">
      <div className="flex h-[30px] shrink-0 items-center gap-2 px-1.5">
        <Layers size={14} className="shrink-0 text-white/55" />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">Segundo plano</span>
        {items && items.length > 0 && <span className="shrink-0 text-[10.5px] text-white/40 tabular-nums">{items.length}</span>}
      </div>

      {items && items.length > 0 ? (
        <TrayGrid items={items} icons={icons} actions={actions} onNote={onNote} onDone={onDone} />
      ) : (
        <p className="flex min-h-0 flex-1 items-center px-1.5 text-[11px] leading-snug text-white/40">
          {items ? 'Nenhum app em segundo plano com ícone na bandeja.' : 'Lendo a bandeja…'}
        </p>
      )}

      <button
        type="button"
        onClick={() => {
          actions.windows()
          onDone()
        }}
        title="Abre a bandeja do próprio Windows (Win+B)"
        className="flex h-[28px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-white/[0.07] text-[11.5px] font-semibold text-white/75 transition hover:bg-white/[0.14] hover:text-white active:scale-95"
      >
        <ChevronUp size={13} />
        Bandeja do Windows
      </button>
    </div>
  )
}
