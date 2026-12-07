import { AppWindow, CalendarDays, Gauge, PanelBottom, PanelBottomClose, Ruler, Undo2 } from 'lucide-react'
import { DescribedOption, type SettingsPageProps } from './settings-parts'
import { useCan } from '../hooks/use-capabilities'
import type { DockSettings } from '../lib/settings'

// Ajustes › Barra: o Modo Dock (dock na base da tela) e a barra do Windows do modo atual
export function SettingsBar({ settings, onChange }: SettingsPageProps) {
  const { dock, layout } = settings
  const canTaskbar = useCan('taskbar')
  const canDock = useCan('dock')
  const canAppBar = useCan('appBar')
  const canUse = canDock // "Usar como barra" = Modo Dock
  const active = layout === 'dock'
  const hidden = settings.hideTaskbar[layout] // cada modo lembra se esconde a barra do Windows
  const setDock = (patch: Partial<DockSettings>) => onChange({ ...settings, dock: { ...dock, ...patch } })

  // Sem barra do Windows para esconder nem dock: a página inteira não se aplica a este computador
  if (!canTaskbar && !canDock) {
    return (
      <section data-setting="bar.use" className="card flex min-h-0 min-w-0 flex-1 flex-col justify-center gap-1 text-center">
        <p className="text-[13px] font-semibold text-white/80">Barra indisponível</p>
        <p className="mx-auto max-w-80 text-[11.5px] text-white/50">Este computador não deixa o notch esconder a barra nem virar dock.</p>
      </section>
    )
  }

  return (
    <div className={`grid min-h-0 flex-1 gap-3 ${canDock ? 'grid-cols-[1fr_1.15fr]' : 'grid-cols-1'}`}>
      <section className="card flex min-h-0 min-w-0 flex-col justify-between gap-2 py-2.5">
        {canUse && (
          <div data-setting="bar.use" className="flex flex-col gap-2 px-1.5">
            <div className="flex items-center gap-2">
              <span className={`grid size-[26px] shrink-0 place-items-center rounded-full ${active ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.07] text-white/60'}`}>
                <PanelBottom size={15} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold text-white/90">{active ? 'O notch é a sua barra' : 'Notch como barra'}</p>
                <p className="truncate text-[10.5px] text-white/45">{active ? 'Modo Dock: dock na base da tela' : 'Apps, status e hora na base da tela'}</p>
              </div>
            </div>
            {active ? (
              <button
                type="button"
                data-setting="bar.back"
                onClick={() => onChange({ ...settings, layout: 'notch' })}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-full bg-white/[0.09] text-[12.5px] font-semibold text-white/90 transition hover:bg-white/[0.16] active:scale-[0.98]"
              >
                <Undo2 size={14} />
                Voltar para a barra do Windows
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onChange({ ...settings, layout: 'dock' })}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-full bg-emerald-400/20 text-[12.5px] font-semibold text-emerald-200 transition hover:bg-emerald-400/30 active:scale-[0.98]"
              >
                <PanelBottom size={14} />
                Usar o notch como barra
              </button>
            )}
          </div>
        )}
        <p className="px-1.5 text-[11px] leading-snug text-white/50">Pare o mouse no Neko (ou clique nele) para abrir o painel. O botão direito num ícone abre o menu do app.</p>
        {canTaskbar && (
          <DescribedOption
            icon={<PanelBottomClose size={15} />}
            label="Esconder a barra"
            detail={`Vale no ${active ? 'Modo Dock' : 'Modo Notch'}: com o notch aberto a barra some; ao fechar, ela volta.`}
            settingId="bar.hideTaskbar"
            on={hidden}
            onToggle={() => onChange({ ...settings, hideTaskbar: { ...settings.hideTaskbar, [layout]: !hidden } })}
          />
        )}
      </section>

      {canDock && (
        <section className="card flex min-h-0 min-w-0 flex-col justify-between py-2.5">
          <DescribedOption
            icon={<AppWindow size={15} />}
            label="Apps abertos"
            detail="Também os apps abertos não fixados."
            settingId="bar.openApps"
            on={dock.openApps}
            onToggle={() => setDock({ openApps: !dock.openApps })}
          />
          {canAppBar && (
            <DescribedOption
              icon={<Ruler size={15} />}
              label="Reservar espaço"
              detail="Maximizadas param acima do dock."
              settingId="bar.reserve"
              on={dock.reserve}
              onToggle={() => setDock({ reserve: !dock.reserve })}
            />
          )}
          <DescribedOption
            icon={<Gauge size={15} />}
            label="Ícones de status"
            detail="Rede, som e bateria (clique = aba Note)."
            settingId="bar.status"
            on={dock.status}
            onToggle={() => setDock({ status: !dock.status })}
          />
          <DescribedOption
            icon={<CalendarDays size={15} />}
            label="Data"
            detail="Dia e data embaixo da hora."
            settingId="bar.date"
            on={dock.date}
            onToggle={() => setDock({ date: !dock.date })}
          />
        </section>
      )}
    </div>
  )
}
