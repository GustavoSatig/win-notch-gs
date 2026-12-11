import { useEffect, useMemo, useRef, useState } from 'react'
import { AppWindow, CornerDownLeft, Pin, PinOff, Search, X } from 'lucide-react'
import { send } from '../lib/bridge'
import { WindowsMenu } from './windows-menu'
import { TrayGrid } from './tray-grid'
import { DockPeek } from './dock-peek'
import { searchApps, type StartApp } from '../lib/apps'
import { DOCK_MENU_W, PEEK_LEAVE_MS, PEEK_OPEN_MS, PEEK_SWITCH_MS, appsPeekPlace, dockIndicator, peekListFit, type DockApp, type DockThumbSlot, type DockWindowAction } from '../lib/dock'
import type { AppsState } from '../hooks/use-apps'
import { useTray } from '../hooks/use-tray'
import { useCan } from '../hooks/use-capabilities'

interface AppsTabProps {
  state: AppsState
  /** digitando: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
  /** abriu um app ou trouxe uma janela: fecha o painel */
  onDone: () => void
  /** parte aberta no card da direita: janelas (padrão) ou Bandeja (ícones da bandeja) */
  pane?: 'windows' | 'tray'
  /** o usuário trocou de aba no card da direita */
  onPane?: (pane: 'windows' | 'tray') => void
  /** item da bandeja que mora na aba Note (Tailscale): leva para lá */
  onNote?: () => void
  /** muda a cada pedido de abrir a parte (botão do dock, tecla Win) */
  focusRequest?: number
  /** o pedido veio do teclado (tecla Win): foca a busca ao abrir e mostra a dica de teclas */
  keyboardHint?: boolean
  /** apps do dock (o `useDock` do notch é o único dono do dockWatch): as janelas dos fixados vêm daqui */
  dockApps: DockApp[]
  /** trazer (focus) ou fechar (close) uma janela do dock */
  onDockWindow: (id: string, action: DockWindowAction) => void
}

// Prévia sem miniatura: estáveis fora do componente para não refazer o efeito do DockPeek
const NO_THUMBS: ReadonlySet<string> = new Set()
const noThumbs = (slots: DockThumbSlot[]) => void slots

/** Fixado sob o mouse e as medidas (px relativos à raiz da aba) feitas na hora em que o mouse entrou */
interface PeekHover {
  id: string
  tileTop: number
  colRight: number
  rootW: number
  rootH: number
}

