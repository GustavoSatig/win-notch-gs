import { Power } from 'lucide-react'
import { MODULES } from '../lib/modules'
import type { ModuleId } from '../lib/settings'

// Lugar de um card (Agora) cujo módulo está desligado: diz isso e leva a Ajustes › Módulos
export function ModuleOffCard({ module, onOpenSettings }: { module: ModuleId; onOpenSettings: () => void }) {
  const info = MODULES.find((m) => m.id === module)
  const Icon = info?.icon ?? Power
  return (
    <button
      type="button"
      onClick={onOpenSettings}
      title="Ajustes › Módulos"
      className="card flex min-h-0 min-w-0 flex-col items-center justify-center gap-1 text-center transition hover:bg-white/[0.06] focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
    >
      <Icon size={18} className="text-white/35" />
      <p className="text-[12.5px] font-semibold text-white/70">Módulo {info?.label ?? ''} desligado</p>
      <p className="text-[11px] text-white/50">Ligue em Ajustes › Módulos</p>
    </button>
  )
}
