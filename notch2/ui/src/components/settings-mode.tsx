import { Dock, Minus, PanelBottomClose, Ruler } from 'lucide-react'
import { DescribedOption, SettingsLink, SettingsTabs, type SettingsPageProps } from './settings-parts'
import { useCan, usePlatform } from '../hooks/use-capabilities'
import { useLinuxDesktop } from '../hooks/use-linux-desktop'
import { linuxDesktopNotes } from '../lib/linux-desktop'
import type { SettingsPage } from '../lib/settings-pages'
import { dockReserveKey, type DockSettings, type DockVariant, type Layout, type NotchSettings, type NotchVariant } from '../lib/settings'

/** Um quadro da página: modo + variante ("Os dois" não tem quadro: é um botão de Aparência › O que aparece, e a variante não vale nele) */
type ModeChoice = { layout: 'notch'; variant: NotchVariant } | { layout: 'dock'; variant: DockVariant }

const CHOICES: (ModeChoice & { label: string; detail: string })[] = [
  {
    layout: 'notch',
    variant: 'neko',
    label: 'Notch · Neko',
    detail: 'Só o Neko pendurado no topo. Pare o mouse nele para abrir o painel; quando algo acontece (Claude trabalhando, foco, Modo Jogo), aparece a faixa.',
  },
  { layout: 'notch', variant: 'strip', label: 'Notch · Faixa', detail: 'Faixa no topo com o Neko, a hora e os itens que você escolher em O que aparece.' },
  { layout: 'dock', variant: 'neko', label: 'Dock · Neko', detail: 'Só o Neko sentado na base. Pare o mouse nele para ver o dock inteiro.' },
  { layout: 'dock', variant: 'full', label: 'Dock · Completo', detail: 'Dock inteiro na base: apps, bandeja, status, hora e avisos.' },
]

const isSelected = (settings: NotchSettings, c: ModeChoice) => settings.layout === c.layout && settings.variant[c.layout] === c.variant

