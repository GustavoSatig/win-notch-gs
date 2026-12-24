import { DockSlot } from './dock-bar'
import { useAppIcons } from '../lib/app-icons'
import { dockOverflowCols } from '../lib/dock-overflow'
import { DOCK_SLOT_W, type DockApp } from '../lib/dock'
import type { DockApi } from '../hooks/use-dock'
import { useCan } from '../hooks/use-capabilities'
import { useSurfaceView } from '../hooks/use-surface-window'

interface DockOverflowCardProps {
  /** os apps que não couberam na barra, na ordem da lista */
  apps: DockApp[]
  dock: DockApi
  /** `dock.notifications` dos Ajustes (o selo de notificações do Windows) */
  notifications: boolean
  /** clique no selo de notificações de um app: abre os Avisos só com as notificações dele */
  onNotifs?: (key: string) => void
  /** botão direito num app: o menu dele (substitui este cartão) */
  onMenu: (key: string, x: number) => void
}

// Cartão do "…" do dock: os apps que não couberam na barra, em grade. Cada vaga é a mesma da barra (clique, Shift+clique, botão do meio,
// botão direito, selo de notificações, indicador de aberto e de atenção), só sem arrastar para reordenar e sem a prévia das janelas.
// Os ícones dos apps escondidos já foram pedidos pela barra (ela pede os da lista inteira)
export function DockOverflowCard({ apps, dock, notifications, onNotifs, onMenu }: DockOverflowCardProps) {
  const icons = useAppIcons()
  const toastsOn = useCan('dockBadges') && notifications
  const canFeed = useCan('notifList')
  const view = useSurfaceView()
  const cols = dockOverflowCols(apps.length, view)
  return (
    <div className="absolute inset-0 overflow-y-auto p-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-dock-overflow>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, ${DOCK_SLOT_W}px)` }}>
        {apps.map((app) => (
          <DockSlot
            key={app.key}
            app={app}
            icon={app.icon ? icons.get(app.icon) : undefined}
            toasts={toastsOn ? (dock.badges.get(app.key) ?? 0) : 0}
            onNotifs={canFeed ? onNotifs : undefined}
            foreground={dock.foreground}
            launching={app.key in dock.launching}
            actions={dock.actions}
            onMenu={onMenu}
            onHover={noHover}
            shift={null}
            onDragMove={noDrag}
            onDragEnd={noDrag}
            fixed
          />
        ))}
      </div>
    </div>
  )
}

const noHover = () => {}
const noDrag = () => {}
