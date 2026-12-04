import { Bell, CalendarClock, Eye, Maximize2, MousePointer2, PanelBottomClose, TimerReset } from 'lucide-react'
import { DescribedOption, Field, Segmented, type SettingsPageProps } from './settings-parts'
import type { FocusMinutes, NotchDisplay, NotchSize, OpenPanelMode } from '../lib/settings'

const SIZES: { id: NotchSize; label: string }[] = [
  { id: 'P', label: 'Pequeno' },
  { id: 'M', label: 'Médio' },
  { id: 'G', label: 'Grande' },
]
const DISPLAYS: { id: NotchDisplay; label: string; detail: string }[] = [
  { id: 'fixed', label: 'Fixo', detail: 'Fixo: o notch fica sempre visível.' },
  { id: 'dynamic', label: 'Dinâmico', detail: 'Dinâmico: com o Claude parado, sobra só o Neko pendurado no topo; pare o mouse nele para abrir.' },
]
const OPEN_PANEL: { id: OpenPanelMode; label: string; detail: string }[] = [
  { id: 'hover', label: 'Passar', detail: 'Painel: abre ao parar o mouse no notch.' },
  { id: 'click', label: 'Clicar', detail: 'Painel: só abre com um clique no notch (passar o mouse não abre).' },
]
const FOCUS: { id: `${FocusMinutes}`; label: string }[] = [
  { id: '25', label: '25 min' },
  { id: '50', label: '50 min' },
]

// Ajustes › Geral: tamanho, exibição, foco e o que liga/desliga no dia a dia
export function SettingsGeneral({ settings, onChange }: SettingsPageProps) {
  const display = DISPLAYS.find((d) => d.id === settings.display) ?? DISPLAYS[0]
  const openPanel = OPEN_PANEL.find((o) => o.id === settings.openPanel) ?? OPEN_PANEL[0]

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1.2fr_1.2fr] gap-3">
      <section className="card flex min-w-0 flex-col justify-between py-2.5">
        <Field icon={<Maximize2 size={15} />} label="Tamanho" settingId="general.size">
          <Segmented options={SIZES} value={settings.size} onChange={(size) => onChange({ ...settings, size })} />
        </Field>
        <Field icon={<Eye size={15} />} label="Exibição" settingId="general.display">
          <Segmented options={DISPLAYS} value={settings.display} onChange={(d) => onChange({ ...settings, display: d })} />
        </Field>
        <Field icon={<MousePointer2 size={15} />} label="Painel" settingId="general.openPanel">
          <Segmented options={OPEN_PANEL} value={settings.openPanel} onChange={(openPanel) => onChange({ ...settings, openPanel })} />
        </Field>
        <Field icon={<TimerReset size={15} />} label="Foco" settingId="general.focus">
          <Segmented options={FOCUS} value={`${settings.focusMinutes}`} onChange={(m) => onChange({ ...settings, focusMinutes: Number(m) as FocusMinutes })} />
        </Field>
        <p className="px-1.5 text-[10.5px] leading-snug text-white/35">
          {display.detail} {openPanel.detail}
        </p>
      </section>

      <section className="card flex min-h-0 min-w-0 flex-col justify-between py-2.5">
        <DescribedOption
          icon={<PanelBottomClose size={15} />}
          label="Esconder a barra do Windows"
          detail="Com o notch aberto, a barra some e o espaço volta para os apps; ao fechar, ela volta."
          settingId="bar.hideTaskbar"
          on={settings.hideTaskbar}
          onToggle={() => onChange({ ...settings, hideTaskbar: !settings.hideTaskbar })}
        />
        <DescribedOption
          icon={<Bell size={15} />}
          label="Som do Claude"
          detail="Som do Windows quando o Claude termina, pede algo ou o foco acaba (mudo no Modo Jogo)."
          settingId="general.sound"
          on={settings.sound}
          onToggle={() => onChange({ ...settings, sound: !settings.sound })}
        />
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