// Mini-desenho da tela (44×28): Neko (ponto) ou faixa/dock (barra), no topo (Notch ou Dock no topo) ou na base (Dock).
// reserved: faixa na borda da tela desenhada (a variante reserva espaço), atrás do ponto ou da barra
function ModeSketch({ layout, variant, on, reserved, top = false }: { layout: Layout; variant: NotchVariant | DockVariant; on: boolean; reserved: boolean; top?: boolean }) {
  const color = on ? 'bg-emerald-300' : 'bg-white/55'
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

// Ajustes › Aparência › Modo: os 4 jeitos do notch (Notch ou Dock, cada um com 2 variantes), onde ele fica (barra do Windows, reservar espaço) e o Modo fino.
// Qual modo (só notch, só dock ou os dois) e o que cada um mostra ficam em Aparência › O que aparece; apps, miniaturas e selo do dock, em Ajustes › Dock
export function SettingsMode({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const { dock, layout } = settings
  const canTaskbar = useCan('taskbar')
  const canDock = useCan('dock')
  const canAppBar = useCan('appBar')
  const canDockTop = useCan('dockTop')
  const linuxDesktop = useLinuxDesktop()
  const desktopNotes = usePlatform() === 'linux' ? linuxDesktopNotes(linuxDesktop, layout) : []
  const both = layout === 'both'
  const surface: Layout = layout === 'notch' ? 'notch' : 'dock' // "Os dois" usa a regra e a reserva do dock
  const hidden = settings.hideTaskbar[surface] // cada modo lembra se esconde a barra do Windows
  const setDock = (patch: Partial<DockSettings>) => onChange({ ...settings, dock: { ...dock, ...patch } })
  const pick = (c: ModeChoice) => onChange({ ...settings, layout: c.layout, variant: { ...settings.variant, [c.layout]: c.variant } })
  const current = CHOICES.find((c) => isSelected(settings, c)) ?? CHOICES[1]
  const reserveKey = both ? 'reserve' : dockReserveKey(settings.variant.dock) // "Reservar espaço" vale para a variante do Dock em uso (em "Os dois" o dock é sempre o completo)
  const dockAtTop = canDockTop && dock.edge === 'top' // desenha o Dock no topo nos quadros
  // A explicação do Dock acompanha a posição escolhida
  const currentDetail = current.layout === 'dock' && dockAtTop ? current.detail.replace('sentado na base', 'pendurado no topo').replace('na base', 'no topo') : current.detail

  // Modo fino: vale para o notch e para o dock (em "Os dois" afina só o notch); o lugar dele é aqui, junto de onde o notch fica
  const thinOption = (
    <DescribedOption
      icon={<Minus size={15} />}
      label="Modo fino"
      detail={
        both
          ? 'O notch vira só uma linha no topo; o dock não muda. Avisos de baixa prioridade somem; o fim do Claude vai para o celular.'
          : 'Só uma linha no topo (no Só dock, só o Neko sentado). Avisos de baixa prioridade somem; o fim do Claude vai para o celular.'
      }
      settingId="closed.thin"
      on={settings.thin}
      onToggle={() => onChange({ ...settings, thin: !settings.thin })}
    />
  )

  const hideOption = canTaskbar && (
    <DescribedOption
      icon={<PanelBottomClose size={15} />}
      label="Esconder a barra do Windows"
      detail={
        layout === 'notch'
          ? 'Some enquanto o notch está ligado e volta em Fechar notch. Sem ela: apps e bandeja no painel › Apps; rede, som e bateria em Controle.'
          : 'Só volta ao usar Fechar notch.'
      }
      settingId="mode.hideTaskbar"
      on={hidden}
      onToggle={() => onChange({ ...settings, hideTaskbar: { ...settings.hideTaskbar, [surface]: !hidden } })}
    />
  )

  return (
    <div className="relative grid min-h-0 flex-1 grid-cols-[1fr_1.6fr] gap-3">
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
                <ModeSketch
                  layout={c.layout}
                  variant={c.variant}
                  on={on}
                  reserved={c.layout === 'dock' && canAppBar && dock[dockReserveKey(c.variant)]}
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
        {both ? (
          <p data-both-note className="px-1.5 text-[11px] leading-snug text-white/50">
            Em &quot;Os dois&quot; o notch é a faixa e o dock é o completo, e o dock fica sempre embaixo (o topo é do notch): a variante não vale. Escolher um quadro sai de &quot;Os dois&quot;.
          </p>
        ) : (
          <p className="px-1.5 text-[11px] leading-snug text-white/50">
            {currentDetail} A tela muda de lugar na hora.
          </p>
        )}
      </section>

      {layout === 'notch' ? (
        <section className="card flex min-h-0 min-w-0 flex-col justify-around gap-1.5 py-2">
        <div className="flex shrink-0 items-center px-1.5">
          <SettingsTabs page="mode" onNavigate={onNavigate} />
        </div>
          {hideOption}
          {thinOption}
          <p className="px-1.5 text-[11px] leading-snug text-white/50">Arraste o notch para mover. Botão direito › Voltar pro centro.</p>
          {canDock && <SettingsLink icon={<Dock size={15} />} label="Opções do dock" detail={canDockTop ? 'Apps, selo e dock no topo' : 'Apps, ícones e selo do Dock'} onOpen={() => onNavigate('dock')} />}
        </section>
      ) : (
        <section className="card flex min-h-0 min-w-0 flex-col justify-between py-2.5">
        <div className="flex shrink-0 items-center px-1.5">
          <SettingsTabs page="mode" onNavigate={onNavigate} />
        </div>
          {hideOption}
          {thinOption}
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
          {desktopNotes.map((note) => (
            <p key={note} data-desktop-note className="px-1.5 text-[11px] leading-snug text-amber-300/80">
              {note}
            </p>
          ))}
          {canDock && <SettingsLink icon={<Dock size={15} />} label="Apps, ícones e selo do dock" detail="Ajustes › Dock" onOpen={() => onNavigate('dock')} />}
        </section>
      )}
    </div>
  )
}
