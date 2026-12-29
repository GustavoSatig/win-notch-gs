import { useEffect, useRef, type MouseEvent } from 'react'
import { PEEK_TABS_W, PEEK_TAB_ROW_H } from '../lib/dock'
import { dockTabsGroupLabel, type DockTabsWindow } from '../lib/dock-tabs'

interface DockPeekTabsProps {
  /** as janelas do navegador, na ordem da prévia; com 2 ou mais, cada uma vira um grupo com rótulo */
  windows: DockTabsWindow[]
  /** ativar a aba (o host traz a janela para a frente e troca a aba) */
  onTab: (id: string) => void
}

// Coluna das abas do navegador à direita da prévia de um app do dock: uma linha de 24 px por aba, a ativa mais clara.
// Rola sozinha (a coluna, não o cartão) até a aba ativa ao abrir; o botão do meio não faz nada (não liga a rolagem automática do navegador)
export function DockPeekTabs({ windows, onTab }: DockPeekTabsProps) {
  const box = useRef<HTMLDivElement>(null)
  const groups = windows.length >= 2

  useEffect(() => {
    const el = box.current
    const active = el?.querySelector<HTMLElement>('[aria-current]')
    if (!el || !active) return
    // offsetTop (sem transformações do cartão animando): centraliza a ativa na coluna, sem mexer em nenhuma outra rolagem
    el.scrollTop = Math.max(0, active.offsetTop - (el.clientHeight - active.offsetHeight) / 2)
  }, [windows])

  return (
    <div ref={box} data-peek-tabs className="notch-scroll relative min-h-0 shrink-0 overflow-y-auto border-l border-white/[0.08] pl-2" style={{ width: PEEK_TABS_W }}>
      {windows.map((win, index) => (
        <div key={win.id} className="flex flex-col">
          {groups && <p className="h-5 shrink-0 truncate px-2 text-[10.5px] leading-5 font-semibold text-white/40">{dockTabsGroupLabel(index, win)}</p>}
          {win.tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              title={tab.title}
              aria-current={tab.active ? 'true' : undefined}
              onClick={() => onTab(tab.id)}
              onMouseDown={noMiddle}
              onAuxClick={noMiddle}
              className="group flex w-full shrink-0 items-center gap-2 rounded-lg px-2 text-left transition hover:bg-white/[0.07] focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
              style={{ height: PEEK_TAB_ROW_H }}
            >
              <span className={`size-1.5 shrink-0 rounded-full ${tab.active ? 'bg-white/80' : 'bg-white/20'}`} />
              <span className={`min-w-0 flex-1 truncate text-[12px] ${tab.active ? 'font-medium text-white' : 'text-white/65 group-hover:text-white/90'}`}>{tab.title}</span>
            </button>
          ))}
          {win.more > 0 && <p className="h-4 shrink-0 px-2 text-[10.5px] leading-4 text-white/40">e mais {win.more} {win.more === 1 ? 'aba' : 'abas'}</p>}
        </div>
      ))}
    </div>
  )
}

/** O botão do meio não faz nada: cancela o mousedown (a rolagem automática do navegador) e o clique auxiliar */
function noMiddle(e: MouseEvent) {
  if (e.button !== 1) return
  e.preventDefault()
  e.stopPropagation()
}
