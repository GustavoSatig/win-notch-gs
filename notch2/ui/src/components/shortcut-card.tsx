import { Power, Zap } from 'lucide-react'
import type { PhoneAppClose } from '../hooks/use-phone-app-close'
import type { ShortcutRun } from '../hooks/use-shortcut-run'

// Aviso de 3 s (440x54): "Atalho do celular: Modo trabalho" e quantos passos tem. Só informa; o atalho roda no host e some sozinho
// Também serve para "Celular pediu para fechar X" / "Celular fechou X de vez" (appClose): mesmo lugar, mesmo tamanho, 3 s
export function ShortcutCard({ run, appClose }: { run?: ShortcutRun | null; appClose?: PhoneAppClose | null }) {
  if (appClose) {
    return (
      <div className="flex h-full items-center gap-3 pr-4 pl-4" role="status" data-phone-app-close>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-amber-400/15 text-amber-300">
          <Power size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-white">
            {appClose.step === 'kill' ? `Celular fechou ${appClose.name} de vez` : `Celular pediu para fechar ${appClose.name}`}
          </p>
        </div>
      </div>
    )
  }
  if (!run) return null
  return (
    <div className="flex h-full items-center gap-3 pr-4 pl-4" role="status" data-shortcut-run>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-emerald-300">
        <Zap size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white">Atalho do celular: {run.name}</p>
        {run.total > 0 && <p className="truncate text-[11.5px] text-white/55">{run.total === 1 ? '1 passo' : `${run.total} passos`}</p>}
      </div>
    </div>
  )
}
