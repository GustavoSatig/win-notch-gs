import { Check, Undo2 } from 'lucide-react'

interface AlwaysRowProps {
  /** a(s) regra(s) que passam a valer nesta sessão, em texto (ex.: "Bash(npm test)") */
  rules: string
  onConfirm: () => void
  onBack: () => void
}

// A segunda linha do "Sempre" (dois cliques, para ninguém liberar sem querer): mostra o que deixa de ser perguntado e pede Confirmar.
// Vale só nesta sessão do Claude: a regra não vai para arquivo nenhum e some quando a sessão acaba
export function AlwaysRow({ rules, onConfirm, onBack }: AlwaysRowProps) {
  return (
    <div className="flex h-9 min-w-0 items-center gap-2 rounded-2xl bg-white/[0.07] py-1 pr-1 pl-3" data-always-row onClick={(event) => event.stopPropagation()}>
      <p className="min-w-0 flex-1 truncate text-[12px] text-white/70" title={rules}>
        Nesta sessão, não perguntar mais: <span className="font-mono text-emerald-200">{rules}</span>
      </p>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          onConfirm()
        }}
        className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-emerald-400 px-3 text-[12px] font-semibold text-emerald-950 transition hover:bg-emerald-300 active:scale-95"
      >
        <Check size={13} strokeWidth={2.6} />
        Confirmar
      </button>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          onBack()
        }}
        className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.08] px-3 text-[12px] font-semibold text-white/80 transition hover:bg-white/[0.16] active:scale-95"
      >
        <Undo2 size={13} />
        Voltar
      </button>
    </div>
  )
}
