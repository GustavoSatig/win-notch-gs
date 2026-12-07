import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Battery, BatteryCharging, BatteryLow, Bell, Cable, ChevronUp, Gamepad2, Grid2x2, Volume1, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react'
import { Neko } from './neko'
import { ClosedChips, type ClosedChipsProps } from './closed-pill'
import { send } from '../lib/bridge'
import { requestAppIcons, useAppIcons } from '../lib/app-icons'
import { DOCK_MAX_W, DOCK_MIN_SLOTS, DOCK_MORE_W, DOCK_NOTICE_MAX_W, DOCK_NOTICE_MIN_W, DOCK_SLOT_W, dockAppTitle, dockDate, dockFlashing, dockIndicator, dockSlots, dockStatusTitle, type DockApp, type DockStatus } from '../lib/dock'
import { MOODS, type Mood } from '../lib/moods'
import { NEKO_NAME, type NekoLook } from '../lib/neko'
import type { DockSettings } from '../lib/settings'
import type { TaskbarKey } from '../lib/taskbar'
import { useClock } from '../hooks/use-clock'
import type { DockApi } from '../hooks/use-dock'

const NEKO_WAKE_MS = 300 // parar o mouse na zona do Neko abre o painel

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
  onOpen: () => void
  /** "+N": abre a aba Apps */
  onMore: () => void
  /** botões que abrem partes do próprio notch, no lugar do Iniciar e das telas do Windows */
  onOpenPart: (part: DockPart) => void
  /** botão direito num app: chave e centro do ícone (px da janela) */
  onAppMenu: (key: string, x: number) => void
}

const pressKey = (key: TaskbarKey) => send({ type: 'taskbarKey', key })

/** apps = busca e fixados (no lugar do Iniciar); device = aba Note (rede, som, bateria); notices = central de avisos do notch */
export type DockPart = 'apps' | 'device' | 'notices'

