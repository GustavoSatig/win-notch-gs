import { Layers } from 'lucide-react'
import { TrayGrid } from './tray-grid'
import { MenuHeader } from './menu-parts'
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
    <div data-menu="tray" className="flex h-full flex-col gap-1 p-2">
      <MenuHeader icon={<Layers size={14} />} title="Bandeja" hint={items && items.length > 0 ? String(items.length) : undefined} />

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
