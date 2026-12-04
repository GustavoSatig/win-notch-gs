import { Bell, CalendarClock, ChevronLeft, Clock, Cpu, Eye, Gauge, Hourglass, ListOrdered, Maximize2, MousePointerClick, Music, PanelBottomClose, SendHorizontal, Smile, Timer, TimerReset } from 'lucide-react'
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
  { id: 'fixed', label: 'Fixo', detail: 'Fixo: o notch fica sempre visível.' },
  { id: 'dynamic', label: 'Dinâmico', detail: 'Dinâmico: com o Claude parado, sobra só o Neko pendurado no topo; pare o mouse nele para abrir.' },
]
const FOCUS: { id: `${FocusMinutes}`; label: string }[] = [
  { id: '25', label: '25 min' },
  { id: '50', label: '50 min' },
]
const CLOSED: { id: keyof ClosedItems; label: string; detail: string; icon: typeof Smile }[] = [
  { id: 'mascot', label: 'Neko', detail: 'Mascote com o humor do Claude: óculos, fone, mouse e sombras das sessões (Modo Jogo mostra o controle)', icon: Smile },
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

      <div className="grid min-h-0 flex-1 grid-cols-[1.2fr_1.2fr] gap-3">
        <section className="card flex min-w-0 flex-col justify-between py-2.5">
          <Field icon={<Maximize2 size={15} />} label="Tamanho">
            <Segmented options={SIZES} value={settings.size} onChange={(size) => onChange({ ...settings, size })} />
          </Field>
          <Field icon={<Eye size={15} />} label="Exibição">
            <Segmented options={DISPLAYS} value={settings.display} onChange={(d) => onChange({ ...settings, display: d })} />
          </Field>
          <Field icon={<TimerReset size={15} />} label="Foco">
            <Segmented options={FOCUS} value={`${settings.focusMinutes}`} onChange={(m) => onChange({ ...settings, focusMinutes: Number(m) as FocusMinutes })} />
          </Field>
          <OptionRow
            compact
            icon={<PanelBottomClose size={15} />}
            label="Esconder a barra do Windows"
            detail="Com o notch aberto, a barra de tarefas some e o espaço volta para os apps; fechou o notch, ela volta como era"
            on={settings.hideTaskbar}
            disabled={false}
            onToggle={() => onChange({ ...settings, hideTaskbar: !settings.hideTaskbar })}
          />
          <OptionRow
            compact
            icon={<Bell size={15} />}
            label="Som do Claude"
            detail="Som do Windows quando o Claude termina, pede algo ou o foco acaba (mudo no Modo Jogo)"
            on={settings.sound}
            disabled={false}
            onToggle={() => onChange({ ...settings, sound: !settings.sound })}
          />
          <OptionRow
            compact
            icon={<CalendarClock size={15} />}
            label="Avisar reuniões"
            detail="Aviso no notch 10 e 2 min antes dos eventos com hora da agenda, com “Entrar na call” (nada no Modo Jogo)"
            on={settings.meetingAlerts}
            disabled={false}
            onToggle={() => onChange({ ...settings, meetingAlerts: !settings.meetingAlerts })}
          />
          <p className="px-1.5 text-[10.5px] leading-snug text-white/35">{display.detail}</p>
        </section>

        <section className="card flex min-h-0 min-w-0 flex-col gap-1 py-2.5">
          <p className="px-1.5 text-[11.5px] font-semibold text-white/60">Notch fechado mostra</p>
          <div className="grid min-h-0 flex-1 grid-flow-col grid-cols-2 grid-rows-4 content-around gap-x-2">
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
          <p className="mt-1 px-1.5 text-[11.5px] font-semibold text-white/60">Claude</p>
          <OptionRow
            compact
            icon={<MousePointerClick size={15} />}
            label="Responder no Claude Desktop"
            detail="Pergunta do Claude Desktop: a opção escolhida no notch é clicada no app (desligado: só abre o app)"
            on={settings.desktopClick}
            disabled={false}
            onToggle={() => onChange({ ...settings, desktopClick: !settings.desktopClick })}
          />
          <OptionRow
            compact
            icon={<SendHorizontal size={15} />}
            label="Oferecer a fila quando a sessão termina"
            detail="O notch pergunta se roda o próximo item da sessão que terminou (Sim continua o Claude; Não ou sem resposta em 90 s, ela para e o item fica na fila)"
            on={settings.autoQueue}
            disabled={false}
            onToggle={() => onChange({ ...settings, autoQueue: !settings.autoQueue })}
          />
        </section>
      </div>
    </div>
  )
}

// Linha de ajuste: ícone e nome à esquerda, opções à direita (mesmo alinhamento das chaves)
function Field({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 px-1.5">
      <span className="grid size-[22px] shrink-0 place-items-center text-white/55">{icon}</span>
      <span className="w-[58px] shrink-0 truncate text-[12.5px] font-medium text-white/90">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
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
