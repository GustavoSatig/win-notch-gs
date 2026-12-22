import { Dock, PanelBottomClose, Ruler } from 'lucide-react'
import { DescribedOption, SettingsLink, SettingsTabs, type SettingsPageProps } from './settings-parts'
import { useCan, useDockWindow } from '../hooks/use-capabilities'
import type { SettingsPage } from '../lib/settings-pages'
import { dockReserveKey, type DockSettings, type DockVariant, type Layout, type NotchSettings, type NotchVariant } from '../lib/settings'

/** Um quadro da página: modo + variante */
type ModeChoice = { layout: 'notch'; variant: NotchVariant } | { layout: 'dock'; variant: DockVariant } | { layout: 'both'; variant?: undefined }

const CHOICES: (ModeChoice & { label: string; detail: string })[] = [
  {
    layout: 'notch',
    variant: 'neko',
    label: 'Notch · Neko',
    detail: 'Só o Neko pendurado no topo. Pare o mouse nele para abrir o painel; quando algo acontece (Claude trabalhando, foco, Modo Jogo), aparece a faixa.',
  },
  { layout: 'notch', variant: 'strip', label: 'Notch · Faixa', detail: 'Faixa no topo com o Neko, a hora e os chips que você escolher em Indicadores.' },
  { layout: 'dock', variant: 'neko', label: 'Dock · Neko', detail: 'Só o Neko sentado na base. Pare o mouse nele para ver o dock inteiro.' },
  { layout: 'dock', variant: 'full', label: 'Dock · Completo', detail: 'Dock inteiro na base: apps, bandeja, status, hora e avisos.' },
  {
    layout: 'both',
    label: 'Os dois',
    detail: 'A faixa do notch no topo e o dock inteiro na base, ao mesmo tempo, em duas janelas. O Neko em repouso fica de fora.',
  },
]

const isSelected = (settings: NotchSettings, c: ModeChoice) =>
  c.layout === 'both' ? settings.layout === 'both' : settings.layout === c.layout && settings.variant[c.layout] === c.variant

// Mini-desenho da tela (44×28): Neko (ponto) ou faixa/dock (barra), no topo (Notch ou Dock no topo) ou na base (Dock).
// reserved: faixa na borda da tela desenhada (a variante reserva espaço), atrás do ponto ou da barra
function ModeSketch({ layout, variant, on, reserved, top = false }: { layout: Layout | 'both'; variant?: NotchVariant | DockVariant; on: boolean; reserved: boolean; top?: boolean }) {
  const color = on ? 'bg-emerald-300' : 'bg-white/55'
  if (layout === 'both') {
    // as duas faixas: a do notch no topo e a do dock na base
    return (
      <span className="relative block h-[28px] w-[44px] shrink-0 overflow-hidden rounded-[5px] bg-white/[0.06] ring-1 ring-white/25">
        {reserved && <span data-reserved="true" className="absolute inset-x-0 bottom-0 h-[8px] bg-white/[0.12]" />}
        <span className={`absolute top-0 left-1/2 h-[4px] w-[22px] -translate-x-1/2 rounded-b-[3px] ${color}`} />
        <span className={`absolute bottom-[2px] left-1/2 h-[5px] w-[30px] -translate-x-1/2 rounded-[3px] ${color}`} />
      </span>
    )
  }
  const bar = variant !== 'neko'
  const atTop = layout === 'notch' || top
  const place = atTop ? 'top-0 rounded-b-[3px]' : 'bottom-[2px] rounded-[3px]'
  const size = bar ? (layout === 'notch' ? 'h-[4px] w-[22px]' : 'h-[5px] w-[30px]') : 'h-[5px] w-[6px]'
  return (
    <span className="relative block h-[28px] w-[44px] shrink-0 overflow-hidden rounded-[5px] bg-white/[0.06] ring-1 ring-white/25">
      {reserved && <span data-reserved="true" className={`absolute inset-x-0 h-[8px] bg-white/[0.12] ${top ? 'top-0' : 'bottom-0'}`} />}
      <span className={`absolute left-1/2 -translate-x-1/2 ${place} ${size} ${color}`} />
    </span>
  )
}

