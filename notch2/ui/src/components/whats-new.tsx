import { useContext, useEffect } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { Mascot } from './mascot'
import { CapabilitiesContext } from '../hooks/use-capabilities'
import { useEscBack } from '../hooks/use-esc-back'
import { NEWS } from '../hooks/use-whats-new'
import { playGesture } from '../lib/neko-gesture-demo'
import { newsCount, newsDate, newsGroups, newsTitle, newsUpTo, type NewsOffer } from '../lib/whats-new'

// Cartão depois de atualizar (520x54, 30 s): "Notch atualizado para a 0.10.0 · 5 novidades", [Ver] e ×. O Neko acena ao aparecer (wave = Gestos não é "Nenhum")
export function WhatsNewCard({ news, wave, onSee, onClose }: { news: NewsOffer; wave: boolean; onSee: () => void; onClose: () => void }) {
  // uma vez, ao aparecer: o Neko do cartão já assinou os gestos (efeito de filho roda antes)
  useEffect(() => {
    if (wave) playGesture('wave')
  }, [wave])
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-4" role="status" data-news={news.version}>
      <Mascot mood="done" size={32} animated={false} className="shrink-0" />
      <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">
        {newsTitle(news.version)} <span className="font-normal text-white/55">· {newsCount(news.count)}</span>
      </p>
      <button type="button" onClick={onSee} className="flex h-8 shrink-0 items-center rounded-full bg-white/[0.1] px-3 text-[12px] font-semibold text-white/90 transition hover:bg-white/[0.18] active:scale-95">
        Ver
      </button>
      <button type="button" onClick={onClose} aria-label="Fechar" title="Fechar" className="grid size-7 shrink-0 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white">
        <X size={14} />
      </button>
    </div>
  )
}

// Ajustes › Sobre › O que mudou: a lista no lugar da página, da versão mais nova para a mais velha, por grupo. ‹ e Esc voltam
export function WhatsNewList({ onBack }: { onBack: () => void }) {
  const { hostVersion, platform } = useContext(CapabilitiesContext)
  const versions = newsUpTo(NEWS, hostVersion, platform)
  useEscBack(true, onBack)
  return (
    <section aria-label="O que mudou" className="card flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 py-2.5">
      <button
        type="button"
        onClick={onBack}
        className="flex h-6 w-fit shrink-0 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
      >
        <ChevronLeft size={15} />
        O que mudou
      </button>
      {versions.length === 0 ? (
        <p className="grid flex-1 place-items-center px-6 text-center text-[11.5px] leading-snug text-white/40">Nenhuma novidade escrita para esta versão.</p>
      ) : (
        <div data-news-list className="notch-scroll -mr-1.5 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1.5">
          {versions.map((v) => (
            <article key={v.version} aria-label={`Versão ${v.version}`} className="flex flex-col gap-1.5 px-1.5">
              <h3 className="text-[12.5px] font-semibold text-white/90">
                Versão {v.version}
                {v.date && <span className="ml-1.5 text-[11px] font-normal text-white/45 tabular-nums">{newsDate(v.date)}</span>}
              </h3>
              {newsGroups(v.items).map(({ group, items }) => (
                <div key={group}>
                  <h4 className="text-[11px] font-semibold text-white/50">{group}</h4>
                  <ul className="mt-0.5 flex flex-col gap-0.5">
                    {items.map((item) => (
                      <li key={item.text} className="text-[12px] leading-snug text-white/85">
                        {item.text}
                        {item.where && <span className="text-[11px] text-white/45"> · {item.where}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
