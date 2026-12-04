// Ajustes › Barra: o notch como barra de tarefas (dock). Encaixe: só um aviso por enquanto
export function SettingsBar() {
  return (
    <section data-setting="bar.use" className="card flex min-h-0 min-w-0 flex-1 flex-col justify-center gap-1 text-center">
      <p className="text-[13px] font-semibold text-white/80">Dock ainda não disponível</p>
      <p className="mx-auto max-w-72 text-[11.5px] text-white/40">Por enquanto, “Esconder a barra do Windows” fica em Geral.</p>
    </section>
  )
}
