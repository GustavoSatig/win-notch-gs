import { MonitorSmartphone } from 'lucide-react'
import { Switch } from './option-row'
import type { SettingsPageProps } from './settings-parts'

// Ajustes › Celular: "Notch inteiro no celular". Desligado por padrão; só vale com a ponte ligada. Liga o espelho: o celular abre o notch do PC
// (abas Agora e Controle) pelo Tailscale. Leva prompts, a fila de prompts, resumos e diffs das sessões do Claude ao celular pareado.
export function SettingsPhoneMirror({ settings, onChange, viewers }: SettingsPageProps & { viewers: number }) {
  const on = settings.phone.mirror
  const bridge = settings.phone.enabled
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={!bridge}
        data-setting="phone.mirror"
        onClick={() => onChange({ ...settings, phone: { ...settings.phone, mirror: !on } })}
        className="flex min-h-8 w-full shrink-0 items-center justify-between gap-2 rounded-full bg-white/[0.06] px-3.5 py-1 leading-tight text-[12px] font-semibold text-white/85 transition enabled:hover:bg-white/[0.12] enabled:active:scale-[0.98] disabled:opacity-40"
      >
        <span className="flex items-center gap-1.5">
          <MonitorSmartphone size={13} className={on && bridge ? 'text-sky-300' : 'text-white/50'} />
          Notch inteiro no celular
        </span>
        <Switch on={on} />
      </button>
      <p className="px-1 text-[10.5px] leading-snug text-white/45">
        {!bridge
          ? 'Ligue o celular acima para poder usar.'
          : on
            ? `${viewers > 0 ? `${viewers} celular${viewers > 1 ? 'es' : ''} com o notch aberto. ` : ''}Leva os prompts, a fila de prompts, resumos e diffs das sessões do Claude ao celular pareado, e deixa o celular mudar a aparência, o Neko e os módulos do notch (nunca os ajustes do Celular, do Teclado, do Dock nem a API). Neste PC, isso inclui as da empresa.`
            : 'O celular abre o notch do PC (Claude e mídia). Leva prompts, a fila de prompts, resumos e diffs das sessões do Claude ao celular pareado, e deixa o celular mudar a aparência, o Neko e os módulos do notch (nunca os ajustes do Celular, do Teclado, do Dock nem a API).'}
      </p>
    </div>
  )
}
