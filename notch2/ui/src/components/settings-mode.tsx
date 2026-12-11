import { useState } from 'react'
import { AppWindow, ArrowLeftRight, BellDot, CalendarDays, Gauge, GalleryHorizontal, Layers, PanelBottomClose, Ruler } from 'lucide-react'
import { DescribedOption, type SettingsPageProps } from './settings-parts'
import { DockNotifSheet, NotifAppsChip } from './dock-notif-sheet'
import { OptionRow } from './option-row'
import { useCan } from '../hooks/use-capabilities'
import { dockReserveKey, type DockSettings, type DockVariant, type Layout, type NotchSettings, type NotchVariant } from '../lib/settings'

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
  { layout: 'dock', variant: 'neko', label: 'Dock · Neko', detail: 'Só o Neko sentado na base. Pare o mouse nele para ver o dock inteiro.' },
  { layout: 'dock', variant: 'full', label: 'Dock · Completo', detail: 'Dock inteiro na base: apps, bandeja, status, hora e avisos.' },
]

const isSelected = (settings: NotchSettings, c: ModeChoice) => settings.layout === c.layout && settings.variant[c.layout] === c.variant

// Mini-desenho da tela (44×28): Neko (ponto) ou faixa/dock (barra), no topo (Notch ou Dock no topo) ou na base (Dock).
// reserved: faixa na borda da tela desenhada (a variante reserva espaço), atrás do ponto ou da barra
function ModeSketch({ layout, variant, on, reserved, top = false }: { layout: Layout; variant: NotchVariant | DockVariant; on: boolean; reserved: boolean; top?: boolean }) {
  const bar = variant !== 'neko'
  const atTop = layout === 'notch' || top
  const color = on ? 'bg-emerald-300' : 'bg-white/55'
  const place = atTop ? 'top-0 rounded-b-[3px]' : 'bottom-[2px] rounded-[3px]'
  const size = bar ? (layout === 'notch' ? 'h-[4px] w-[22px]' : 'h-[5px] w-[30px]') : 'h-[5px] w-[6px]'
  return (
    <span className="relative block h-[28px] w-[44px] shrink-0 overflow-hidden rounded-[5px] bg-white/[0.06] ring-1 ring-white/25">
      {reserved && <span data-reserved="true" className={`absolute inset-x-0 h-[8px] bg-white/[0.12] ${top ? 'top-0' : 'bottom-0'}`} />}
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
  const canDockTop = useCan('dockTop')
  const canThumbs = useCan('dockThumbs')
  const canBadges = useCan('dockBadges')
  const canTray = useCan('tray')
  const [sheetOpen, setSheetOpen] = useState(false) // folha "Notificações por app" (dock-notif-sheet.tsx)
  const hidden = settings.hideTaskbar[layout] // cada modo lembra se esconde a barra do Windows
  const setDock = (patch: Partial<DockSettings>) => onChange({ ...settings, dock: { ...dock, ...patch } })
  const pick = (c: ModeChoice) => onChange({ ...settings, layout: c.layout, variant: { ...settings.variant, [c.layout]: c.variant } })
  const current = CHOICES.find((c) => isSelected(settings, c)) ?? CHOICES[1]
  const reserveKey = dockReserveKey(settings.variant.dock) // "Reservar espaço" vale para a variante do Dock em uso
  const dockAtTop = canDockTop && dock.edge === 'top' // desenha o Dock no topo nos quadros
  // A explicação do Dock acompanha a posição escolhida
  const currentDetail = current.layout === 'dock' && dockAtTop ? current.detail.replace('sentado na base', 'pendurado no topo').replace('na base', 'no topo') : current.detail

  const hideOption = canTaskbar && (
    <DescribedOption
      icon={<PanelBottomClose size={15} />}
      label="Esconder a barra do Windows"
      detail={
        layout === 'notch'
          ? 'Some enquanto o notch está ligado (com ele fechado também) e volta quando você usa Fechar notch. Sem ela: apps e bandeja no painel › Apps; rede, som e bateria na aba Note.'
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
        <p className="px-1.5 text-[11px] leading-snug text-white/50">
          {currentDetail} A tela muda de lugar na hora.
        </p>
      </section>

      {layout === 'notch' ? (
        <section className="card flex min-h-0 min-w-0 flex-col justify-around gap-2 py-2.5">
          {hideOption}
          <p className="px-1.5 text-[11px] leading-snug text-white/50">Arraste o notch para mudar de lugar. Botão direito › Voltar pro centro.</p>
          {canDock && <p className="px-1.5 text-[11px] leading-snug text-white/40">No Modo Dock aparecem aqui: apps abertos, reservar espaço, ícones de status e data.</p>}
          {canDock && canDockTop && (
            <p className="px-1.5 text-[11px] leading-snug text-white/40">Quer apps, bandeja e hora sempre no topo? Escolha um Dock e a posição No topo.</p>
          )}
        </section>
      ) : (
        <section className="card flex min-h-0 min-w-0 flex-col justify-between py-2.5">
          {hideOption}
          {canAppBar && (
            <OptionRow
              compact
              dense
              icon={<Ruler size={15} />}
              label="Reservar espaço"
              detail={
                reserveKey === 'reserveNeko'
                  ? `Mesmo com o Neko, janelas param ${dockAtTop ? 'abaixo' : 'acima'}.`
                  : `Janelas maximizadas param ${dockAtTop ? 'abaixo' : 'acima'} do dock.`
              }
              settingId="mode.reserve"
              on={dock[reserveKey]}
              disabled={false}
              onToggle={() => setDock(reserveKey === 'reserve' ? { reserve: !dock.reserve } : { reserveNeko: !dock.reserveNeko })}
            />
          )}
          <OptionRow
            compact
            dense
            icon={<AppWindow size={15} />}
            label="Apps abertos"
            detail="Também os apps abertos não fixados."
            settingId="mode.openApps"
            on={dock.openApps}
            disabled={false}
            onToggle={() => setDock({ openApps: !dock.openApps })}
          />
          <OptionRow
            compact
            dense
            icon={<ArrowLeftRight size={15} />}
            label="Abertos primeiro"
            detail="Apps com janela vêm antes dos fechados. Desligado, os fixados ficam onde você os arrastou."
            settingId="mode.openFirst"
            on={dock.openFirst}
            disabled={false}
            onToggle={() => setDock({ openFirst: !dock.openFirst })}
          />
          {/* Com 8 linhas a coluna do Dock não cabe no painel com todas as explicações: Reservar espaço, Apps abertos, Abertos primeiro, Miniaturas, Notificações, Ícones de status e Data ficam em uma linha, explicação no tooltip */}
          {canThumbs && (
            <OptionRow
              compact
              dense
              icon={<GalleryHorizontal size={15} />}
              label="Miniaturas das janelas"
              detail="Ao parar o mouse num app, mostra a janela ao vivo. Fica só na memória."
              settingId="mode.thumbnails"
              on={dock.thumbnails}
              disabled={false}
              onToggle={() => setDock({ thumbnails: !dock.thumbnails })}
            />
          )}
          {canBadges && (
            <div className="relative">
              <OptionRow
                compact
                dense
                icon={<BellDot size={15} />}
                label="Notificações no selo"
                detail="Conta as notificações pendentes de cada app. Só o número."
                settingId="mode.notifications"
                on={dock.notifications}
                disabled={false}
                onToggle={() => setDock({ notifications: !dock.notifications })}
              />
              {/* o chip fica à esquerda do interruptor, sem tirar a chave do alinhamento das outras linhas (6 px de recuo + 32 px da chave + 8 px) */}
              {dock.notifications && (
                <span className="absolute top-1/2 right-[46px] -translate-y-1/2">
                  <NotifAppsChip onOpen={() => setSheetOpen(true)} />
                </span>
              )}
            </div>
          )}
          <OptionRow
            compact
            dense
            icon={<Gauge size={15} />}
            label="Ícones de status"
            detail="Rede, som e bateria (clique abre a aba Note)."
            settingId="mode.status"
            on={dock.status}
            disabled={false}
            onToggle={() => setDock({ status: !dock.status })}
          />
          {canTray && (
            <OptionRow
              compact
              dense
              icon={<Layers size={15} />}
              label="Ícones da bandeja"
              detail="Os ícones da bandeja do Windows à vista, antes do ^. Botão direito: Bandeja do Windows."
              settingId="mode.tray"
              on={dock.tray}
              disabled={false}
              onToggle={() => setDock({ tray: !dock.tray })}
            />
          )}
          <OptionRow
            compact
            dense
            icon={<CalendarDays size={15} />}
            label="Data"
            detail="Dia e data embaixo da hora."
            settingId="mode.date"
            on={dock.date}
            disabled={false}
            onToggle={() => setDock({ date: !dock.date })}
          />
        </section>
      )}
      {layout === 'dock' && canBadges && dock.notifications && sheetOpen && <DockNotifSheet onClose={() => setSheetOpen(false)} />}
    </div>
  )
}
