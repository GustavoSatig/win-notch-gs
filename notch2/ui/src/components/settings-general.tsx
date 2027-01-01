import { CalendarClock, Coffee, Image as ImageIcon, Laptop, Maximize2, MoonStar, MousePointer2, TimerReset, Volume2 } from 'lucide-react'
import { DescribedOption, Field, Segmented, SettingsTabs, type SettingsPageProps } from './settings-parts'
import { MinuteStepper } from './minute-stepper'
import { usePlatform, useScreenshotsCap, useVolumeStepCap } from '../hooks/use-capabilities'
import { BREAK_RANGE, FOCUS_RANGE } from '../lib/focus-cycle'
import { PACK_LABEL, type NotchSize, type OpenPanelMode, type PackId, type PackSettings } from '../lib/settings'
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
const PACKS: { id: PackId; hint: string }[] = [
  { id: 'games', hint: 'Desligado: somem o Modo Jogo, o FPS e a pergunta ao abrir a FACEIT. Em tela cheia o notch continua sumindo.' },
  { id: 'work', hint: 'Desligado: somem a aba Trabalho, as VPNs, o Docker e o aviso de reunião. A agenda continua.' },
]

// Uso do note: uma pílula por pacote, independentes (as duas, uma ou nenhuma)
function PackPills({ packs, onChange }: { packs: PackSettings; onChange: (packs: PackSettings) => void }) {
  return (
    <div className="flex gap-1">
      {PACKS.map(({ id, hint }) => (
        <button
          key={id}
          type="button"
          role="switch"
          aria-checked={packs[id]}
          title={hint}
          onClick={() => onChange({ ...packs, [id]: !packs[id] })}
          className={`h-6.5 flex-1 rounded-full text-[12px] font-semibold transition ${packs[id] ? 'bg-white/[0.16] text-white' : 'bg-white/[0.05] text-white/45 hover:text-white/80'}`}
        >
          {PACK_LABEL[id]}
        </button>
      ))}
    </div>
  )
}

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
        <div title="Passar: abre ao parar o mouse no notch (no dock, no Neko). Clicar: só abre com um clique.">
          <Field icon={<MousePointer2 size={15} />} label="Painel" settingId="general.openPanel">
            <Segmented options={OPEN_PANEL} value={settings.openPanel} onChange={(openPanel) => onChange({ ...settings, openPanel })} />
          </Field>
        </div>
        <Field icon={<Laptop size={15} />} label="Uso do note" settingId="general.packs" wide="auto">
          <PackPills packs={settings.packs} onChange={(packs) => onChange({ ...settings, packs })} />
        </Field>
        <Field icon={<TimerReset size={15} />} label="Foco" settingId="general.focus">
          <MinuteStepper name="foco" value={settings.focusMinutes} range={FOCUS_RANGE} step={FOCUS_STEP} onChange={(focusMinutes) => onChange({ ...settings, focusMinutes })} />
        </Field>
        <Field icon={<Coffee size={15} />} label="Pausa">
          <MinuteStepper name="pausa" value={settings.focusBreak} range={BREAK_RANGE} step={1} onChange={(focusBreak) => onChange({ ...settings, focusBreak })} />
        </Field>
      </section>

      <section className="card flex min-h-0 min-w-0 flex-col justify-around py-2.5">
        {settings.packs.work && (
          <DescribedOption
            icon={<CalendarClock size={15} />}
            label="Avisar reuniões"
            detail="10 e 2 min antes, com “Entrar na call” (nada no Modo Jogo)."
            settingId="general.meetings"
            on={settings.meetingAlerts}
            onToggle={() => onChange({ ...settings, meetingAlerts: !settings.meetingAlerts })}
          />
        )}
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
