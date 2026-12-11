import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Battery, BatteryCharging, BatteryLow, Bell, Cable, ChevronUp, Gamepad2, Grid2x2, PanelsTopLeft, Volume1, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react'
import { Neko } from './neko'
import { ClosedChips, type ClosedChipsProps } from './closed-pill'
import { send } from '../lib/bridge'
import { requestAppIcons, useAppIcons } from '../lib/app-icons'
import { DOCK_MIN_SLOTS, DOCK_NOTICE_MAX_W, DOCK_NOTICE_MIN_W, DOCK_SLOT_W, DRAG_FOCUS_MS, dockAppTitle, dockDate, dockFlashing, dockIndicator, dockKeyboardLabel, dockMaxWidth, dockSlots, dockStatusTitle, nextLayout, nextVolume, type DockApp, type DockStatus } from '../lib/dock'
import { appBadge, badgeLabel } from '../lib/dock-badge'
import { MOODS, type Mood } from '../lib/moods'
import { NEKO_NAME, type NekoLook } from '../lib/neko'
import type { DockSettings } from '../lib/settings'
import type { TaskbarKey } from '../lib/taskbar'
import { useClock } from '../hooks/use-clock'
import type { DockApi } from '../hooks/use-dock'
import { useCan } from '../hooks/use-capabilities'
import { useModule } from '../hooks/use-modules'
import type { PanelTarget } from '../lib/shell'

const NEKO_WAKE_MS = 300 // parar o mouse na zona do Neko abre o painel
const DOCK_ITEM = 'button, [data-dock-item]' // apps e botões do dock (clicar neles não abre o painel)

interface DockBarProps {
  dock: DockApi
  options: DockSettings
  /** mesmos chips do notch fechado do topo */
  chips: ClosedChipsProps
  mood: Mood
  look: NekoLook
  nekoHint: string
  /** Modo Jogo: controle no lugar do Neko */
  game: boolean
  /** passar o mouse na zona do Neko abre o painel (false = só com clique) */
  hoverOpen: boolean
  /** aviso de baixa prioridade, ao lado do Neko (recebe a largura máxima que cabe) */
  notice?: (maxWidth: number) => ReactNode
  /** largura do conteúdo, para o notch ficar do tamanho exato */
  onWidth: (width: number) => void
  /** abre o painel; via 'hover' = o mouse parou na zona do Neko (o notch pode recusar logo depois de levar a outro app) */
  onOpen: (via?: 'hover') => void
  /** botões que abrem partes do próprio notch, no lugar do Iniciar e das telas do Windows (keyboard: abre pronto para digitar) */
  onOpenPart: (part: DockPart, opts?: { keyboard?: boolean }) => void
  /** canto da área de trabalho: chamado antes de mostrar a área de trabalho */
  onDesktop?: () => void
  /** botão direito num app: chave e centro do ícone (px da janela) */
  onAppMenu: (key: string, x: number) => void
  /** o mouse entrou (chave e centro do ícone, px da janela) ou saiu (null) de um app: a prévia das janelas */
  onAppHover: (key: string | null, x: number) => void
  /** "^": abre o menu da Bandeja, centrado neste ponto (px da janela) */
  onTrayMenu: (x: number) => void
  /** o menu do "^" está aberto (o botão fica destacado) */
  trayOpen: boolean
  /** avisos do notch ainda não vistos (ponto âmbar no sino) */
  unread: number
}

const pressKey = (key: TaskbarKey) => send({ type: 'taskbarKey', key })

/** Destinos dos botões do dock: apps = busca e fixados (no lugar do Iniciar); device = aba Note (rede, som, bateria); notices = central de avisos; calendar = Agenda (hora) */
export type DockPart = PanelTarget

