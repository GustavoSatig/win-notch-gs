import { CalendarClock, Image as ImageIcon, Maximize2, MousePointer2, TimerReset, Volume2 } from 'lucide-react'
import { DescribedOption, Field, Segmented, SettingsTabs, type SettingsPageProps } from './settings-parts'
import { useScreenshotsCap, useVolumeStepCap } from '../hooks/use-capabilities'
import type { FocusMinutes, NotchSize, OpenPanelMode } from '../lib/settings'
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
const FOCUS: { id: `${FocusMinutes}`; label: string }[] = [
  { id: '25', label: '25 min' },
  { id: '50', label: '50 min' },
]

// Ajustes › Geral: tamanho, como o painel abre, foco e o que liga/desliga no dia a dia (o jeito do notch fica em Modo).
// Abas no topo do cartão da esquerda: Geral | Módulos (o aviso das teclas de volume fica em Teclado)
export function SettingsGeneral({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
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
          <Segmented options={FOCUS} value={`${settings.focusMinutes}`} onChange={(m) => onChange({ ...settings, focusMinutes: Number(m) as FocusMinutes })} />
        </Field>
        <p className="px-1.5 text-[11px] leading-snug text-white/50">Passar: abre ao parar o mouse no notch (no dock, no Neko). Clicar: só abre com um clique.</p>
      </section>

      <section className="card flex min-h-0 min-w-0 flex-col justify-around py-2.5">
        <DescribedOption
          icon={<CalendarClock size={15} />}
          label="Avisar reuniões"
          detail="Aviso 10 e 2 min antes dos eventos com hora da agenda, com “Entrar na call” (nada no Modo Jogo)."
          settingId="general.meetings"
          on={settings.meetingAlerts}
          onToggle={() => onChange({ ...settings, meetingAlerts: !settings.meetingAlerts })}
        />
        {canScreenshots && (
          <DescribedOption
            icon={<ImageIcon size={15} />}
            label="Print vira cartão"
            detail="Com o caminho e o envio ao celular. Só print salvo em arquivo: na Ferramenta de Captura, deixe ligado o salvar automático."
            settingId="general.screenshots"
            on={settings.screenshotCard}
            onToggle={() => onChange({ ...settings, screenshotCard: !settings.screenshotCard })}
          />
        )}
        {canWheelVolume && (
          <DescribedOption
            icon={<Volume2 size={15} />}
            label="Roda do mouse no volume"
            detail="Girar em cima do notch ou no topo do painel aberto muda o som. O touchpad não conta (nada no Modo Jogo)."
            settingId="general.wheelVolume"
            on={settings.wheelVolume}
            onToggle={() => onChange({ ...settings, wheelVolume: !settings.wheelVolume })}
          />
        )}
      </section>
    </div>
  )
}
