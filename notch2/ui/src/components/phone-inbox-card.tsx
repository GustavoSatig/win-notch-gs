import { ExternalLink, FileDown, FolderOpen, Link2, X } from 'lucide-react'
import { fileCardText, LINK_HEADLINE, type PhoneInboxItem } from '../lib/phone-inbox'

type Act = (id: string, action: 'open' | 'copy' | 'dismiss' | 'reveal') => void

// Cartão (560x58): o que o celular mandou. Link: "Abrir link do celular?" com o endereço e [Abrir] [Copiar] [Ignorar] (nunca abre sozinho).
// Arquivo: "Chegou do celular: foto.jpg · 2,1 MB" com [Abrir] [Mostrar na pasta]; programa ou script é guardado sem abrir (só [Mostrar na pasta])
export function PhoneInboxCard({ item, onAct, onClose }: { item: PhoneInboxItem; onAct: Act; onClose: (id: string) => void }) {
  const isLink = item.kind === 'link'
  const text = isLink ? { title: LINK_HEADLINE, sub: item.url } : fileCardText(item)
  const button = 'flex h-8 shrink-0 items-center rounded-full px-3 text-[12px] font-semibold transition active:scale-95'
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-4">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sky-400/15 text-sky-300">{isLink ? <Link2 size={16} /> : <FileDown size={16} />}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white">{text.title}</p>
        <p className="truncate text-[11.5px] text-white/55" title={isLink ? item.url : undefined}>
          {isLink && <span className="mr-1 text-white/80">{item.host}</span>}
          {text.sub}
        </p>
      </div>
      {isLink ? (
        <>
          <button type="button" onClick={() => onAct(item.id, 'open')} className={`${button} gap-1 bg-sky-400/25 text-sky-50 hover:bg-sky-400/35`}>
            <ExternalLink size={13} />
            Abrir
          </button>
          <button type="button" onClick={() => onAct(item.id, 'copy')} className={`${button} bg-white/10 text-white/85 hover:bg-white/15`}>
            Copiar
          </button>
          <button type="button" onClick={() => onAct(item.id, 'dismiss')} className={`${button} bg-white/5 text-white/60 hover:bg-white/10`}>
            Ignorar
          </button>
        </>
      ) : (
        item.state === 'saved' && (
          <>
            {!item.risky && (
              <button type="button" onClick={() => onAct(item.id, 'open')} className={`${button} bg-sky-400/25 text-sky-50 hover:bg-sky-400/35`}>
                Abrir
              </button>
            )}
            <button type="button" onClick={() => onAct(item.id, 'reveal')} className={`${button} gap-1 bg-white/10 text-white/85 hover:bg-white/15`}>
              <FolderOpen size={13} />
              Mostrar na pasta
            </button>
          </>
        )
      )}
      {!isLink && (
        <button type="button" title="Fechar o aviso" aria-label="Fechar o aviso" onClick={() => onClose(item.id)} className="grid size-7 shrink-0 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white">
          <X size={13} />
        </button>
      )}
    </div>
  )
}
