import { BellOff } from 'lucide-react'

// Cartão ao sair do silêncio: o que ficou retido no sino ("4 avisos no silêncio · NotchAPI terminou"), por 20 s. [Ver] abre os Avisos; clicar no resto dispensa
export function HeldPeek({ line, onSee, onClose }: { line: string; onSee: () => void; onClose: () => void }) {
  return (
    <div data-held className="flex h-full cursor-pointer items-center gap-3 pr-3 pl-4" onClick={onClose} title="Fechar">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sky-400/15 text-sky-200">
        <BellOff size={16} />
      </span>
      <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">{line}</p>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          onSee()
        }}
        className="flex h-8 shrink-0 items-center rounded-full bg-white/[0.1] px-3 text-[12px] font-semibold text-white/90 transition hover:bg-white/[0.18] active:scale-95"
      >
        Ver
      </button>
    </div>
  )
}
