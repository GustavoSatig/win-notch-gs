import { CalendarClock, Coffee, Image as ImageIcon, Maximize2, Minus, MoonStar, MousePointer2, Plus, TimerReset, Volume2 } from 'lucide-react'
import { DescribedOption, Field, Segmented, SettingsTabs, type SettingsPageProps } from './settings-parts'
import { usePlatform, useScreenshotsCap, useVolumeStepCap } from '../hooks/use-capabilities'
import { BREAK_RANGE, FOCUS_RANGE } from '../lib/focus-cycle'
import type { NotchSize, OpenPanelMode } from '../lib/settings'
import type { SettingsPage } from '../lib/settings-pages'

const SIZES: { id: NotchSize; label: string }[] = [
  { id: 'P', label: 'Pequeno' },
  { id: 'M', label: 'Médio' },
  { id: 'G', label: 'Grande' },
]
const OPEN_PANEL: { id: OpenPanelMode; label: string }[] = [
  { id: 'hover', label: 'Passar' },
  { id: 'click', label: 'Clicar' },
]
const FOCUS_STEP = 5

// Ajustes › Geral: tamanho, como o painel abre, foco e pausa e o que liga/desliga no dia a dia (o jeito do notch fica em Modo).
// Abas no topo do cartão da esquerda: Geral | Módulos (o aviso das teclas de volume fica em Teclado)
export function SettingsGeneral({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const onWindows = usePlatform() !== 'linux' // o Foco do Windows não existe no Linux
  const canWheelVolume = useVolumeStepCap() // roda do mouse no volume (só no Windows; chave ausente = não)
  const canScreenshots = useScreenshotsCap() // vigia da pasta de prints (só no Windows; chave ausente = não)
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1.2fr_1.2fr] gap-3">
      <section className="card flex min-w-0 flex-col justify-between py-2.5">
        <div className="flex items-center px-1.5">
          <SettingsTabs page="general" onNavigate={onNavigate} />
        </div>
        <Field icon={<Maximize2 size={15} />} label="Tamanho" settingId="general.size">
          <Segmented options={SIZES} value={settings.size} onChange={(size) => onChange({ ...settings, size })} />
        </Field>
        <Field icon={<MousePointer2 size={15} />} label="Painel" settingId="general.openPanel">
          <Segmented options={OPEN_PANEL} value={settings.openPanel} onChange={(openPanel) => onChange({ ...settings, openPanel })} />
        </Field>
        <Field icon={<TimerReset size={15} />} label="Foco" settingId="general.focus">
          <MinuteStepper name="foco" value={settings.focusMinutes} range={FOCUS_RANGE} step={FOCUS_STEP} onChange={(focusMinutes) => onChange({ ...settings, focusMinutes })} />
        </Field>
        <Field icon={<Coffee size={15} />} label="Pausa">
          <MinuteStepper name="pausa" value={settings.focusBreak} range={BREAK_RANGE} step={1} onChange={(focusBreak) => onChange({ ...settings, focusBreak })} />
        </Field>
        <p className="px-1.5 text-[11px] leading-snug text-white/50">Passar: abre ao parar o mouse no notch (no dock, no Neko). Clicar: só abre com um clique.</p>
      </section>

      <section className="card flex min-h-0 min-w-0 flex-col justify-around py-2.5">
        <DescribedOption
          icon={<CalendarClock size={15} />}
          label="Avisar reuniões"
          detail="10 e 2 min antes, com “Entrar na call” (nada no Modo Jogo)."
          settingId="general.meetings"
          on={settings.meetingAlerts}
          onToggle={() => onChange({ ...settings, meetingAlerts: !settings.meetingAlerts })}
        />
        {canScreenshots && (
          <DescribedOption
            icon={<ImageIcon size={15} />}
            label="Print vira cartão"
            detail="Só print salvo em arquivo: ligue o salvar automático na Captura."
            settingId="general.screenshots"
            on={settings.screenshotCard}
            onToggle={() => onChange({ ...settings, screenshotCard: !settings.screenshotCard })}
          />
        )}
        {canWheelVolume && (
          <DescribedOption
            icon={<Volume2 size={15} />}
            label="Roda do mouse no volume"
            detail="Girar no notch ou no topo do painel. O touchpad não conta."
            settingId="general.wheelVolume"
            on={settings.wheelVolume}
            onToggle={() => onChange({ ...settings, wheelVolume: !settings.wheelVolume })}
          />
        )}
        {onWindows && (
          <DescribedOption
            icon={<MoonStar size={15} />}
            label="Seguir o Foco do Windows"
            detail="Com ele ligado, o notch fica sem som e guarda os avisos no sino."
            settingId="general.windowsFocus"
            on={settings.quiet.windowsFocus}
            onToggle={() => onChange({ ...settings, quiet: { ...settings.quiet, windowsFocus: !settings.quiet.windowsFocus } })}
          />
        )}
      </section>
    </div>
  )
}

/** "− 25 min +": anda de `step` em `step`, sempre em múltiplos dele, sem sair da faixa */
function MinuteStepper({ name, value, range, step, onChange }: { name: string; value: number; range: { min: number; max: number }; step: number; onChange: (minutes: number) => void }) {
  const less = Math.max(range.min, Math.ceil(value / step) * step - step)
  const more = Math.min(range.max, Math.floor(value / step) * step + step)
  const button = 'grid size-6.5 place-items-center rounded-full text-white/70 transition enabled:hover:bg-white/[0.12] enabled:hover:text-white disabled:opacity-30'
  return (
    <div role="group" aria-label={`Minutos de ${name}`} className="flex w-fit items-center rounded-full bg-white/[0.05] p-0.5">
      <button type="button" aria-label={`Menos ${name}`} disabled={value <= range.min} onClick={() => onChange(less)} className={button}>
        <Minus size={13} />
      </button>
      <span className="w-[56px] text-center text-[12px] font-semibold text-white tabular-nums">{value} min</span>
      <button type="button" aria-label={`Mais ${name}`} disabled={value >= range.max} onClick={() => onChange(more)} className={button}>
        <Plus size={13} />
      </button>
    </div>
  )
}
