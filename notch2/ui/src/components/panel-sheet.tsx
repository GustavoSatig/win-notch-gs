import { useEffect, type ReactNode } from 'react'
import { ChevronLeft, X } from 'lucide-react'

interface PanelSheetProps {
  title: string
  subtitle?: string
  /** fecha a folha (X e Esc) */
  onClose: () => void
  /** passo anterior (Voltar e Esc); sem ele, o Esc fecha a folha */
  onBack?: () => void
  children: ReactNode
  /** texto fixo embaixo */
  footer?: ReactNode
  /** de onde a folha veio (ex.: "Ajustes › Dock"), pequeno acima do título */
  trail?: string
  /** nome da página de origem, para o Voltar da raiz (ex.: "Dock") */
  backTo?: string
}

// Folha por cima da página (o pai precisa ser relative): cabeçalho com Voltar, título e X, corpo que rola e rodapé.
// Esc volta (com onBack) ou fecha, antes do Esc que fecha o notch (captura + stopImmediatePropagation, como o TargetMenu)
export function PanelSheet({ title, subtitle, onClose, onBack, children, footer, trail, backTo }: PanelSheetProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      ;(onBack ?? onClose)()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onBack, onClose])

  return (
    <div
      data-panel-sheet
      className="absolute inset-0 z-20 flex flex-col rounded-2xl bg-[color:var(--bg-mid,#0d0d12)] px-3 py-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mb-1.5 flex shrink-0 items-center gap-1.5">
        {/* na raiz o ‹ fecha a folha (e o X não aparece); no passo interno o ‹ volta e o X fecha tudo */}
        <button
          type="button"
          title="Voltar (Esc)"
          aria-label={onBack ? 'Voltar' : backTo ? `Voltar para ${backTo}` : 'Voltar'}
          onClick={onBack ?? onClose}
          className="grid size-6 shrink-0 place-items-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
        >
          <ChevronLeft size={15} />
        </button>
        <div className="min-w-0 flex-1">
          {trail && <p className="truncate text-[10px] text-white/40">{trail}</p>}
          <p className="truncate text-[12.5px] font-semibold text-white/85">{title}</p>
          {subtitle && <p className="truncate text-[10.5px] text-white/45">{subtitle}</p>}
        </div>
        {onBack && (
          <button
            type="button"
            title="Fechar"
            aria-label="Fechar"
            onClick={onClose}
            className="grid size-6 shrink-0 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"
          >
            <X size={13} />
          </button>
        )}
      </div>
      <div className="notch-scroll -mr-1 min-h-0 flex-1 overflow-y-auto pr-1">{children}</div>
      {footer && <div className="mt-1.5 shrink-0 text-[10.5px] leading-snug text-white/40">{footer}</div>}
    </div>
  )
}