// Ajustes › Aparência › Modo: os 4 jeitos do notch (Notch ou Dock, cada um com 2 variantes) e onde ele fica (barra do Windows, reservar espaço).
// O que o dock mostra (apps, ícones, selo) fica em Ajustes › Dock
export function SettingsMode({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const { dock, layout } = settings
  const canTaskbar = useCan('taskbar')
  const canDock = useCan('dock')
  const canBoth = useDockWindow()
  const canAppBar = useCan('appBar')
  const canDockTop = useCan('dockTop')
  const both = layout === 'both'
  const surface: Layout = layout === 'notch' ? 'notch' : 'dock' // "Os dois" usa a regra e a reserva do dock
  const hidden = settings.hideTaskbar[surface] // cada modo lembra se esconde a barra do Windows
  const setDock = (patch: Partial<DockSettings>) => onChange({ ...settings, dock: { ...dock, ...patch } })
  const pick = (c: ModeChoice) =>
    c.layout === 'both' ? onChange({ ...settings, layout: 'both' }) : onChange({ ...settings, layout: c.layout, variant: { ...settings.variant, [c.layout]: c.variant } })
  const current = CHOICES.find((c) => isSelected(settings, c)) ?? CHOICES[1]
  const reserveKey = both ? 'reserve' : dockReserveKey(settings.variant.dock) // "Reservar espaço" vale para a variante do Dock em uso (em "Os dois" o dock é sempre o completo)
  const dockAtTop = canDockTop && dock.edge === 'top' // desenha o Dock no topo nos quadros
  // A explicação do Dock acompanha a posição escolhida
  const currentDetail = current.layout === 'dock' && dockAtTop ? current.detail.replace('sentado na base', 'pendurado no topo').replace('na base', 'no topo') : current.detail

  const hideOption = canTaskbar && (
    <DescribedOption
      icon={<PanelBottomClose size={15} />}
      label="Esconder a barra do Windows"
      detail={
        layout === 'notch'
          ? 'Some enquanto o notch está ligado (com ele fechado também) e volta quando você usa Fechar notch. Sem ela: apps e bandeja no painel › Apps; rede, som e bateria na aba Controle.'
          : 'Só volta ao usar Fechar notch.'
      }
      settingId="mode.hideTaskbar"
      on={hidden}
      onToggle={() => onChange({ ...settings, hideTaskbar: { ...settings.hideTaskbar, [layout]: !hidden } })}
    />
  )

  return (
    <div className="relative grid min-h-0 flex-1 grid-cols-[1fr_1.6fr] gap-3">
      <section aria-label="Modo" className="card flex min-h-0 min-w-0 flex-col gap-2 py-2.5">
        <div data-setting="mode.layout" className="grid grid-cols-2 gap-1.5">
          {CHOICES.filter((c) => c.layout !== 'both' || canBoth || layout === 'both').map((c) => {
            const on = isSelected(settings, c)
            const off = (c.layout === 'dock' && !canDock) || (c.layout === 'both' && !canBoth)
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
                <ModeSketch
                  layout={c.layout}
                  variant={c.variant}
                  on={on}
                  reserved={c.layout === 'both' ? canAppBar && dock.reserve : c.layout === 'dock' && canAppBar && dock[dockReserveKey(c.variant)]}
                  top={c.layout === 'dock' && dockAtTop}
                />
                <span className={`text-[11.5px] font-semibold ${on ? 'text-white' : 'text-white/60'}`}>{c.label}</span>
              </button>
            )
          })}
        </div>
        {/* No Modo Notch a explicação do quadro é longa e a coluna não comporta a linha; lá a dica da direita manda escolher um Dock */}
        {layout === 'dock' && canDock && canDockTop && (
          <div data-setting="mode.dockEdge" className="flex items-center gap-1.5 px-1.5">
            <span className="text-[11.5px] font-semibold text-white/70">Dock</span>
            {(
              [
                ['bottom', 'Embaixo'],
                ['top', 'No topo'],
              ] as const
            ).map(([edge, label]) => (
              <button
                key={edge}
                type="button"
                aria-pressed={dock.edge === edge}
                onClick={() => setDock({ edge })}
                className={`flex-1 rounded-lg py-1 text-[11.5px] font-semibold transition focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none ${
                  dock.edge === edge ? 'bg-white/[0.14] text-white ring-1 ring-emerald-400/70' : 'bg-white/[0.04] text-white/60 hover:bg-white/[0.08]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <p className="px-1.5 text-[11px] leading-snug text-white/50">
          {currentDetail} A tela muda de lugar na hora.
        </p>
      </section>

      {layout === 'notch' ? (
        <section className="card flex min-h-0 min-w-0 flex-col justify-around gap-1.5 py-2">
        <div className="flex shrink-0 items-center px-1.5">
          <SettingsTabs page="mode" onNavigate={onNavigate} />
        </div>
          {hideOption}
          <p className="px-1.5 text-[11px] leading-snug text-white/50">Arraste o notch para mudar de lugar. Botão direito › Voltar pro centro.</p>
          {canDock && canDockTop && (
            <p className="px-1.5 text-[11px] leading-snug text-white/40">Apps e hora sempre no topo? Dock › No topo.</p>
          )}
          {canDock && <SettingsLink icon={<Dock size={15} />} label="Opções do dock" detail="Apps, ícones e selo do Dock" onOpen={() => onNavigate('dock')} />}
        </section>
      ) : (
        <section className="card flex min-h-0 min-w-0 flex-col justify-between py-2.5">
        <div className="flex shrink-0 items-center px-1.5">
          <SettingsTabs page="mode" onNavigate={onNavigate} />
        </div>
          {hideOption}
          {canAppBar && (
            <DescribedOption
              icon={<Ruler size={15} />}
              label="Reservar espaço"
              detail={
                reserveKey === 'reserveNeko'
                  ? `Mesmo com o Neko, janelas maximizadas param ${dockAtTop ? 'abaixo' : 'acima'}.`
                  : `Janelas maximizadas param ${dockAtTop ? 'abaixo' : 'acima'} do dock.`
              }
              settingId="mode.reserve"
              on={dock[reserveKey]}
              onToggle={() => setDock(reserveKey === 'reserve' ? { reserve: !dock.reserve } : { reserveNeko: !dock.reserveNeko })}
            />
          )}
          {canDock && <SettingsLink icon={<Dock size={15} />} label="Apps, ícones e selo do dock" detail="Ajustes › Dock" onOpen={() => onNavigate('dock')} />}
        </section>
      )}
    </div>
  )
}