// Dock dentro do notch fechado: Neko (abre o painel), Iniciar, apps fixados e abertos, chips, status, hora e data
export function DockBar({ dock, options, chips, mood, look, nekoHint, game, hoverOpen, notice, onWidth, onOpen, onOpenPart, onAppMenu, onAppHover, onTrayMenu, trayOpen, unread, onDesktop }: DockBarProps) {
  const { apps, foreground, status, badges, actions } = dock
  const icons = useAppIcons()
  const appsOn = useModule('apps') // sem o módulo Apps o ⊞ abre o Iniciar do Windows
  const canTray = useCan('tray')
  const canTaskbar = useCan('taskbar') // botão direito no ⊞ e Visão de tarefas: atalhos do Windows
  // Notificações pendentes por app (o host só lê com a capacidade e o ajuste ligados, mas a interface também respeita os dois)
  const toastsOn = useCan('dockBadges') && options.notifications
  const contentRef = useRef<HTMLDivElement>(null)
  const middleRef = useRef<HTMLDivElement>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  const [chrome, setChrome] = useState(0)
  const [noticeMax, setNoticeMax] = useState(DOCK_NOTICE_MAX_W)
  // Largura útil da janela (muda com o tamanho P, M ou G): o dock nunca passa dela
  const [viewW, setViewW] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = () => setViewW(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const maxW = dockMaxWidth(viewW)
  const wake = useRef<number | undefined>(undefined)
  // O botão apertado foi um item do dock? (a lista pode mudar entre apertar e soltar: aí o clique cai no contêiner)
  const downOnItem = useRef(false)

  // Apps abertos primeiro (a ordem de cada grupo não muda); o que não cabe rola para os lados
  const list = useMemo(() => {
    const base = options.openApps ? apps : apps.filter((a) => a.pinned)
    return [...base.filter((a) => a.windows.length > 0), ...base.filter((a) => a.windows.length === 0)]
  }, [apps, options.openApps])
  const { shown } = dockSlots(list.length, chrome, maxW)
  const count = list.length

  // Pede só os ícones que ainda não chegaram (o pedido repete se a interface recarregou)
  useEffect(() => {
    requestAppIcons(list.map((a) => a.icon))
  }, [list, icons])
  useEffect(() => () => window.clearTimeout(wake.current), [])

  // Mede o conteúdo (notch do tamanho exato) e o que não é vaga de app (decide quantas vagas cabem)
  useLayoutEffect(() => {
    const content = contentRef.current
    const middle = middleRef.current
    const noticeEl = noticeRef.current
    if (!content || !middle || !noticeEl) return
    const measure = () => {
      onWidth(content.offsetWidth)
      const rest = content.offsetWidth - middle.offsetWidth
      setChrome(rest)
      // O aviso encolhe antes de tirar apps: sobra para ele o que couber depois do resto e das vagas mínimas
      const minMiddle = Math.min(count, DOCK_MIN_SLOTS) * DOCK_SLOT_W
      setNoticeMax(Math.min(DOCK_NOTICE_MAX_W, Math.max(DOCK_NOTICE_MIN_W, maxW - (rest - noticeEl.offsetWidth) - minMiddle)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(content)
    return () => observer.disconnect()
  }, [onWidth, count, maxW])

  const startWake = () => {
    if (!hoverOpen) return
    window.clearTimeout(wake.current)
    wake.current = window.setTimeout(() => onOpen('hover'), NEKO_WAKE_MS)
  }
  const stopWake = () => window.clearTimeout(wake.current)

  return (
    <div className="flex h-full items-center justify-center">
      <div
        ref={contentRef}
        className="flex w-max items-center pr-2 pl-2.5"
        onPointerDown={(event) => {
          downOnItem.current = Boolean((event.target as Element).closest(DOCK_ITEM))
        }}
        onClick={(event) => {
          // clicar num vão (fora dos botões) abre o painel; clique que começou num app ou botão nunca abre
          if (downOnItem.current || (event.target as Element).closest(DOCK_ITEM)) return
          onOpen()
        }}
      >
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-dock-item
            title={game ? 'Modo Jogo ativo' : [NEKO_NAME, MOODS[mood].label, nekoHint].filter(Boolean).join(' · ')}
            aria-label="Abrir o painel"
            onClick={() => onOpen()}
            onPointerEnter={startWake}
            onPointerLeave={stopWake}
            className="grid h-9 min-w-9 place-items-center rounded-full px-1 transition hover:bg-white/[0.07]"
          >
            {game ? <Gamepad2 size={18} className="text-emerald-400" /> : <Neko mood={mood} look={look} size={24} animated={false} title="" />}
          </button>
          <div ref={noticeRef} className="flex shrink-0">
            {notice?.(noticeMax)}
          </div>
          <DockButton
            label={appsOn ? 'Apps: buscar e fixados' : 'Iniciar do Windows'}
            hint={canTaskbar ? `${appsOn ? 'Apps: buscar e fixados' : 'Iniciar do Windows'} (botão direito: menu do Windows)` : undefined}
            onClick={() => (appsOn ? onOpenPart('apps', { keyboard: true }) : pressKey('start'))}
            onContextMenu={
              canTaskbar
                ? (event) => {
                    // Win+X: o menu de energia do Windows abre por cima; os cartões do notch fecham antes
                    event.preventDefault()
                    event.stopPropagation()
                    onDesktop?.()
                    pressKey('powerMenu')
                  }
                : undefined
            }
          >
            <Grid2x2 size={15} />
          </DockButton>
          {canTaskbar && (
            <DockButton label="Visão de tarefas" onClick={() => pressKey('taskview')}>
              <PanelsTopLeft size={15} />
            </DockButton>
          )}
          {list.length > 0 && <Separator />}
        </div>

        <div
          ref={middleRef}
          className="flex shrink-0 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ width: shown * DOCK_SLOT_W }}
          onWheel={(event) => {
            // a roda do mouse rola o dock para os lados (e fecha a prévia das janelas)
            onAppHover(null, 0)
            const el = event.currentTarget
            el.scrollLeft += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
          }}
        >
          {list.map((app) => (
            <DockSlot key={app.key} app={app} icon={app.icon ? icons.get(app.icon) : undefined} toasts={toastsOn ? (badges.get(app.key) ?? 0) : 0} foreground={foreground} actions={actions} onMenu={onAppMenu} onHover={onAppHover} />
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <Separator />
          <div className="flex items-center gap-2.5 empty:hidden">
            <ClosedChips {...chips} docked />
          </div>
          <div className="flex items-center gap-0.5">
            {canTray && (
              <DockButton
                label="Bandeja"
                active={trayOpen}
                onClick={(event) => {
                  const r = event.currentTarget.getBoundingClientRect()
                  onTrayMenu(r.x + r.width / 2)
                }}
                width={22}
              >
                <ChevronUp size={14} />
              </DockButton>
            )}
            {options.status && status && <DockStatusIcons status={status} onClick={() => onOpenPart('device')} />}
            {options.status && status?.kb && <DockKeyboard kb={status.kb} />}
          </div>
          {chips.items.time && <DockClock seconds={chips.items.seconds} date={options.date} onClick={() => onOpenPart('calendar')} />}
          <div className="flex items-center">
            <DockButton label={unread > 0 ? `Avisos do notch (${unread} ${unread === 1 ? 'novo' : 'novos'})` : 'Avisos do notch'} onClick={() => onOpenPart('notices')}>
              <span className="relative grid place-items-center">
                <Bell size={14} />
                {unread > 0 && <span className="absolute -top-0.5 -right-0.5 size-[6px] rounded-full bg-amber-300 ring-2 ring-[color:var(--bg-mid,#0d0d12)]" />}
              </span>
            </DockButton>
            <button
              type="button"
              data-dock-item
              title="Área de trabalho"
              aria-label="Mostrar a área de trabalho"
              onClick={() => {
                onDesktop?.()
                pressKey('desktop')
              }}
              className="group grid h-8 w-2.5 place-items-center"
            >
              <span className="h-5 w-px bg-white/15 transition-all group-hover:w-[3px] group-hover:rounded-full group-hover:bg-white/50" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

const Separator = () => <span className="mx-1.5 h-[18px] w-px shrink-0 bg-white/10" />

function DockButton({
  label,
  hint,
  onClick,
  onContextMenu,
  children,
  width = 28,
  active = false,
}: {
  label: string
  /** dica ao passar o mouse, se for mais longa que o nome do botão */
  hint?: string
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
  onContextMenu?: (event: MouseEvent<HTMLButtonElement>) => void
  children: ReactNode
  width?: number
  active?: boolean
}) {
  return (
    <button
      type="button"
      data-dock-item
      title={hint ?? label}
      aria-label={label}
      aria-pressed={active || undefined}
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={`grid h-8 shrink-0 place-items-center rounded-lg transition hover:bg-white/10 hover:text-white active:scale-95 ${active ? 'bg-white/[0.14] text-white' : 'text-white/65'}`}
      style={{ width }}
    >
      {children}
    </button>
  )
}

interface DockSlotProps {
  app: DockApp
  icon?: string
  /** notificações pendentes do app (do host); o número do título da janela vale mais quando existe */
  toasts: number
  foreground: string | null
  actions: DockApi['actions']
  onMenu: (key: string, x: number) => void
  onHover: (key: string | null, x: number) => void
}

// Uma vaga de app: clique alterna (abre / foca / minimiza), Shift+clique e meio abrem outra instância, direito abre o menu.
// Arquivo arrastado e parado em cima traz a janela do app para a frente (soltar aqui não faz nada: useDropGuard)
function DockSlot({ app, icon, toasts, foreground, actions, onMenu, onHover }: DockSlotProps) {
  const state = dockIndicator(app, foreground)
  const badge = appBadge(app, toasts)
  const dragTimer = useRef<number | undefined>(undefined)
  const stopDrag = () => window.clearTimeout(dragTimer.current)
  useEffect(() => stopDrag, [])
  return (
    <button
      type="button"
      data-dock-item
      onDragEnter={(event) => {
        if (!app.windows.length || !event.dataTransfer.types.includes('Files')) return
        stopDrag()
        const id = app.windows[0].id // a primeira janela é a mais recente
        dragTimer.current = window.setTimeout(() => actions.window(id, 'focus'), DRAG_FOCUS_MS)
      }}
      onDragLeave={stopDrag}
      onDrop={stopDrag}
      // com janelas, quem mostra o que há no app é a prévia (a dica nativa ficaria por cima dela)
      title={app.windows.length ? undefined : dockAppTitle(app, toasts)}
      aria-label={dockAppTitle(app, toasts)}
      onClick={(event) => (event.shiftKey && app.launchable ? actions.launch(app.key) : actions.click(app.key))}
      onPointerEnter={(event) => {
        const r = event.currentTarget.getBoundingClientRect()
        onHover(app.key, r.x + r.width / 2)
      }}
      onPointerLeave={() => onHover(null, 0)}
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault()
      }}
      onAuxClick={(event) => {
        if (event.button === 1 && app.launchable) actions.launch(app.key)
      }}
      onContextMenu={(event) => {
        // o menu do app não é o menu rápido do notch
        event.preventDefault()
        event.stopPropagation()
        const r = event.currentTarget.getBoundingClientRect()
        onMenu(app.key, r.x + r.width / 2)
      }}
      className="relative grid h-9 shrink-0 place-items-center rounded-lg transition hover:bg-white/10 active:scale-95"
      style={{ width: DOCK_SLOT_W }}
    >
      {icon ? (
        <img src={icon} alt="" draggable={false} className="size-[22px] object-contain" />
      ) : (
        <span className="grid size-[22px] place-items-center rounded-md bg-white/10 text-[11px] font-bold text-white/70">{app.name.slice(0, 1).toUpperCase()}</span>
      )}
      {state !== 'none' && (
        <span
          className={`absolute bottom-[1.5px] left-1/2 h-[2px] -translate-x-1/2 rounded-full ${
            state === 'focus' ? 'w-3.5 bg-white' : state === 'open' ? 'w-2 bg-white/50' : 'w-2 bg-white/20'
          }`}
        />
      )}
      {badge.count !== null ? (
        // número de não lidos (do título); piscando, o selo fica âmbar
        <span
          className={`absolute top-[2px] right-[2px] grid h-[14px] min-w-[14px] place-items-center rounded-full px-[3px] text-[9px] leading-none font-bold tabular-nums ring-2 ring-[color:var(--bg-mid,#0d0d12)] ${
            badge.flashing ? 'bg-amber-300 text-black' : 'bg-rose-500 text-white'
          }`}
        >
          {badgeLabel(badge.count)}
        </span>
      ) : (
        dockFlashing(app) && <span className="absolute top-[3px] right-[4px] size-[5px] rounded-full bg-amber-300" />
      )}
    </button>
  )
}

// Rede, som e bateria: um botão só (abre a aba Note)
function DockStatusIcons({ status, onClick }: { status: DockStatus; onClick: () => void }) {
  // Volume que a roda já pediu e o host ainda não confirmou (vários passos seguidos partem do último, não do status velho)
  const asked = useRef<number | null>(null)
  useEffect(() => {
    asked.current = null
  }, [status.volume])
  const Net = status.net === 'wifi' ? Wifi : status.net === 'cable' ? Cable : WifiOff
  const Vol = status.muted ? VolumeX : (status.volume ?? 0) < 40 ? Volume1 : Volume2
  const low = status.battery !== null && status.battery <= 20 && !status.charging
  const Bat = status.charging ? BatteryCharging : low ? BatteryLow : Battery
  return (
    <button
      type="button"
      data-dock-item
      title={dockStatusTitle(status)}
      aria-label="Rede, som e bateria"
      onClick={onClick}
      onWheel={(event) => {
        if (status.volume === null) return
        const from = asked.current ?? status.volume
        const to = nextVolume(from, event.deltaY)
        if (to === from) return
        asked.current = to
        send({ type: 'volume', value: to })
      }}
      className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-1.5 text-white/70 transition hover:bg-white/10 hover:text-white active:scale-95"
    >
      <Net size={14} className={status.net === 'none' ? 'text-white/35' : undefined} />
      {status.volume !== null && <Vol size={14} className={status.muted ? 'text-white/35' : undefined} />}
      {status.battery !== null && (
        <span className={`flex items-center gap-0.5 ${low ? 'text-rose-300' : ''}`}>
          <Bat size={14} />
          <span className="text-[11px] font-semibold tabular-nums">{status.battery}%</span>
        </span>
      )}
    </button>
  )
}

// Indicador do teclado ("ABNT", "US"): só com mais de um layout instalado; clicar troca para o próximo (na janela em primeiro plano)
function DockKeyboard({ kb }: { kb: NonNullable<DockStatus['kb']> }) {
  const label = dockKeyboardLabel(kb)
  const name = kb.layouts.find((l) => l.id === kb.current)?.name
  return (
    <button
      type="button"
      data-dock-item
      title={`Teclado: ${name || label} (clique troca)`}
      aria-label={`Teclado ${label}: trocar o layout`}
      onClick={() => {
        const id = nextLayout(kb)
        if (id) send({ type: 'kbLayout', id })
      }}
      className="grid h-8 shrink-0 place-items-center rounded-lg px-1.5 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 hover:text-white active:scale-95"
    >
      {label}
    </button>
  )
}

// Hora (e data embaixo): só este trecho redesenha a cada minuto (ou segundo). Clique abre a Agenda; a dica tem a data por extenso
function DockClock({ seconds, date, onClick }: { seconds: boolean; date: boolean; onClick: () => void }) {
  const now = useClock(seconds ? 1000 : 60_000)
  const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined })
  return (
    <button
      type="button"
      data-dock-item
      title={now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      aria-label="Abrir a Agenda"
      onClick={onClick}
      className="-mx-1 flex h-8 shrink-0 flex-col items-end justify-center rounded-lg px-1 leading-none transition hover:bg-white/10 active:scale-95"
    >
      <span className="text-[12.5px] font-semibold tracking-wide text-white/90 tabular-nums">{time}</span>
      {date && <span className="mt-[3px] text-[10px] font-medium text-white/50 tabular-nums">{dockDate(now)}</span>}
    </button>
  )
}
