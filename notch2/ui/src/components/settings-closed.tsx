import { useContext } from 'react'
import { BatteryMedium, Clock, Cpu, Gauge, Hourglass, ListOrdered, Minus, Music, Smile, Timer, Workflow } from 'lucide-react'
import { OptionRow } from './option-row'
import { SettingsTabs, type SettingsPageProps } from './settings-parts'
import { useCan } from '../hooks/use-capabilities'
import { ModulesContext } from '../hooks/use-modules'
import type { SettingsPage } from '../lib/settings-pages'
import type { ClosedItems } from '../lib/settings'

const CLOSED: { id: keyof ClosedItems; label: string; detail: string; icon: typeof Smile }[] = [
  { id: 'mascot', label: 'Neko', detail: 'Mascote com o humor do Claude: óculos, fone, mouse e sombras das sessões (Modo Jogo mostra o controle)', icon: Smile },
  { id: 'time', label: 'Hora', detail: 'Relógio', icon: Clock },
  { id: 'seconds', label: 'Segundos', detail: 'Mostra 14:48:07 em vez de 14:48', icon: Timer },
  { id: 'media', label: 'Música', detail: 'Capa do que está tocando', icon: Music },
  { id: 'limit', label: 'Limite', detail: 'Ampulheta e a hora da volta quando o limite do Claude acaba, no chip de Uso da IA', icon: Hourglass },
  { id: 'system', label: 'CPU e RAM', detail: 'Uso atual, atualizado a cada 3 s', icon: Cpu },
  { id: 'battery', label: 'Bateria', detail: 'Porcentagem só fora da tomada, vermelha com 20% ou menos (no dock vale só com os ícones de status desligados)', icon: BatteryMedium },
  { id: 'queue', label: 'Fila', detail: 'Quantos prompts tem na fila', icon: ListOrdered },
  { id: 'fps', label: 'FPS', detail: 'FPS ao vivo no Modo Jogo com o jogo em janela (em tela cheia: resumo ao sair)', icon: Gauge },
  { id: 'usage', label: 'Uso da IA', detail: 'Barrinhas com o % usado das janelas de 5 h e da semana', icon: Gauge },
  { id: 'agents', label: 'Agentes', detail: 'Uma bolinha por subagente do Claude rodando', icon: Workflow },
]

// Ajustes › Aparência › Indicadores: o que a faixa do Modo Notch e o dock mostram
export function SettingsClosed({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const modules = useContext(ModulesContext)
  const canFps = useCan('fps') // sem permissão para os eventos do Windows não há FPS
  // itens que dependem de um módulo desligado ou de uma capacidade ausente: aparecem desligados e travados
  const unavailable: Partial<Record<keyof ClosedItems, boolean>> = { fps: !canFps, media: !modules.media, queue: !modules.queue, usage: !modules.usage, agents: !modules.agents }
  const toggle = (id: keyof ClosedItems) => onChange({ ...settings, closed: { ...settings.closed, [id]: !settings.closed[id] } })

  return (
    <section className="card flex min-h-0 min-w-0 flex-1 flex-col gap-1 py-2.5">
      <div className="flex shrink-0 items-center gap-2 px-1.5">
        <SettingsTabs page="closed" onNavigate={onNavigate} />
        <p className="min-w-0 truncate text-[11.5px] font-semibold text-white/60">o que a faixa e o dock mostram</p>
      </div>
      <div className="grid min-h-min flex-1 grid-flow-col grid-cols-2 grid-rows-6 content-around gap-x-3">
        {CLOSED.map(({ id, label, detail, icon: Icon }) => (
          <OptionRow
            key={id}
            compact
            icon={<Icon size={15} />}
            label={label}
            detail={detail}
            settingId={`closed.${id}`}
            on={settings.closed[id] && !unavailable[id]}
            disabled={Boolean(unavailable[id]) || (id === 'seconds' && !settings.closed.time)}
            onToggle={() => toggle(id)}
          />
        ))}
        {/* Modo fino: não é um item da faixa (vale para os dois modos), mas o lugar dele é aqui, no fim da grade; linha só com o título, a explicação fica na dica (o cartão rola se faltar altura) */}
        <OptionRow
          compact
          icon={<Minus size={15} />}
          label="Modo fino"
          detail="Só uma linha no topo (no Modo Dock, só o Neko sentado). Os avisos de baixa prioridade somem; com o celular, o aviso de que o Claude terminou vai para ele"
          settingId="closed.thin"
          on={settings.thin}
          disabled={false}
          onToggle={() => onChange({ ...settings, thin: !settings.thin })}
        />
      </div>
      <p className="px-1.5 text-[11px] leading-snug text-white/50">No dock o Neko fica sempre: é o botão do painel. Data, ícones de status e da bandeja ficam em Dock.</p>
    </section>
  )
}
