import type { MouseEvent } from 'react'
import { Check, ListOrdered, X } from 'lucide-react'
import type { PermissionRequest } from '../lib/claude'

// Sim / Não da pergunta "Rodar o próximo da fila agora?" (o hook espera até 90 s; sem resposta = Não)
export function QueueAskActions({ onAnswer, size = 'md' }: { onAnswer: (yes: boolean) => void; size?: 'sm' | 'md' }) {
  const pad = size === 'sm' ? 'h-7 px-3 text-[12px]' : 'h-8 px-3.5 text-[12.5px]'
  const click = (yes: boolean) => (event: MouseEvent) => {
    event.stopPropagation()
    onAnswer(yes)
  }
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={click(true)}
        className={`${pad} flex items-center gap-1.5 rounded-full bg-emerald-400 font-semibold text-emerald-950 transition hover:bg-emerald-300 active:scale-95`}
      >
        <Check size={14} strokeWidth={2.6} />
        Sim
      </button>
      <button
        type="button"
        onClick={click(false)}
        title="A sessão para e o item continua na fila"
        className={`${pad} flex items-center gap-1.5 rounded-full bg-white/[0.08] font-semibold text-white/80 transition hover:bg-white/[0.14] active:scale-95`}
      >
        <X size={14} strokeWidth={2.6} />
        Não
      </button>
    </div>
  )
}

// Aviso no notch fechado: "<sessão> terminou. Rodar o próximo da fila agora?" com o texto do item
// discreet (em chamada): sem o texto do item da fila
export function QueueAskPeek({ request, onAnswer, onOpen, discreet = false }: { request: PermissionRequest; onAnswer: (yes: boolean) => void; onOpen: () => void; discreet?: boolean }) {
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-3 pl-4" onClick={onOpen}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sky-400/15 text-sky-300">
        <ListOrdered size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12px] text-white/55">
          <span className="font-semibold text-white">{discreet ? request.project : request.topic || request.project}</span> <span className="text-emerald-300">terminou.</span>
          {!discreet && ` ${request.title}`}
        </p>
        {discreet ? (
          <p className="truncate text-[12.5px] text-white/95" data-discreet="queue">
            Rodar o próximo da fila agora?
          </p>
        ) : (
          <p className="truncate text-[12.5px] text-white/95" title={request.target}>
            {request.target}
          </p>
        )}
      </div>
      <QueueAskActions onAnswer={onAnswer} />
    </div>
  )
}
