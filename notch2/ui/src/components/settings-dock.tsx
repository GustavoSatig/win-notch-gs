import { useState } from 'react'
import { AppWindow, ArrowLeftRight, BellDot, EyeOff, GalleryHorizontal, LayoutGrid, MousePointerClick, PanelTop, ZoomIn } from 'lucide-react'
import { type SettingsPageProps } from './settings-parts'
import { DockNotifSheet, NotifAppsLink } from './dock-notif-sheet'
import { OptionRow } from './option-row'
import { useCan } from '../hooks/use-capabilities'
import type { SettingsPage } from '../lib/settings-pages'
import type { DockSettings } from '../lib/settings'

// Ajustes › Dock: como o dock se comporta, em dois cartões: "Apps na barra" (apps, miniaturas e o selo de notificações) e
// "Bandeja e comportamento" (menu da bandeja, esconder sozinho e ícones que crescem).
// Vale quando o modo tem dock (Dock ou Os dois), mas a página existe também no Só notch para configurar antes de trocar; só o menu da bandeja vale nos dois.
// O que aparece (ícones da bandeja, status, data, ⊞, apps) é de Aparência › O que aparece; onde o dock fica e quanto espaço reserva, de Aparência › Modo
export function SettingsDock({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const { dock, layout } = settings
  const canThumbs = useCan('dockThumbs')
  const canBadges = useCan('dockBadges')
  const canBrowserTabs = useCan('browserTabs')
  const canTray = useCan('tray')
  const canTrayMenu = useCan('trayMenu')
  const [sheetOpen, setSheetOpen] = useState(false) // folha "Notificações por app" (dock-notif-sheet.tsx)
  const setDock = (patch: Partial<DockSettings>) => onChange({ ...settings, dock: { ...dock, ...patch } })
  const docked = layout !== 'notch' // Dock ou Os dois: o dock está na tela
  const sideTitle = canTray ? 'Bandeja e comportamento' : 'Comportamento' // sem a bandeja (ex.: Linux) o cartão não fala dela

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-1">
      <div className="grid min-h-0 flex-1 grid-cols-[1.1fr_1fr] gap-3">
        <section aria-label="Apps na barra" className="card flex min-h-0 min-w-0 flex-col py-1.5">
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
          {canBrowserTabs && (
            <OptionRow
              compact
              dense
              icon={<PanelTop size={15} />}
              label="Abas do navegador"
              detail="Opera GX: na prévia, só na tela"
              settingId="dock.browserTabs"
              on={dock.browserTabs}
              disabled={false}
              onToggle={() => setDock({ browserTabs: !dock.browserTabs })}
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

        <section aria-label={sideTitle} className="card flex min-h-0 min-w-0 flex-col py-1.5">
          {/* sem o dock na tela (Só notch) o aviso fica neste cartão: o da esquerda já tem a linha "Notificações por app" */}
          {!docked && (
            <p data-dock-notice className="mb-0.5 px-1.5 text-[11px] leading-snug text-white/50">
              Valem com o dock na tela (agora: Só notch). O menu da bandeja vale nos dois.
            </p>
          )}
          <div className="flex items-center justify-between gap-2 px-1.5">
            <p className="min-w-0 truncate text-[11.5px] font-semibold text-white/60">{sideTitle}</p>
            <button
              type="button"
              onClick={() => onNavigate('items')}
              title="Ícones, status, data e ordem: Aparência › O que aparece"
              className="flex shrink-0 items-center gap-1 rounded-full bg-white/[0.05] px-2 py-0.5 text-[11px] font-semibold text-white/60 transition hover:bg-white/[0.1] hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
            >
              <LayoutGrid size={11} />
              Ícones ›
            </button>
          </div>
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
            wrap
            icon={<EyeOff size={15} />}
            label="Esconder sozinho"
            detail="Só no dock completo: some quando o mouse sai e volta na borda da tela"
            settingId="dock.autoHide"
            on={dock.autoHide}
            disabled={false}
            onToggle={() => setDock({ autoHide: !dock.autoHide })}
          />
          <OptionRow
            snug
            wrap
            icon={<ZoomIn size={15} />}
            label="Ícones que crescem"
            detail="Os apps aumentam sob o mouse (parado com movimento reduzido)"
            settingId="dock.magnify"
            on={dock.magnify}
            disabled={false}
            onToggle={() => setDock({ magnify: !dock.magnify })}
          />
        </section>
      </div>
      {canBadges && dock.notifications && sheetOpen && <DockNotifSheet onClose={() => setSheetOpen(false)} />}
    </div>
  )
}
