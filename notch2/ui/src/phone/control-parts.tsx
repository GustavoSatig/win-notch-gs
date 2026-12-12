// Pedaços que "Controlar o PC", "Apps" e "Energia" dividem: título de seção e classes dos botões

export const BTN = 'flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl bg-white/10 px-2 text-sm font-semibold ring-1 ring-white/15 transition active:scale-[0.97] disabled:opacity-40'
export const BTN_ON = 'flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl bg-emerald-400 px-2 text-sm font-semibold text-black transition active:scale-[0.97] disabled:opacity-40'
/** Botão que apaga ou fecha algo (forçar, desligar): vermelho, só nas confirmações */
export const BTN_DANGER = 'flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl bg-rose-400 px-2 text-sm font-semibold text-black transition active:scale-[0.97] disabled:opacity-40'
/** Botão pequeno de uma linha da lista */
export const BTN_SMALL = 'flex h-10 shrink-0 items-center justify-center rounded-lg bg-white/10 px-3 text-sm font-semibold ring-1 ring-white/15 transition active:scale-[0.97] disabled:opacity-40'

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-white/50">{title}</p>
      {children}
    </div>
  )
}
