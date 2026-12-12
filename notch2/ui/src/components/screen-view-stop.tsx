import { Eye } from 'lucide-react'
import { useScreenShare } from '../hooks/use-screen-share'

// Botão do cabeçalho do painel aberto: com o celular vendo a tela, "Parar tela" corta a sessão na hora.
// Existe porque o chip do notch fechado só é clicável com "Abrir por clique"; no padrão (passar o mouse), o painel abre antes do clique
export function ScreenViewStop() {
  const { share, stop } = useScreenShare()
  if (!share.on) return null
  return (
    <button
      type="button"
      title="O celular está vendo a tela. Clique para parar"
      aria-label="Parar: o celular está vendo a tela"
      onClick={stop}
      className="mr-2 flex h-7 shrink-0 items-center gap-1 rounded-full bg-red-400/15 px-2.5 text-[11.5px] font-semibold text-red-200 transition hover:bg-red-400/25 active:scale-95"
    >
      <Eye size={13} />
      Parar tela
    </button>
  )
}
