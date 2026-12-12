import { Eye } from 'lucide-react'
import { Switch } from './option-row'
import type { SettingsPageProps } from './settings-parts'

// Ajustes › Celular: "Deixar o celular ver a tela". Desligado por padrão; só vale com a ponte ligada. O que o celular vê, e por quanto tempo, aparece no
// notch (chip vermelho "Tela vista") e pode ser cortado pelo [Parar] de lá ou desligando este ajuste
export function SettingsPhoneScreen({ settings, onChange }: SettingsPageProps) {
  const on = settings.phone.screen
  const bridge = settings.phone.enabled
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={!bridge}
        data-setting="phone.screen"
        onClick={() => onChange({ ...settings, phone: { ...settings.phone, screen: !on } })}
        className="flex h-8 w-full items-center justify-between gap-2 rounded-full bg-white/[0.06] px-3.5 text-[12px] font-semibold text-white/85 transition enabled:hover:bg-white/[0.12] enabled:active:scale-[0.98] disabled:opacity-40"
      >
        <span className="flex items-center gap-1.5">
          <Eye size={13} className={on && bridge ? 'text-rose-300' : 'text-white/50'} />
          Deixar o celular ver a tela
        </span>
        <Switch on={on} />
      </button>
      <p className="px-1 text-[10.5px] leading-snug text-white/45">
        {bridge
          ? 'Um quadro por consulta, só enquanto você abrir "Ver a tela" no celular (até 5 min). Nada é gravado e o notch avisa. Fora no Modo Jogo.'
          : 'Ligue o celular acima para poder usar.'}
      </p>
    </div>
  )
}
