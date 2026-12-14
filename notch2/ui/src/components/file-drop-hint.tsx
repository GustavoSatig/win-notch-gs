import { FileUp } from 'lucide-react'
import { useFileDropOver } from '../hooks/use-drop-guard'
import { FILE_DROP_HINT } from '../lib/file-drop'

// Realce da pílula e do dock com um arquivo arrastado em cima: cobre o conteúdo (sem mudar o tamanho do notch) e diz o que soltar faz.
// Só existe enquanto o arrasto está em cima de uma área que aceita (ponte do celular de pé e aparelho pareado)
export function FileDropHint() {
  const over = useFileDropOver()
  if (!over) return null
  return (
    <div
      data-file-drop-hint
      role="status"
      aria-label={FILE_DROP_HINT}
      title={FILE_DROP_HINT}
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-1.5 overflow-hidden rounded-[inherit] bg-emerald-950/90 px-3 text-[11.5px] font-semibold whitespace-nowrap text-emerald-200 ring-1 ring-emerald-300/70 ring-inset"
    >
      <FileUp size={14} className="shrink-0" />
      <span className="min-w-0 truncate">{FILE_DROP_HINT}</span>
    </div>
  )
}
