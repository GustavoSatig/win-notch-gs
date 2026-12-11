import { useState } from 'react'
import { AppWindow, ArrowLeftRight, BellDot, CalendarDays, Gauge, GalleryHorizontal, Layers, MousePointerClick } from 'lucide-react'
import type { SettingsPageProps } from './settings-parts'
import { DockNotifSheet, NotifAppsLink } from './dock-notif-sheet'
import { OptionRow } from './option-row'
import { useCan } from '../hooks/use-capabilities'
import type { DockSettings } from '../lib/settings'

// Ajustes › Dock: o que aparece na barra (apps, ícones de status e da bandeja, data e o selo de notificações).
// Vale só quando o modo é Dock, mas a página existe também no Modo Notch para configurar antes de trocar.
// Onde o dock fica e quanto espaço ele reserva é de Ajustes › Modo
export function SettingsDock({ settings, onChange }: SettingsPageProps) {
  const { dock, layout } = settings
  const canThumbs = useCan('dockThumbs')
  const canBadges = useCan('dockBadges')
  const canTray = useCan('tray')
  const canTrayMenu = useCan('trayMenu')
  const canKeys = useCan('winKey')
  const [sheetOpen, setSheetOpen] = useState(false) // folha "Notificações por app" (dock-notif-sheet.tsx)
  const setDock = (patch: Partial<DockSettings>) => onChange({ ...settings, dock: { ...dock, ...patch } })
  const docked = layout === 'dock'

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-1">
      <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.15fr] gap-3">
        <section aria-label="Apps na barra" className="card flex min-h-0 min-w-0 flex-col py-2">
          {/* no Modo Notch o aviso fica neste cartão (tem folga); no da direita a linha "Notificações por app" ocupa o espaço que um aviso no topo tomaria */}
          {!docked && (
            <p data-dock-notice className="mb-0.5 px-1.5 text-[11px] leading-snug text-white/50">
              Valem quando o modo for Dock (agora: Notch). Trocar em Modo.
            </p>
          )}
          <p className="px-1.5 text-[11.5px] font-semibold text-white/60">Apps na barra</p>
          <OptionRow
            snug
            icon={<AppWindow size={15} />}
            label="Apps abertos"
            detail="Também os não fixados"
            settingId="dock.openApps"
            on={dock.openApps}
            disabled={false}
            onToggle={() => setDock({ openApps: !dock.openApps })}
          />
          <OptionRow
            snug
            icon={<ArrowLeftRight size={15} />}
            label="Abertos primeiro"
            detail="Desligado: ordem do arraste"
            settingId="dock.openFirst"
            on={dock.openFirst}
            disabled={false}
            onToggle={() => setDock({ openFirst: !dock.openFirst })}
          />
          {canThumbs && (
            <OptionRow
              snug
              icon={<GalleryHorizontal size={15} />}
              label="Miniaturas das janelas"
              detail="Ao vivo ao parar o mouse"
              settingId="dock.thumbnails"
              on={dock.thumbnails}
              disabled={false}
              onToggle={() => setDock({ thumbnails: !dock.thumbnails })}
            />
          )}
          {canTray && (
            <OptionRow
              snug
              icon={<MousePointerClick size={15} />}
              label="Menu dos apps da bandeja"
              detail={dock.trayMenu && !canTrayMenu ? 'Não ligou neste Windows' : 'Botão direito: menu e Fechar'}
              settingId="dock.trayMenu"
              on={dock.trayMenu}
              disabled={false}
              onToggle={() => setDock({ trayMenu: !dock.trayMenu })}
            />
          )}
          <p className="mt-auto px-1.5 text-[11px] leading-snug text-white/50">Arraste um fixado para mudar a ordem.{canKeys && <span className="whitespace-nowrap"> Win+1…9: em Teclado.</span>}</p>
        </section>

        <section aria-label="Ícones e selo" className="card flex min-h-0 min-w-0 flex-col py-2">
          <p className="px-1.5 text-[11.5px] font-semibold text-white/60">Ícones e selo</p>
          <OptionRow
            snug
            icon={<Gauge size={15} />}
            label="Ícones de status"
            detail="Rede, som e bateria"
            settingId="dock.status"
            on={dock.status}
            disabled={false}
            onToggle={() => setDock({ status: !dock.status })}
          />
          {canTray && (
            <OptionRow
              snug
              icon={<Layers size={15} />}
              label="Ícones da bandeja"
              detail="Os da bandeja, antes do ^"
              settingId="dock.tray"
              on={dock.tray}
              disabled={false}
              onToggle={() => setDock({ tray: !dock.tray })}
            />
          )}
          <OptionRow
            snug
            icon={<CalendarDays size={15} />}
            label="Data"
            detail="Dia e data embaixo da hora"
            settingId="dock.date"
            on={dock.date}
            disabled={false}
            onToggle={() => setDock({ date: !dock.date })}
          />
          {canBadges && (
            <OptionRow
              snug
              icon={<BellDot size={15} />}
              label="Notificações no selo"
              detail="Só o número, nunca o texto"
              settingId="dock.notifications"
              on={dock.notifications}
              disabled={false}
              onToggle={() => setDock({ notifications: !dock.notifications })}
            />
          )}
          {canBadges && dock.notifications && <NotifAppsLink watch={docked} onOpen={() => setSheetOpen(true)} />}
        </section>
      </div>
      {canBadges && dock.notifications && sheetOpen && <DockNotifSheet onClose={() => setSheetOpen(false)} />}
    </div>
  )
}
