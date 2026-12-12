import { Hand } from 'lucide-react'
import { Switch } from './option-row'
import type { SettingsPageProps } from './settings-parts'

// Ajustes › Celular: "Usar o celular como touchpad e teclado" (sem ver a tela). Desligado por padrão e só vale com a ponte ligada. O notch mostra o chip
// "Controle pelo celular" enquanto durar (até 10 min) e o [Parar] de lá, mexer no mouse do PC ou desligar este botão cortam na hora
const ROW =
  'flex min-h-8 w-full shrink-0 items-center justify-between gap-2 rounded-full bg-white/[0.06] px-3.5 py-1 text-[12px] font-semibold leading-tight text-white/85 transition enabled:hover:bg-white/[0.12] enabled:active:scale-[0.98] disabled:opacity-40'

export function SettingsPhoneTouchpad({ settings, onChange }: SettingsPageProps) {
  const on = settings.phone.touchpad
  const bridge = settings.phone.enabled
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={!bridge}
        data-setting="phone.touchpad"
        onClick={() => onChange({ ...settings, phone: { ...settings.phone, touchpad: !on } })}
        className={ROW}
      >
        <span className="flex items-center gap-1.5">
          <Hand size={13} className={`shrink-0 ${on && bridge ? 'text-rose-300' : 'text-white/50'}`} />
          Usar o celular como touchpad e teclado
        </span>
        <Switch on={on} />
      </button>
      <p className="px-1 text-[10.5px] leading-snug text-white/45">
        {bridge
          ? 'Mexe o mouse, clica, rola e digita no PC sem mostrar a tela (até 10 min por vez). Mexer no mouse ou no teclado do PC corta na hora. Não funciona no Modo Jogo nem com anti-cheat aberto; tela cheia vale.'
          : 'Ligue o celular acima para poder usar.'}
      </p>
    </div>
  )
}
