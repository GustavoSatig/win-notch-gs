import { useEffect, useMemo, type ComponentProps } from 'react'
import { ChevronLeft } from 'lucide-react'
import { AgentsTab } from './agents-tab'
import { SessionStrip } from './session-strip'
import { sessionOverview } from '../lib/session-overview'
import type { PermissionRequest } from '../lib/claude'
import { activeElementAny, isElement, onSurfaceEvent } from '../lib/surface-docs'

type AgentsViewProps = ComponentProps<typeof AgentsTab> & {
  /** volta para o cartão do Claude (‹ e Esc) */
  onBack: () => void
  /** pedidos abertos (a sessão com pedido "precisa de você") */
  requests: PermissionRequest[]
}

// Foco num campo de texto: o campo cuida do Esc
const isEditable = (el: Element | null) => isElement(el) && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

// Tela "Agentes" dentro da aba Agora (como a Agenda): ‹ no topo e a lista dos subagentes por sessão.
// Esc volta para a Agora, antes do Esc que fecha o notch (captura + stopImmediatePropagation, como o PanelSheet)
export function AgentsView({ onBack, requests, ...tab }: AgentsViewProps) {
  const overview = useMemo(() => sessionOverview(tab.sessions, requests, tab.groups), [tab.sessions, requests, tab.groups])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isEditable(activeElementAny())) return
      event.stopImmediatePropagation()
      onBack()
    }
    return onSurfaceEvent('keydown', onKey, true)
  }, [onBack])

  return (
    <div data-part="agents-view" className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          title="Voltar para a Agora (Esc)"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
        >
          <ChevronLeft size={15} />
          Agentes
        </button>
      </div>
      <AgentsTab {...tab} lead={<SessionStrip overview={overview} onFocus={tab.onFocus} />} />
    </div>
  )
}
