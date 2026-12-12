import { Eye, MousePointer2 } from 'lucide-react'
import { useScreenShare } from '../hooks/use-screen-share'
import { screenShareStopLabel } from '../lib/screen-share'

// Botão do cabeçalho do painel aberto: com o celular vendo (ou controlando) a tela, "Parar tela" corta a sessão na hora.
// Existe porque o chip do notch fechado só é clicável com "Abrir por clique"; no padrão (passar o mouse), o painel abre antes do clique
export function ScreenViewStop() {
  const { share, stop } = useScreenShare()
  if (!share.on) return null
  return (
    <button
      type="button"
      title={`${share.mode === 'input' ? 'O celular está controlando o PC' : share.control ? 'O celular está controlando a tela' : 'O celular está vendo a tela'}. Clique para parar`}
      aria-label={screenShareStopLabel(share)}
      onClick={stop}
      className={`mr-2 flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold transition active:scale-95 ${share.control ? 'bg-red-500/45 text-white hover:bg-red-500/60' : 'bg-red-400/15 text-red-200 hover:bg-red-400/25'}`}
    >
      {share.control ? <MousePointer2 size={13} /> : <Eye size={13} />}
      {share.mode === 'input' ? 'Parar controle' : 'Parar tela'}
    </button>
  )
}
