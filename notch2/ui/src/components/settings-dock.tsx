import { useState } from 'react'
import { AppWindow, ArrowLeftRight, BellDot, CalendarDays, Gauge, GalleryHorizontal, Layers, MousePointerClick } from 'lucide-react'
import type { SettingsPageProps } from './settings-parts'
import { DockNotifSheet, NotifAppsLink } from './dock-notif-sheet'
import { OptionRow } from './option-row'
import { useCan } from '../hooks/use-capabilities'
import type { DockSettings } from '../lib/settings'

// Ajustes › Dock: o que aparece na barra, em dois cartões: "Apps na barra" (apps, miniaturas e o selo de notificações) e
// "Bandeja, status e hora" (ícones da bandeja, menu dela, ícones de status e data).
// Vale quando o modo é Dock, mas a página existe também no Modo Notch para configurar antes de trocar; só o menu da bandeja vale nos dois.
// Onde o dock fica e quanto espaço ele reserva é de Ajustes › Aparência › Modo
export function SettingsDock({ settings, onChange }: SettingsPageProps) {
  const { dock, layout } = settings
  const canThumbs = useCan('dockThumbs')
  const canBadges = useCan('dockBadges')
  const canTray = useCan('tray')
  const canTrayMenu = useCan('trayMenu')
  const [sheetOpen, setSheetOpen] = useState(false) // folha "Notificações por app" (dock-notif-sheet.tsx)
  const setDock = (patch: Partial<DockSettings>) => onChange({ ...settings, dock: { ...dock, ...patch } })
  const docked = layout === 'dock'
  const trayTitle = canTray ? 'Bandeja, status e hora' : 'Status e hora' // sem a bandeja (ex.: Linux) o cartão não fala dela

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-1">
      <div className="grid min-h-0 flex-1 grid-cols-[1.1fr_1fr] gap-3">
        <section aria-label="Apps na barra" className="card flex min-h-0 min-w-0 flex-col py-2">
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
            detail="Desligado: a ordem do arraste"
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
          {canBadges && (
            <OptionRow
              snug
              icon={<BellDot size={15} />}
              label="Notificações do Windows"
              detail="Selo e lista dos Avisos, só na tela"
              settingId="dock.notifications"
              on={dock.notifications}
              disabled={false}
              onToggle={() => setDock({ notifications: !dock.notifications })}
            />
          )}
          {canBadges && dock.notifications && <NotifAppsLink watch={docked} onOpen={() => setSheetOpen(true)} />}
        </section>

        <section aria-label={trayTitle} className="card flex min-h-0 min-w-0 flex-col py-2">
          {/* no Modo Notch o aviso fica neste cartão: o da esquerda já tem a linha "Notificações por app" */}
          {!docked && (
            <p data-dock-notice className="mb-0.5 px-1.5 text-[11px] leading-snug text-white/50">
              Valem no Modo Dock (agora: Notch). O menu da bandeja vale nos dois.
            </p>
          )}
          <p className="px-1.5 text-[11.5px] font-semibold text-white/60">{trayTitle}</p>
          {canTray && (
            <OptionRow
              snug
              icon={<Layers size={15} />}
              label="Ícones da bandeja"
              detail="À vista, antes do ^"
              settingId="dock.tray"
              on={dock.tray}
              disabled={false}
              onToggle={() => setDock({ tray: !dock.tray })}
            />
          )}
          {canTray && (
            <OptionRow
              snug
              wrap
              icon={<MousePointerClick size={15} />}
              label="Menu da bandeja"
              detail={dock.trayMenu && !canTrayMenu ? 'Não ligou neste Windows' : 'Botão direito: menu do app e Fechar. Vale em Apps › Bandeja'}
              settingId="dock.trayMenu"
              on={dock.trayMenu}
              disabled={false}
              onToggle={() => setDock({ trayMenu: !dock.trayMenu })}
            />
          )}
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
        </section>
      </div>
      {canBadges && dock.notifications && sheetOpen && <DockNotifSheet onClose={() => setSheetOpen(false)} />}
    </div>
  )
}