// Aba Apps: busca nos apps do Menu Iniciar (Enter abre), fixados e janelas abertas (clique traz para frente).
// Parar o mouse num fixado com janelas abre a prévia delas (a mesma do dock) ao lado da coluna
export function AppsTab({ state, onTyping, onDone, pane = 'windows', onPane, onNote, focusRequest, keyboardHint, dockApps, onDockWindow }: AppsTabProps) {
  const { apps, pinned, windows, icons, actions } = state
  const canDock = useCan('dock') // sem o dock não há janelas por app: sem prévia
  const canTaskbar = useCan('taskbar') // o menu Windows usa os atalhos da barra do Windows
  const canTray = useCan('tray') // sem a bandeja a aba Bandeja não existe
  const paneShown = canTray ? pane : 'windows'
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const keyboardOn = useRef(false)
  const offTimer = useRef<number | undefined>(undefined)

  const results = useMemo(() => searchApps(apps, query), [apps, query])
  const pinnedIds = useMemo(() => new Set(pinned.map((p) => p.id)), [pinned])
  const searching = query.trim().length > 0
  // O host só lê a bandeja enquanto a lista está à mostra (aba Bandeja e sem busca)
  const tray = useTray(paneShown === 'tray' && !searching ? 'full' : 'off')

  // Janelas de cada fixado (o mesmo apps.json do dock: DockApp.pinId = PinnedApp.id)
  const dockByPin = useMemo(() => new Map(dockApps.filter((a) => a.pinned && a.pinId).map((a) => [a.pinId as string, a])), [dockApps])
  const rootRef = useRef<HTMLDivElement>(null)
  const columnRef = useRef<HTMLElement>(null)
  // Prévia: fixado sob o mouse (hover) e se o cartão já abriu (peekOpen); as janelas são lidas na renderização, então o cartão
  // aparece sozinho quando os dados chegam depois. Só lê a posição (ref) no evento, nunca na renderização
  const [hover, setHover] = useState<PeekHover | null>(null)
  const [peekOpen, setPeekOpen] = useState(false)
  const peekTimer = useRef<number | undefined>(undefined)
  const peekLater = (ms: number, fn: () => void) => {
    window.clearTimeout(peekTimer.current)
    peekTimer.current = window.setTimeout(fn, ms)
  }
  const closePeek = () => {
    window.clearTimeout(peekTimer.current)
    setHover(null)
    setPeekOpen(false)
  }
  const peekEnter = (id: string, tile: HTMLElement) => {
    const root = rootRef.current?.getBoundingClientRect()
    const column = columnRef.current?.getBoundingClientRect()
    if (!canDock || !root || !column) return
    const t = tile.getBoundingClientRect()
    const next: PeekHover = { id, tileTop: t.top - root.top, colRight: column.right - root.left, rootW: root.width, rootH: root.height }
    if (peekOpen) peekLater(PEEK_SWITCH_MS, () => setHover(next)) // com o cartão aberto, troca de app quase na hora
    else {
      setHover(next)
      peekLater(PEEK_OPEN_MS, () => setPeekOpen(true)) // mouse parado 450 ms
    }
  }
  const peekLeave = () => peekLater(PEEK_LEAVE_MS, closePeek)
  // O cartão e o temporizador não sobrevivem à aba
  useEffect(() => () => window.clearTimeout(peekTimer.current), [])

  // Lê as janelas só com a aba aberta
  useEffect(() => {
    actions.watch(true)
    return () => actions.watch(false)
  }, [actions])

  // Ícones do que está na tela
  useEffect(() => {
    actions.icons(searching ? results.map((r) => r.icon) : [...pinned.map((p) => p.icon), ...windows.map((w) => w.icon), ...dockApps.filter((a) => a.pinId).map((a) => a.icon)])
  }, [actions, searching, results, pinned, windows, dockApps])

  // Teclado do notch: liga ao focar a busca; desliga só se o foco não voltar logo (ativar a janela tira e devolve o foco)
  const keyboardOnFocus = () => {
    window.clearTimeout(offTimer.current)
    if (keyboardOn.current) return
    keyboardOn.current = true
    onTyping(true)
    send({ type: 'keyboard', on: true })
  }
  const keyboardOnBlur = () => {
    window.clearTimeout(offTimer.current)
    offTimer.current = window.setTimeout(() => {
      if (document.hasFocus() && document.activeElement === inputRef.current) return
      keyboardOn.current = false
      onTyping(false)
      send({ type: 'keyboard', on: false })
    }, 200)
  }
  // Pedido do teclado (tecla Win): liga o teclado e põe o cursor na busca (um quadro depois, com a aba já desenhada)
  useEffect(() => {
    if (!keyboardHint || !focusRequest) return
    keyboardOnFocus()
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
    return () => cancelAnimationFrame(frame)
    // só no pedido novo: keyboardOnFocus muda a cada desenho
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest])
  useEffect(
    () => () => {
      window.clearTimeout(offTimer.current)
      if (keyboardOn.current) {
        onTyping(false)
        send({ type: 'keyboard', on: false })
      }
    },
    [onTyping],
  )

  const launch = (app: StartApp) => {
    actions.launch(app.id)
    setQuery('')
    onDone()
  }
  const focusWindow = (id: string) => {
    actions.focus(id)
    onDone()
  }

  // Cartão da prévia: só com o fixado sob o mouse tendo janelas; a altura cabe na aba (6 linhas no máximo)
  const peekApp = !searching && peekOpen && hover ? dockByPin.get(hover.id) : undefined
  const peekFit = peekApp && peekApp.windows.length && hover ? peekListFit(peekApp.windows.length, hover.rootH) : null
  const peekPlace = peekFit && hover ? appsPeekPlace({ ...hover, h: peekFit.h }) : null

  return (
    <div ref={rootRef} className="relative flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex shrink-0 items-center gap-2">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-full bg-white/[0.06] px-3 ring-white/20 transition focus-within:bg-white/[0.09] focus-within:ring-1">
          <Search size={14} className="shrink-0 text-white/45" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
              closePeek()
            }}
            onFocus={keyboardOnFocus}
            onBlur={keyboardOnBlur}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                if (results.length) setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
              } else if (event.key === 'Enter' && results[active]) {
                event.preventDefault()
                launch(results[active])
              } else if (event.key === 'Escape' && query) {
                event.stopPropagation() // Esc com texto limpa a busca; sem texto, fecha o notch
                setQuery('')
              }
            }}
            placeholder="Buscar app…"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-white/90 outline-none placeholder:text-white/30"
          />
          {searching && (
            <button type="button" title="Limpar a busca" onClick={() => setQuery('')} className="grid size-5 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white">
              <X size={12} />
            </button>
          )}
        </label>
        {canTaskbar && <WindowsMenu onDone={onDone} />}
      </div>
      {keyboardHint && <p className="-mt-1 shrink-0 px-3 text-[11px] text-white/40">Enter abre · ↑↓ escolhe · Esc fecha · Ctrl+Esc abre o Iniciar do Windows</p>}

      {searching ? (
        <section className="card flex min-h-0 flex-1 flex-col py-2">
          <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
            {results.length === 0 ? (
              <p className="px-1.5 py-1 text-[11.5px] text-white/40">Nenhum app com esse nome.</p>
            ) : (
              results.map((app, i) => {
                const isPinned = pinnedIds.has(app.id)
                return (
                  <div
                    key={app.id}
                    onMouseEnter={() => setActive(i)}
                    className={`flex items-center gap-1 rounded-xl pr-1 transition ${i === active ? 'bg-white/[0.09]' : ''}`}
                  >
                    <button type="button" onClick={() => launch(app)} title={`Abrir ${app.name}`} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left">
                      <AppIcon src={icons.get(app.icon)} name={app.name} size={22} />
                      <span className="truncate text-[12.5px] font-medium text-white/90">{app.name}</span>
                      {i === active && <CornerDownLeft size={12} className="ml-auto shrink-0 text-white/35" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => actions.pin(app.id, !isPinned)}
                      title={isPinned ? 'Desafixar' : 'Fixar na aba Apps'}
                      className={`grid size-6 shrink-0 place-items-center rounded-full transition hover:bg-white/10 ${isPinned ? 'text-sky-300' : 'text-white/35 hover:text-white'}`}
                    >
                      {isPinned ? <PinOff size={12.5} /> : <Pin size={12.5} />}
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </section>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.25fr] gap-3">
          <section ref={columnRef} className="card flex min-h-0 min-w-0 flex-col py-3">
            <p className="mb-1.5 px-1 text-[11.5px] font-semibold text-white/60">Fixados</p>
            {pinned.length === 0 ? (
              <p className="px-1 text-[11px] leading-snug text-white/35">Busque um app acima e clique no alfinete para fixar aqui.</p>
            ) : (
              <div onScroll={closePeek} className="notch-scroll -mr-1.5 grid min-h-0 flex-1 auto-rows-min grid-cols-4 gap-1 overflow-y-auto pr-1.5">
                {pinned.map((p) => {
                  const open = dockByPin.get(p.id)
                  const state = open ? dockIndicator(open, null) : 'none'
                  return (
                    <div key={p.id} onPointerEnter={(event) => peekEnter(p.id, event.currentTarget)} onPointerLeave={peekLeave} className="group relative">
                      <button
                        type="button"
                        disabled={p.missing}
                        onClick={() => launch(p)}
                        // botão do meio = clique (o meio rola a grade: sem cancelar o mousedown ligaria a rolagem automática)
                        onMouseDown={(event) => {
                          if (event.button === 1) event.preventDefault()
                        }}
                        onAuxClick={(event) => {
                          if (event.button !== 1 || p.missing) return
                          event.preventDefault()
                          launch(p)
                        }}
                        // com janelas, quem mostra o que há no app é a prévia (a dica nativa ficaria por cima dela)
                        title={p.missing ? `${p.name}: não está mais instalado` : open?.windows.length && canDock ? undefined : `Abrir ${p.name}`}
                        className="flex w-full flex-col items-center gap-1 rounded-xl px-0.5 py-1.5 transition enabled:hover:bg-white/[0.07] disabled:opacity-35"
                      >
                        <AppIcon src={icons.get(p.icon)} name={p.name} size={30} />
                        <span className="w-full truncate text-center text-[10.5px] text-white/70">{p.name}</span>
                      </button>
                      {state !== 'none' && <span className={`pointer-events-none absolute bottom-[1px] left-1/2 h-[2px] w-2 -translate-x-1/2 rounded-full ${state === 'minimized' ? 'bg-white/20' : 'bg-white/50'}`} />}
                      <button
                        type="button"
                        onClick={() => actions.pin(p.id, false)}
                        title="Desafixar"
                        className="absolute top-0.5 right-0.5 hidden size-4 place-items-center rounded-full bg-black/70 text-white/70 group-hover:grid hover:text-white"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section className="card flex min-h-0 min-w-0 flex-col py-3">
            <div className="mb-1 flex shrink-0 items-center gap-0.5" role="tablist">
              <PaneTab on={paneShown === 'windows'} onClick={() => onPane?.('windows')} count={windows.length}>
                Janelas abertas
              </PaneTab>
              {canTray && (
                <PaneTab on={paneShown === 'tray'} onClick={() => onPane?.('tray')} count={paneShown === 'tray' ? tray.items?.length : undefined}>
                  Bandeja
                </PaneTab>
              )}
            </div>
            {paneShown === 'tray' ? (
              tray.items && tray.items.length > 0 ? (
                <TrayGrid items={tray.items} icons={icons} actions={tray.actions} onNote={onNote ?? onDone} onDone={onDone} />
              ) : (
                <p className="px-1 text-[11px] text-white/35">{tray.items ? 'Nenhum app com ícone na bandeja.' : 'Lendo a bandeja…'}</p>
              )
            ) : (
              <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
                {windows.length === 0 ? (
                  <p className="px-1 text-[11px] text-white/35">Nenhuma janela aberta.</p>
                ) : (
                  windows.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => focusWindow(w.id)}
                      title={w.title}
                      className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-[4px] text-left transition hover:bg-white/[0.06]"
                    >
                      <AppIcon src={w.icon ? icons.get(w.icon) : undefined} name={w.app || w.title} size={20} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-medium text-white/90">{w.title}</span>
                        {w.app && <span className="block truncate text-[10.5px] text-white/40">{w.app}</span>}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {peekApp && peekFit && peekPlace && (
        // sem classe notch-* de propósito: a conferência de corte do preview também olha o que está no cartão
        <div
          data-apps-peek
          className="absolute z-20 overflow-hidden rounded-[18px] bg-[color:var(--bg-mid,#0d0d12)] shadow-[0_10px_30px_rgb(0_0_0/0.5)] ring-1 ring-white/10"
          style={{ left: peekPlace.left, top: peekPlace.top, width: DOCK_MENU_W, height: peekFit.h }}
        >
          <DockPeek
            app={peekApp}
            icons={icons}
            thumbs={false}
            settled={false}
            thumbsShown={NO_THUMBS}
            onThumbs={noThumbs}
            rows={peekFit.rows}
            onFocus={(id) => {
              onDockWindow(id, 'focus')
              onDone()
            }}
            onClose={(id) => onDockWindow(id, 'close')}
            onPointerEnter={() => window.clearTimeout(peekTimer.current)}
            onPointerLeave={peekLeave}
          />
        </div>
      )}
    </div>
  )
}

// Título do card da direita que também troca de parte (Janelas abertas | Bandeja)
function PaneTab({ on, onClick, count, children }: { on: boolean; onClick: () => void; count?: number; children: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={`flex h-6 items-baseline gap-1.5 rounded-lg px-1.5 pt-[3px] text-[11.5px] font-semibold transition ${on ? 'bg-white/[0.1] text-white/85' : 'text-white/45 hover:bg-white/[0.06] hover:text-white/75'}`}
    >
      {children}
      {count !== undefined && count > 0 && <span className="font-normal text-white/40 tabular-nums">{count}</span>}
    </button>
  )
}

// Ícone do app; enquanto não chega (ou sem ícone), um quadradinho com o ícone de janela
function AppIcon({ src, name, size }: { src: string | undefined; name: string; size: number }) {
  if (src) return <img src={src} alt="" width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} />
  return (
    <span className="grid shrink-0 place-items-center rounded-md bg-white/[0.07] text-white/35" style={{ width: size, height: size }} title={name}>
      <AppWindow size={Math.round(size * 0.55)} />
    </span>
  )
}
