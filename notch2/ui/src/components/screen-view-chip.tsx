import { Eye, MousePointer2 } from 'lucide-react'
import { useScreenShare } from '../hooks/use-screen-share'
import { screenShareChipLabel, screenShareTitle } from '../lib/screen-share'

// Chip vermelho "Tela vista" do notch fechado e do dock (ao lado dos chips de privacidade): o celular está vendo a tela agora. Com o celular controlando
// (mouse e teclado) vira "Tela controlada", num vermelho mais forte. Sem animação (notch fechado não anima em loop). Com onOpen vira botão que reabre o
// cartão com o [Parar]; some quando a sessão acaba
export function ScreenViewChip({ onOpen }: { onOpen?: () => void }) {
  const { share } = useScreenShare()
  if (!share.on) return null
  const title = screenShareTitle(share)
  const label = screenShareChipLabel(share)
  const chip = (
    <span
      className={`flex items-center gap-1 rounded-full px-1.5 py-[3px] text-[11px] font-semibold ${share.control ? 'bg-red-500/45 text-white ring-1 ring-red-400/70' : 'bg-red-400/15 text-red-300'}`}
      title={title}
      role="img"
      aria-label={title}
    >
      {share.control ? <MousePointer2 size={12} /> : <Eye size={12} />}
      {label}
    </span>
  )
  if (!onOpen) return chip
  return (
    <button type="button" aria-label={`${label}: abrir o aviso`} title={title} onClick={onOpen} className="-m-1 flex items-center rounded-lg p-1 transition hover:bg-white/10 active:scale-95">
      {chip}
    </button>
  )
}