// Dock dentro do notch fechado: Neko (abre o painel), Iniciar, apps fixados e abertos, chips, status, hora e data
export function DockBar({ dock, options, chips, mood, look, nekoHint, game, hoverOpen, notice, onWidth, onOpen, onMore, onOpenPart, onAppMenu }: DockBarProps) {
  const { apps, foreground, status, actions } = dock
  const icons = useAppIcons()
  const contentRef = useRef<HTMLDivElement>(null)
  const middleRef = useRef<HTMLDivElement>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  const [chrome, setChrome] = useState(0)
  const [noticeMax, setNoticeMax] = useState(DOCK_NOTICE_MAX_W)
  const wake = useRef<number | undefined>(undefined)

  const list = options.openApps ? apps : apps.filter((a) => a.pinned)
  const { shown, hidden } = dockSlots(list.length, chrome)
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
      const minMiddle = Math.min(count, DOCK_MIN_SLOTS) * DOCK_SLOT_W + (count > DOCK_MIN_SLOTS ? DOCK_MORE_W : 0)
      setNoticeMax(Math.min(DOCK_NOTICE_MAX_W, Math.max(DOCK_NOTICE_MIN_W, DOCK_MAX_W - (rest - noticeEl.offsetWidth) - minMiddle)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(content)
    return () => observer.disconnect()
  }, [onWidth, count])

  const startWake = () => {
    if (!hoverOpen) return
    window.clearTimeout(wake.current)
    wake.current = window.setTimeout(onOpen, NEKO_WAKE_MS)
  }
  const stopWake = () => window.clearTimeout(wake.current)

  return (
    <div className="flex h-full items-center justify-center">
      <div
        ref={contentRef}
        className="flex w-max items-center pr-2 pl-2.5"
        onClick={(event) => {
          // clicar num vão (fora dos botões) abre o painel
          if (!(event.target as Element).closest('button, [data-dock-item]')) onOpen()
        }}
      >
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-dock-item
            title={game ? 'Modo Jogo ativo' : [NEKO_NAME, MOODS[mood].label, nekoHint].filter(Boolean).join(' · ')}
            aria-label="Abrir o painel"
            onClick={onOpen}
            onPointerEnter={startWake}
            onPointerLeave={stopWake}
            className="grid h-9 min-w-9 place-items-center rounded-full px-1 transition hover:bg-white/[0.07]"
          >
            {game ? <Gamepad2 size={18} className="text-emerald-400" /> : <Neko mood={mood} look={look} size={24} animated={false} title="" />}
          </button>
          <div ref={noticeRef} className="flex shrink-0">
            {notice?.(noticeMax)}
          </div>
          <DockButton label="Apps: buscar e fixados" onClick={() => onOpenPart('apps')}>
            <Grid2x2 size={15} />
          </DockButton>
          {list.length > 0 && <Separator />}
        </div>

        <div ref={middleRef} className="flex shrink-0 items-center" style={{ width: shown * DOCK_SLOT_W + (hidden > 0 ? DOCK_MORE_W : 0) }}>
          {list.slice(0, shown).map((app) => (
            <DockSlot key={app.key} app={app} icon={app.icon ? icons.get(app.icon) : undefined} foreground={foreground} actions={actions} onMenu={onAppMenu} />
          ))}
          {hidden > 0 && (
            <button
              type="button"
              data-dock-item
              title={`Mais ${hidden} ${hidden === 1 ? 'app' : 'apps'}: abre a aba Apps`}
              onClick={onMore}
              className="grid h-8 shrink-0 place-items-center rounded-lg text-[11.5px] font-semibold text-white/60 tabular-nums transition hover:bg-white/10 hover:text-white"
              style={{ width: DOCK_MORE_W }}
            >
              +{hidden}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <Separator />
          <div className="flex items-center gap-2.5 empty:hidden">
            <ClosedChips {...chips} docked />
          </div>
          <div className="flex items-center gap-0.5">
            <DockButton label="Ícones ocultos (Win+B)" onClick={() => pressKey('tray')} width={22}>
              <ChevronUp size={14} />
            </DockButton>
            {options.status && status && <DockStatusIcons status={status} onClick={() => onOpenPart('device')} />}
          </div>
          {chips.items.time && <DockClock seconds={chips.items.seconds} date={options.date} />}
          <div className="flex items-center">
            <DockButton label="Avisos do notch" onClick={() => onOpenPart('notices')}>
              <Bell size={14} />
            </DockButton>
            <button
              type="button"
              data-dock-item
              title="Mostrar a área de trabalho (Win+D)"
              aria-label="Mostrar a área de trabalho"
              onClick={() => pressKey('desktop')}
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

function DockButton({ label, onClick, children, width = 28 }: { label: string; onClick: () => void; children: ReactNode; width?: number }) {
  return (
    <button
      type="button"
      data-dock-item
      title={label}
      aria-label={label}
      onClick={onClick}
      className="grid h-8 shrink-0 place-items-center rounded-lg text-white/65 transition hover:bg-white/10 hover:text-white active:scale-95"
      style={{ width }}
    >
      {children}
    </button>
  )
}

interface DockSlotProps {
  app: DockApp
  icon?: string
  foreground: string | null
  actions: DockApi['actions']
  onMenu: (key: string, x: number) => void
}

// Uma vaga de app: clique alterna (abre / foca / minimiza), meio abre outra instância, direito abre o menu
function DockSlot({ app, icon, foreground, actions, onMenu }: DockSlotProps) {
  const state = dockIndicator(app, foreground)
  return (
    <button
      type="button"
      data-dock-item
      title={dockAppTitle(app)}
      aria-label={dockAppTitle(app)}
      onClick={() => actions.click(app.key)}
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
      {dockFlashing(app) && <span className="absolute top-[3px] right-[4px] size-[5px] rounded-full bg-amber-300" />}
    </button>
  )
}

// Rede, som e bateria: um botão só (Win+A, configurações rápidas)
function DockStatusIcons({ status, onClick }: { status: DockStatus; onClick: () => void }) {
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

// Hora (e data embaixo): só este trecho redesenha a cada minuto (ou segundo)
function DockClock({ seconds, date }: { seconds: boolean; date: boolean }) {
  const now = useClock(seconds ? 1000 : 60_000)
  const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined })
  return (
    <div className="flex shrink-0 flex-col items-end leading-none">
      <span className="text-[12.5px] font-semibold tracking-wide text-white/90 tabular-nums">{time}</span>
      {date && <span className="mt-[3px] text-[10px] font-medium text-white/50 tabular-nums">{dockDate(now)}</span>}
    </div>
  )
}
