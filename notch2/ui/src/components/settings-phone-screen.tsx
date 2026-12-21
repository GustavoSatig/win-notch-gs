import { Eye, MousePointer2, Timer } from 'lucide-react'
import { Switch } from './option-row'
import type { SettingsPageProps } from './settings-parts'

// Ajustes › Celular: "Deixar o celular ver a tela" e "Deixar o celular controlar a tela". Os dois desligados por padrão; ver só vale com a ponte ligada e
// controlar só vale com ver ligado. O que o celular vê (ou controla), e por quanto tempo, aparece no notch (chip vermelho "Tela vista" / "Tela controlada") e
// pode ser cortado pelo [Parar] de lá, desligando o ajuste, apertando Esc ou mexendo no mouse do PC. Um não zera o outro: cada botão grava o objeto inteiro
const ROW =
  'flex min-h-8 w-full shrink-0 items-center justify-between gap-2 rounded-full bg-white/[0.06] px-3.5 py-1 text-[12px] font-semibold leading-tight text-white/85 transition enabled:hover:bg-white/[0.12] enabled:active:scale-[0.98] disabled:opacity-40'

export function SettingsPhoneScreen({ settings, onChange }: SettingsPageProps) {
  const on = settings.phone.screen
  const control = settings.phone.control
  const minutes = settings.phone.screenMinutes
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
        className={ROW}
      >
        <span className="flex items-center gap-1.5">
          <Eye size={13} className={`shrink-0 ${on && bridge ? 'text-rose-300' : 'text-white/50'}`} />
          Deixar o celular ver a tela
        </span>
        <Switch on={on} />
      </button>
      <p className="px-1 text-[10.5px] leading-snug text-white/45">
        {bridge
          ? 'Um quadro por consulta, só enquanto você abrir "Ver a tela" no celular (5, 15 ou 30 min por sessão). Nada é gravado e o notch avisa. Fora no Modo Jogo.'
          : 'Ligue o celular acima para poder usar.'}
      </p>
      <button
        type="button"
        role="switch"
        aria-checked={control}
        disabled={!bridge || !on}
        data-setting="phone.control"
        onClick={() => onChange({ ...settings, phone: { ...settings.phone, control: !control } })}
        className={ROW}
      >
        <span className="flex items-center gap-1.5">
          <MousePointer2 size={13} className={`shrink-0 ${control && on && bridge ? 'text-rose-300' : 'text-white/50'}`} />
          Deixar o celular controlar a tela
        </span>
        <Switch on={control} />
      </button>
      <p className="px-1 text-[10.5px] leading-snug text-white/45">
        {bridge && on
          ? 'Com "Controlar" ligado no celular, ele clica, rola e digita no PC (pela duração da sessão) e o notch mostra "Tela controlada". Esc ou mexer no mouse do PC cortam na hora. Não funciona no Modo Jogo, em tela cheia nem com anti-cheat aberto.'
          : 'Precisa de "Deixar o celular ver a tela" ligado.'}
      </p>
      <div className="flex min-h-8 w-full shrink-0 items-center justify-between gap-2 rounded-full bg-white/[0.06] px-3.5 py-1 text-[12px] font-semibold leading-tight text-white/85" data-setting="phone.screenMinutes">
        <span className="flex items-center gap-1.5">
          <Timer size={13} className={`shrink-0 ${on && bridge ? 'text-rose-300' : 'text-white/50'}`} />
          Cada sessão dura
        </span>
        <span role="group" aria-label="Cada sessão da tela dura" className="flex gap-1">
          {([5, 15, 30] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={minutes === m}
              disabled={!bridge || !on}
              onClick={() => onChange({ ...settings, phone: { ...settings.phone, screenMinutes: m } })}
              className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold transition focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none disabled:opacity-40 ${
                minutes === m ? 'bg-white/[0.14] text-white ring-1 ring-emerald-400/70' : 'bg-white/[0.04] text-white/60 enabled:hover:bg-white/[0.08]'
              }`}
            >
              {m} min
            </button>
          ))}
        </span>
      </div>
      <p className="px-1 text-[10.5px] leading-snug text-white/45">30 s antes do fim o celular oferece "Continuar", que renova sem fechar a imagem; o aviso volta ao notch. Mais tempo é mais tela exposta: o padrão é 5 min.</p>
    </div>
  )
}
