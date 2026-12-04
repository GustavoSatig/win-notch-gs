import { Power, RotateCw, type LucideIcon } from 'lucide-react'
import { send } from '../lib/bridge'
import type { SettingId } from '../lib/settings-pages'

function Action({ id, icon: Icon, label, detail, onClick, danger = false }: { id: SettingId; icon: LucideIcon; label: string; detail: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      data-setting={id}
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left transition hover:bg-white/[0.05] active:scale-[0.99]"
    >
      <span className={`grid size-[22px] shrink-0 place-items-center ${danger ? 'text-rose-300' : 'text-white/55'}`}>
        <Icon size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[12.5px] font-medium ${danger ? 'text-rose-300' : 'text-white/90'}`}>{label}</span>
        <span className="block truncate text-[10.5px] text-white/40">{detail}</span>
      </span>
    </button>
  )
}

// Ajustes › Sobre: manutenção do notch (recarregar a interface e fechar). Versão e atualização entram depois
export function SettingsAbout() {
  return (
    <section className="card flex min-h-0 min-w-0 flex-1 flex-col gap-1 py-2.5">
      <p className="px-1.5 text-[11.5px] font-semibold text-white/60">Notch 2.0</p>
      <Action id="about.reload" icon={RotateCw} label="Recarregar interface" detail="Recarrega a tela do notch sem fechar o programa" onClick={() => window.location.reload()} />
      <Action id="about.quit" icon={Power} label="Fechar notch" detail="Encerra o notch (devolve a barra do Windows, se estava escondida)" onClick={() => send({ type: 'quit' })} danger />
    </section>
  )
}
