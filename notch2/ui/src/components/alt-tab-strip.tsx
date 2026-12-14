import { useEffect, useRef } from 'react'
import { useAppIcons } from '../lib/app-icons'
import type { DockThumbSlot } from '../lib/dock'
import { ALT_TAB_SETTLE_MS, altTabCounter, altTabLabel, visibleCards, type AltTabLayout, type AltTabState } from '../lib/alt-tab'
import type { useWindowThumbs } from '../hooks/use-windows-view'

interface AltTabStripProps {
  state: AltTabState
  layout: AltTabLayout
  /** miniatura ao vivo (ajuste do dock ligado, host com a capacidade dockThumbs e fora do Modo Jogo); sem isto, ícone grande */
  thumbsOn: boolean
  thumbs: ReturnType<typeof useWindowThumbs>
  /** clique num cartão: índice na lista inteira */
  onPick: (index: number) => void
}

// Faixa do Alt+Tab: até 7 cartões (ícone, miniatura e título), a janela marcada em destaque e o título inteiro dela embaixo.
// O host decide a marcada (Tab, Shift+Tab, setas); aqui só desenha. Soltar o Alt traz a janela marcada para a frente
export function AltTabStrip({ state, layout, thumbsOn, thumbs, onPick }: AltTabStripProps) {
  const icons = useAppIcons()
  const root = useRef<HTMLDivElement>(null)
  const cards = visibleCards(state)
  const current = state.items[state.index]
  const counter = altTabCounter(state)

  // Miniaturas: as caixas só saem com a faixa parada (o DWM desenha por cima do WebView2); a lista de cartões mudar tira antes.
  // Janela minimizada não tem imagem: fica o ícone
  const thumbKey = thumbsOn ? cards.map(({ item }) => (item.minimized ? '' : item.id)).join(',') : ''
  const report = thumbs.report
  useEffect(() => {
    if (!thumbKey || !root.current) return
    const el = root.current
    const timer = window.setTimeout(() => {
      const slots: DockThumbSlot[] = []
      for (const slot of el.querySelectorAll<HTMLElement>('[data-thumb-slot]')) {
        const r = slot.getBoundingClientRect()
        if (slot.dataset.thumbSlot && r.width > 0 && r.height > 0) slots.push({ id: slot.dataset.thumbSlot, x: r.x, y: r.y, w: r.width, h: r.height })
      }
      report(slots)
    }, ALT_TAB_SETTLE_MS)
    return () => {
      window.clearTimeout(timer)
      report([])
    }
  }, [thumbKey, layout.cardW, report])

  return (
    <div ref={root} className="flex h-full flex-col items-center justify-center gap-1.5 px-2.5 py-2.5">
      <div className="flex items-center justify-center" style={{ gap: 6 }}>
        {cards.map(({ item, index }) => {
          const icon = item.icon ? icons.get(item.icon) : undefined
          const selected = index === state.index
          return (
            <button
              key={item.id}
              type="button"
              tabIndex={-1}
              data-alt-tab-card={item.id}
              data-selected={selected || undefined}
              title={altTabLabel(item)}
              aria-label={`Trazer ${altTabLabel(item)} para a frente`}
              onClick={() => onPick(index)}
              className={`flex shrink-0 flex-col gap-[3px] rounded-xl p-1 text-left transition ${selected ? 'bg-white/[0.16] ring-1 ring-white/45' : 'bg-white/[0.05] hover:bg-white/[0.09]'}`}
              style={{ width: layout.cardW, height: layout.cardH }}
            >
              <span className="relative block overflow-hidden rounded-lg bg-black/40" style={{ width: layout.thumbW, height: layout.thumbH }}>
                {/* a caixa que o host cobre com a miniatura do DWM; sem miniatura (minimizada, host sem DWM, recusada) fica o ícone */}
                <span data-thumb-slot={thumbsOn && !item.minimized ? item.id : undefined} className="absolute inset-0" />
                {!thumbs.shown.has(item.id) && <CardIcon icon={icon} name={item.app} size={30} center />}
                {item.minimized && <span className="absolute right-1 bottom-0.5 rounded bg-black/60 px-1 text-[9px] text-white/60">minimizada</span>}
              </span>
              <span className="flex shrink-0 items-center gap-1 px-0.5" style={{ height: 18 }}>
                <CardIcon icon={icon} name={item.app} size={13} />
                <span className="min-w-0 flex-1 truncate text-[10.5px] text-white/85">{altTabLabel(item)}</span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex w-full items-center gap-2 px-1" style={{ height: 20 }}>
        <p data-alt-tab-name className="min-w-0 flex-1 truncate text-center text-[12.5px] font-semibold text-white">
          {current ? altTabLabel(current) : ''}
          {current?.screen && <span className="ml-2 text-[10.5px] font-normal text-white/50">{current.screen}</span>}
        </p>
        {counter && (
          <span data-alt-tab-counter className="shrink-0 text-[11px] text-white/45 tabular-nums" aria-label={`Janela ${state.index + 1} de ${state.items.length}`}>
            {counter}
          </span>
        )}
      </div>
    </div>
  )
}

function CardIcon({ icon, name, size, center }: { icon?: string; name: string; size: number; center?: boolean }) {
  const box = center ? 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2' : ''
  return icon ? (
    <img src={icon} alt="" draggable={false} className={`shrink-0 object-contain ${box}`} style={{ width: size, height: size }} />
  ) : (
    <span className={`grid shrink-0 place-items-center rounded bg-white/10 text-[9px] font-bold text-white/70 ${box}`} style={{ width: size, height: size }}>
      {(name || '?').slice(0, 1).toUpperCase()}
    </span>
  )
}
