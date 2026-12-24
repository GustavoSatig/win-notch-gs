import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { moreTitle, showsCounter, showsMore, type CardStack } from '../lib/card-stack'

// Avisos empilhados: o contador "1 de 3" com as setas (vários pedidos do Claude) e o chip "+2" (avisos de outro tipo esperando).
// Fica no canto de baixo à esquerda do cartão, embaixo do mascote: é a única faixa que nenhum cartão usa. Clicar aqui não abre o painel nem arrasta o notch

interface AskStackBadgeProps {
  stack: CardStack
  /** -1 = pedido anterior, 1 = seguinte */
  onStep: (dir: -1 | 1) => void
}

export function AskStackBadge({ stack, onStep }: AskStackBadgeProps) {
  const counter = showsCounter(stack)
  const more = showsMore(stack)
  if (!counter && !more) return null
  const arrow = 'flex h-[14px] w-[14px] items-center justify-center rounded-full text-white/70 transition hover:bg-white/15 hover:text-white active:scale-90'
  return (
    <div className="absolute bottom-[3px] left-1.5 z-10 flex h-[14px] items-center gap-1 text-[9.5px] leading-none text-white/65" data-stack-badge onClick={(event) => event.stopPropagation()}>
      {counter && (
        <span className="flex items-center" data-stack-counter>
          <button type="button" className={arrow} aria-label="Pedido anterior" data-stack-prev onClick={() => onStep(-1)}>
            <ChevronLeft size={10} strokeWidth={2.5} />
          </button>
          <span className="px-0.5 tabular-nums" data-stack-position>
            {stack.index + 1} de {stack.asks}
          </span>
          <button type="button" className={arrow} aria-label="Próximo pedido" data-stack-next onClick={() => onStep(1)}>
            <ChevronRight size={10} strokeWidth={2.5} />
          </button>
        </span>
      )}
      {more && (
        <span className="rounded-full bg-white/[0.08] px-1.5 py-[2px] font-semibold tabular-nums" title={moreTitle(stack.others)} data-stack-more>
          +{stack.others.length}
        </span>
      )}
    </div>
  )
}

/** Conteúdo do cartão de pedido: o pedido novo sobe em 0,16 s (some no nível econômico, pelo CSS) quando o de cima é respondido ou trocado */
export function AskRise({ askId, children }: { askId: string; children: ReactNode }) {
  return (
    <div key={askId} className="ask-rise relative h-full">
      {children}
    </div>
  )
}

/** O cartão com o que o empilhamento põe nele: o pedido que sobe (só pedidos do Claude) e o contador e o chip por cima */
export function StackedCard({ node, askId, stack, onStep }: { node: ReactNode; askId: string | undefined; stack: CardStack; onStep: (dir: -1 | 1) => void }) {
  return (
    <>
      {askId ? <AskRise askId={askId}>{node}</AskRise> : node}
      <AskStackBadge stack={stack} onStep={onStep} />
    </>
  )
}
