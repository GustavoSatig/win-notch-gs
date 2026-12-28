import { useEffect } from 'react'
import { Gamepad2, X } from 'lucide-react'
import type { GameAskCardState } from '../hooks/use-game-ask'
import { GAME_ASK_BUTTON, GAME_ASK_TITLE, gameAskLine, type GameAsk } from '../lib/game-ask'

interface GameAskCardProps {
  ask: GameAsk
  card: GameAskCardState
}

// "Vai jogar?" (460x76, 12 s, parado com o mouse em cima): a FACEIT veio para a frente com o Modo Jogo desligado. [Ligar Modo Jogo] e ×.
// Nunca liga sozinho; o texto avisa o que fecha. O mesmo tamanho e as mesmas peças do cartão do print (screenshot-card.tsx).
// A margem da esquerda deixa livre o canto de baixo, onde fica o chip "+2" dos avisos empilhados (ask-stack.tsx)
export function GameAskCard({ ask, card }: GameAskCardProps) {
  const { start, hover, dismiss } = card
  // Coberto por outro cartão ou fechado: o pointerleave não vem, então o mouse conta como fora
  useEffect(() => () => hover(false), [hover])
  return (
    <div className="flex h-full items-center gap-2 pr-3 pl-9" role="status" data-game-ask={ask.apps} onPointerEnter={() => hover(true)} onPointerLeave={() => hover(false)}>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.09] text-white/70">
        <Gamepad2 size={17} />
      </span>
      <div className="min-w-0 flex-1 pl-1">
        <p className="truncate text-[12.5px] font-semibold text-white">{GAME_ASK_TITLE}</p>
        <p className="truncate text-[11.5px] text-white/55" data-game-ask-line>
          {gameAskLine(ask.apps)}
        </p>
      </div>
      <button
        type="button"
        onClick={start}
        className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-sky-400/25 px-3 text-[12px] font-semibold text-sky-50 transition hover:bg-sky-400/35 active:scale-95"
      >
        {GAME_ASK_BUTTON}
      </button>
      <button type="button" title="Fechar" aria-label="Fechar" onClick={dismiss} className="grid size-7 shrink-0 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white">
        <X size={14} />
      </button>
    </div>
  )
}
