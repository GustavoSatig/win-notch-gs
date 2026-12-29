import { useEffect } from 'react'
import { Check, ChevronDown, Shuffle, Terminal, X } from 'lucide-react'
import { ANY_SESSION_LABEL, type QueueTarget } from '../lib/queue'
import { onSurfaceEvent } from '../lib/surface-docs'


// Chip discreto com o destino; clicar abre a lista de sessões
export function TargetChip({ label, any, onClick, title }: { label: string; any: boolean; onClick: () => void; title: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className={`flex h-5 max-w-[170px] min-w-0 items-center gap-1 rounded-full px-1.5 text-[10.5px] font-medium transition hover:bg-white/10 ${
        any ? 'text-white/40 hover:text-white/75' : 'bg-sky-400/10 text-sky-200/85 hover:text-sky-100'
      }`}
    >
      {any ? <Shuffle size={11} className="shrink-0" /> : <Terminal size={11} className="shrink-0" />}
      <span className="truncate">{label}</span>
      <ChevronDown size={11} className="shrink-0 opacity-60" />
    </button>
  )
}

interface TargetMenuProps {
  targets: QueueTarget[]
  value: string
  /** texto do item (para saber de qual se está mudando o destino) */
  subject?: string
  onPick: (session: string) => void
  onClose: () => void
}

// Lista de destinos por cima do cartão (o cartão precisa ser relative). Esc ou X fecha sem mudar
export function TargetMenu({ targets, value, subject, onPick, onClose }: TargetMenuProps) {
  // Esc fecha só a lista (antes do Esc que fecha o notch)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      onClose()
    }
    return onSurfaceEvent('keydown', onKey, true)
  }, [onClose])

  const options = [{ id: '', label: ANY_SESSION_LABEL, project: 'Copiar e ir quando terminar', working: false }, ...targets]

  return (
    <div className="absolute inset-0 z-10 flex flex-col rounded-[18px] bg-[color:var(--bg-mid,#121219)] px-2 py-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]" onClick={(event) => event.stopPropagation()}>
      <div className="mb-1 flex items-center gap-2 px-1.5">
        <p className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-white/60">
          Mandar para{subject ? <span className="font-normal text-white/35"> · {subject}</span> : null}
        </p>
        <button type="button" title="Fechar (Esc)" onClick={onClose} className="grid size-6 shrink-0 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white">
          <X size={13} />
        </button>
      </div>
      <ul className="notch-scroll -mr-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
        {options.map((o) => (
          <li key={o.id || 'any'}>
            <button
              type="button"
              onClick={() => onPick(o.id)}
              className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/[0.07] ${o.id === value ? 'bg-white/[0.06]' : ''}`}
            >
              <span className="grid size-5 shrink-0 place-items-center text-white/45">
                {o.id ? <span className={`size-2 rounded-full ${o.working ? 'bg-sky-400' : 'bg-white/25'}`} title={o.working ? 'Trabalhando' : 'Parada'} /> : <Shuffle size={13} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium text-white/90">{o.label}</span>
                <span className="block truncate text-[10.5px] text-white/40">{o.project}</span>
              </span>
              {o.id === value && <Check size={14} className="shrink-0 text-emerald-300" />}
            </button>
          </li>
        ))}
        {targets.length === 0 && <li className="px-2 py-2 text-[11px] leading-snug text-white/35">Nenhuma sessão do Claude Code aberta agora.</li>}
      </ul>
    </div>
  )
}
