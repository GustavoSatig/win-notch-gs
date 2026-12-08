import { AppWindow, CalendarDays, Gauge, PanelBottomClose, Ruler } from 'lucide-react'
import { DescribedOption, type SettingsPageProps } from './settings-parts'
import { useCan } from '../hooks/use-capabilities'
import type { DockSettings, DockVariant, Layout, NotchSettings, NotchVariant } from '../lib/settings'

/** Um quadro da página: modo + variante */
type ModeChoice = { layout: 'notch'; variant: NotchVariant } | { layout: 'dock'; variant: DockVariant }

const CHOICES: (ModeChoice & { label: string; detail: string })[] = [
  {
    layout: 'notch',
    variant: 'neko',
    label: 'Notch · Neko',
    detail: 'Só o Neko pendurado no topo. Pare o mouse nele para abrir o painel; quando algo acontece (Claude trabalhando, foco, Modo Jogo), aparece a faixa.',
  },
  { layout: 'notch', variant: 'strip', label: 'Notch · Faixa', detail: 'Faixa no topo com o Neko, a hora e os chips que você escolher em Faixa.' },
  { layout: 'dock', variant: 'neko', label: 'Dock · Neko', detail: 'Só o Neko sentado na base. Pare o mouse nele para ver o dock inteiro. Não reserva espaço.' },
  { layout: 'dock', variant: 'full', label: 'Dock · Completo', detail: 'Dock inteiro na base: apps, bandeja, status, hora e avisos.' },
]

const isSelected = (settings: NotchSettings, c: ModeChoice) => settings.layout === c.layout && settings.variant[c.layout] === c.variant

// Mini-desenho da tela (44×28): Neko (ponto) ou faixa/dock (barra), no topo (Notch) ou na base (Dock)
function ModeSketch({ layout, variant, on }: { layout: Layout; variant: NotchVariant | DockVariant; on: boolean }) {
  const bar = variant !== 'neko'
  const color = on ? 'bg-emerald-300' : 'bg-white/55'
  const place = layout === 'notch' ? 'top-0 rounded-b-[3px]' : 'bottom-[2px] rounded-[3px]'
  const size = bar ? (layout === 'notch' ? 'h-[4px] w-[22px]' : 'h-[5px] w-[30px]') : 'h-[5px] w-[6px]'
  return (
    <span className="relative block h-[28px] w-[44px] shrink-0 overflow-hidden rounded-[5px] bg-white/[0.06] ring-1 ring-white/25">
      <span className={`absolute left-1/2 -translate-x-1/2 ${place} ${size} ${color}`} />
    </span>
  )
}

// Ajustes › Modo: os 4 jeitos do notch (Notch ou Dock, cada um com 2 variantes) e as opções do modo escolhido
export function SettingsMode({ settings, onChange }: SettingsPageProps) {
  const { dock, layout } = settings
  const canTaskbar = useCan('taskbar')
  const canDock = useCan('dock')
  const canAppBar = useCan('appBar')
  const hidden = settings.hideTaskbar[layout] // cada modo lembra se esconde a barra do Windows
  const setDock = (patch: Partial<DockSettings>) => onChange({ ...settings, dock: { ...dock, ...patch } })
  const pick = (c: ModeChoice) => onChange({ ...settings, layout: c.layout, variant: { ...settings.variant, [c.layout]: c.variant } })
  const current = CHOICES.find((c) => isSelected(settings, c)) ?? CHOICES[1]
  // reserva só existe no Dock · Completo; no Windows, também com a barra escondida (sem barra do sistema, como no Linux, não depende dela)
  const reserveOk = settings.variant.dock === 'full' && (!canTaskbar || settings.hideTaskbar.dock)

  const hideOption = canTaskbar && (
    <DescribedOption
      icon={<PanelBottomClose size={15} />}
      label="Esconder a barra do Windows"
      detail={
        layout === 'notch'
          ? 'Com o notch aberto a barra some e o espaço volta para os apps; ao fechar o notch, ela volta. Sem ela: apps abertos e bandeja no painel › Apps; rede, som e bateria na aba Note.'
          : 'Some com o notch aberto e volta ao fechar.'
      }
      settingId="mode.hideTaskbar"
      on={hidden}
      onToggle={() => onChange({ ...settings, hideTaskbar: { ...settings.hideTaskbar, [layout]: !hidden } })}
    />
  )

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.6fr] gap-3">
      <section aria-label="Modo" className="card flex min-h-0 min-w-0 flex-col gap-2 py-2.5">
        <div data-setting="mode.layout" className="grid grid-cols-2 gap-1.5">
          {CHOICES.map((c) => {
            const on = isSelected(settings, c)
            const off = c.layout === 'dock' && !canDock
            return (
              <button
                key={c.label}
                type="button"
                disabled={off}
                aria-pressed={on}
                title={off ? 'Indisponível neste computador' : undefined}
                onClick={() => pick(c)}
                className={`flex flex-col items-center gap-1 rounded-xl py-1.5 transition focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none disabled:opacity-40 ${
                  on ? 'bg-white/[0.14] ring-1 ring-emerald-400/70' : 'bg-white/[0.04] enabled:hover:bg-white/[0.08]'
                }`}
              >
                <ModeSketch layout={c.layout} variant={c.variant} on={on} />
                <span className={`text-[11.5px] font-semibold ${on ? 'text-white' : 'text-white/60'}`}>{c.label}</span>
              </button>
            )
          })}
        </div>
        <p className="px-1.5 text-[11px] leading-snug text-white/50">
          {current.detail} A tela muda de lugar na hora.
        </p>
      </section>

      {layout === 'notch' ? (
        <section className="card flex min-h-0 min-w-0 flex-col justify-around gap-2 py-2.5">
          {hideOption}
          <p className="px-1.5 text-[11px] leading-snug text-white/50">Arraste o notch para mudar de lugar. Botão direito › Voltar pro centro.</p>
          {canDock && <p className="px-1.5 text-[11px] leading-snug text-white/40">No Modo Dock aparecem aqui: apps abertos, reservar espaço, ícones de status e data.</p>}
        </section>
      ) : (
        <section className="card flex min-h-0 min-w-0 flex-col justify-between py-2.5">
          {hideOption}
          {canAppBar && (
            <DescribedOption
              icon={<Ruler size={15} />}
              label="Reservar espaço"
              detail="Janelas maximizadas param acima do dock."
              settingId="mode.reserve"
              on={dock.reserve && reserveOk}
              disabled={!reserveOk}
              reason={canTaskbar ? 'Só no Dock · Completo com a barra do Windows escondida.' : 'Só no Dock · Completo.'}
              onToggle={() => setDock({ reserve: !dock.reserve })}
            />
          )}
          <DescribedOption
            icon={<AppWindow size={15} />}
            label="Apps abertos"
            detail="Também os apps abertos não fixados."
            settingId="mode.openApps"
            on={dock.openApps}
            onToggle={() => setDock({ openApps: !dock.openApps })}
          />
          <DescribedOption
            icon={<Gauge size={15} />}
            label="Ícones de status"
            detail="Rede, som e bateria (clique abre a aba Note)."
            settingId="mode.status"
            on={dock.status}
            onToggle={() => setDock({ status: !dock.status })}
          />
          <DescribedOption
            icon={<CalendarDays size={15} />}
            label="Data"
            detail="Dia e data embaixo da hora."
            settingId="mode.date"
            on={dock.date}
            onToggle={() => setDock({ date: !dock.date })}
          />
        </section>
      )}
    </div>
  )
}
