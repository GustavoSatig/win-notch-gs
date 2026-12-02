import type { Diff } from '../lib/claude'

// Trecho do diff da edição atual: linhas removidas em vermelho, adicionadas em verde
export function DiffView({ file, diff }: { file?: string; diff: Diff }) {
  return (
    <div className="min-w-0 font-mono text-[11.5px] leading-[1.55]">
      {file && <p className="mb-1.5 truncate text-sky-300/90">{file}</p>}
      {diff.removed.map((line, i) => (
        <p key={`r${i}`} className="truncate rounded-[4px] bg-rose-500/[0.13] px-1.5 text-rose-200/90">
          <span className="mr-1.5 text-rose-400/70 select-none">−</span>
          {line}
        </p>
      ))}
      {diff.added.map((line, i) => (
        <p key={`a${i}`} className="truncate rounded-[4px] bg-emerald-500/[0.13] px-1.5 text-emerald-200/90">
          <span className="mr-1.5 text-emerald-400/70 select-none">+</span>
          {line}
        </p>
      ))}
    </div>
  )
}
