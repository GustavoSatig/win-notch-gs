import { useEffect } from 'react'
import { NOTICE_BANNER_MS, type NoticeMessage } from './phone-logic'

// Faixa do aviso com o app aberto e visível: o service worker deixa o aviso sem som e manda { t: 'notice' }; aqui o texto aparece no alto da tela por alguns
// segundos (o aviso da bandeja é fechado pouco depois, em panel-app.tsx). Tocar na faixa leva ao mesmo lugar do toque no aviso. Nada do texto é guardado.

/** A faixa em si: o nome do note, o que é e a linha de detalhe. `onOpen` = tocar; some sozinha depois de NOTICE_BANNER_MS (`onHide`) */
export function NoticeBanner({ message, label, onOpen, onHide }: { message: NoticeMessage; label: string; onOpen: () => void; onHide: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onHide, NOTICE_BANNER_MS)
    return () => window.clearTimeout(timer)
  }, [message, onHide])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <button
        type="button"
        role="status"
        data-notice-banner=""
        onClick={onOpen}
        className="pointer-events-auto flex w-full max-w-sm flex-col gap-0.5 rounded-2xl bg-zinc-800 px-4 py-3 text-left shadow-lg ring-1 ring-white/15 transition active:scale-[0.99]"
      >
        <span className="truncate text-xs font-semibold text-amber-300">{label ? `${label} · ${message.title}` : message.title}</span>
        {message.line && <span className="line-clamp-2 whitespace-pre-line text-sm text-white/80">{message.line}</span>}
      </button>
    </div>
  )
}
