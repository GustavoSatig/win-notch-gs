import { Bell, ChevronLeft, Clock, Cpu, Gauge, Hourglass, ListOrdered, Music, Smile, Timer } from 'lucide-react'
import type { ReactNode } from 'react'
import { OptionRow } from './option-row'
import type { ClosedItems, FocusMinutes, NotchDisplay, NotchSettings, NotchSize } from '../lib/settings'

interface SettingsViewProps {
  settings: NotchSettings
  onChange: (next: NotchSettings) => void
  onBack: () => void
}

const SIZES: { id: NotchSize; label: string }[] = [
  { id: 'P', label: 'Pequeno' },
  { id: 'M', label: 'Médio' },
  { id: 'G', label: 'Grande' },
]
const DISPLAYS: { id: NotchDisplay; label: string; detail: string }[] = [
  { id: 'fixed', label: 'Fixo', detail: 'Sempre visível.' },
  { id: 'dynamic', label: 'Dinâmico', detail: 'Tracinho com o Claude parado; volta ao passar o mouse (só no topo).' },
]
const FOCUS: { id: `${FocusMinutes}`; label: string }[] = [
  { id: '25', label: '25 min' },
  { id: '50', label: '50 min' },
]
const CLOSED: { id: keyof ClosedItems; label: string; detail: string; icon: typeof Smile }[] = [
  { id: 'mascot', label: 'Mascote', detail: 'Humor do Claude (Modo Jogo mostra o controle)', icon: Smile },
  { id: 'time', label: 'Hora', detail: 'Relógio', icon: Clock },
  { id: 'seconds', label: 'Segundos', detail: 'Mostra 14:48:07 em vez de 14:48', icon: Timer },
  { id: 'media', label: 'Música', detail: 'Capa do que está tocando', icon: Music },
  { id: 'limit', label: 'Limite', detail: 'Ampulheta quando o limite do Claude acaba', icon: Hourglass },
  { id: 'system', label: 'CPU e RAM', detail: 'Uso atual, atualizado a cada 3 s', icon: Cpu },
  { id: 'queue', label: 'Fila', detail: 'Quantos prompts tem na fila', icon: ListOrdered },
  { id: 'fps', label: 'FPS', detail: 'FPS ao vivo no Modo Jogo com o jogo em janela (em tela cheia: resumo ao sair)', icon: Gauge },
]

// Tela de Ajustes do notch (aberta pelo menu do botão direito); cada mudança salva na hora
export function SettingsView({ settings, onChange, onBack }: SettingsViewProps) {
  const toggleClosed = (id: keyof ClosedItems) => onChange({ ...settings, closed: { ...settings.closed, [id]: !settings.closed[id] } })
  const display = DISPLAYS.find((d) => d.id === settings.display) ?? DISPLAYS[0]

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Ajustes
        </button>
        <span className="text-[11.5px] text-white/40">salvo na hora</span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.3fr] gap-3">
        <section className="card flex min-w-0 flex-col gap-2 py-2.5">
          <Field label="Tamanho">
            <Segmented options={SIZES} value={settings.size} onChange={(size) => onChange({ ...settings, size })} />
          </Field>
          <Field label="Exibição" hint={display.detail}>
            <Segmented options={DISPLAYS} value={settings.display} onChange={(d) => onChange({ ...settings, display: d })} />
          </Field>
          <Field label="Timer de foco">
            <Segmented options={FOCUS} value={`${settings.focusMinutes}`} onChange={(m) => onChange({ ...settings, focusMinutes: Number(m) as FocusMinutes })} />
          </Field>
          <OptionRow
            compact
            icon={<Bell size={15} />}
            label="Som do Claude"
            detail="Som do Windows quando o Claude termina, pede algo ou o foco acaba (mudo no Modo Jogo)"
            on={settings.sound}
            disabled={false}
            onToggle={() => onChange({ ...settings, sound: !settings.sound })}
          />
        </section>

        <section className="card flex min-h-0 min-w-0 flex-col py-2.5">
          <p className="mb-0.5 px-1 text-[11.5px] font-semibold text-white/60">Notch fechado mostra</p>
          <div className="grid min-h-0 flex-1 grid-flow-col grid-cols-2 grid-rows-4 content-start gap-x-2">
            {CLOSED.map(({ id, label, detail, icon: Icon }) => (
              <OptionRow
                key={id}
                compact
                icon={<Icon size={15} />}
                label={label}
                detail={detail}
                on={settings.closed[id]}
                disabled={id === 'seconds' && !settings.closed.time}
                onToggle={() => toggleClosed(id)}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 truncate px-1 text-[11.5px] font-semibold text-white/60" title={hint}>
        {label}
        {hint && <span className="ml-1.5 font-normal text-white/35">{hint}</span>}
      </p>
      {children}
    </div>
  )
}

function Segmented<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="flex gap-1 rounded-full bg-white/[0.05] p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`h-6.5 flex-1 rounded-full text-[12px] font-semibold transition ${
            value === o.id ? 'bg-white/[0.16] text-white' : 'text-white/45 hover:text-white/80'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
