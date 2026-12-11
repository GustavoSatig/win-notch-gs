import { Layers } from 'lucide-react'
import { TrayGrid } from './tray-grid'
import type { TrayApi } from '../hooks/use-tray'

interface TrayMenuProps {
  /** null = ainda lendo */
  items: TrayApi['items']
  /** ícones 'app:*' já recebidos */
  icons: ReadonlyMap<string, string>
  actions: TrayApi['actions']
  /** como anda o "Fechar" de cada item (id → estado) */
  closing: TrayApi['closing']
  /** abre a aba Note (item do Tailscale) */
  onNote: () => void
  /** fecha o menu (depois de qualquer ação) */
  onDone: () => void
}

// Menu do "^" do dock (Bandeja): os apps com ícone na bandeja; o botão direito de cada um abre o minimenu (Menu do app, Abrir, Fechar).
// A altura vem de trayMenuHeight (lib/tray.ts). Não tem mais o botão "Bandeja do Windows": o que o Windows fazia aqui o notch faz
export function TrayMenu({ items, icons, actions, closing, onNote, onDone }: TrayMenuProps) {
  return (
    <div className="flex h-full flex-col gap-1 p-2">
      <div className="flex h-[30px] shrink-0 items-center gap-2 px-1.5">
        <Layers size={14} className="shrink-0 text-white/55" />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">Bandeja</span>
        {items && items.length > 0 && <span className="shrink-0 text-[10.5px] text-white/40 tabular-nums">{items.length}</span>}
      </div>

      {items && items.length > 0 ? (
        <TrayGrid items={items} icons={icons} actions={actions} closing={closing} onNote={onNote} onDone={onDone} />
      ) : (
        <p className="flex min-h-0 flex-1 items-center px-1.5 text-[11px] leading-snug text-white/40">
          {items ? 'Nenhum app com ícone na bandeja.' : 'Lendo a bandeja…'}
        </p>
      )}
    </div>
  )
}
