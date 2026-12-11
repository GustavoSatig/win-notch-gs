import { Bell, CalendarClock, Maximize2, MousePointer2, TimerReset, Volume2 } from 'lucide-react'
import { useCan } from '../hooks/use-capabilities'
import { DescribedOption, Field, Segmented, type SettingsPageProps } from './settings-parts'
import type { FocusMinutes, NotchSize, OpenPanelMode } from '../lib/settings'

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

// Ajustes › Geral: tamanho, como o painel abre, foco e o que liga/desliga no dia a dia (o jeito do notch fica em Modo)
export function SettingsGeneral({ settings, onChange }: SettingsPageProps) {
  const canKeyOsd = useCan('keyOsd') // aviso próprio das teclas de volume (só no Windows com o gancho carregado)
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1.2fr_1.2fr] gap-3">
      <section className="card flex min-w-0 flex-col justify-between py-2.5">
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
          icon={<Bell size={15} />}
          label="Som do Claude"
          detail="Som do Windows quando o Claude termina, pede algo ou o foco acaba (mudo no Modo Jogo)."
          settingId="general.sound"
          on={settings.sound}
          onToggle={() => onChange({ ...settings, sound: !settings.sound })}
        />
        {canKeyOsd && (
          <DescribedOption
            icon={<Volume2 size={15} />}
            label="Aviso nas teclas de volume"
            detail="Volume e mudo mostram a barra do notch no lugar do aviso do Windows (voltam ao Windows no Modo Jogo, em tela cheia e com anti-cheat aberto)."
            settingId="general.keyOsd"
            on={settings.keyOsd}
            onToggle={() => onChange({ ...settings, keyOsd: !settings.keyOsd })}
          />
        )}
        <DescribedOption
          icon={<CalendarClock size={15} />}
          label="Avisar reuniões"
          detail="Aviso 10 e 2 min antes dos eventos com hora da agenda, com “Entrar na call” (nada no Modo Jogo)."
          settingId="general.meetings"
          on={settings.meetingAlerts}
          onToggle={() => onChange({ ...settings, meetingAlerts: !settings.meetingAlerts })}
        />
      </section>
    </div>
  )
}
