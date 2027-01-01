import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { AppWindow, Bell, ChevronUp, Ellipsis, Gamepad2, LayoutGrid, Usb } from 'lucide-react'
import { Neko } from './neko'
import { SilenceChip } from './silence-chip'
import { DesktopSwitcher } from './desktop-switcher'
import { ChipNode, FixedChips, FocusCountdown, TimerCountdown, type ClosedChipsProps, type ItemSlot } from './closed-pill'
import { KeyboardLayout, StatusIcons } from './status-icons'
import { FileDropHint } from './file-drop-hint'
import { onHostMessage, send } from '../lib/bridge'
import { requestAppIcons, useAppIcons } from '../lib/app-icons'
import { DOCK_MIN_SLOTS, DOCK_NOTICE_MAX_W, DOCK_NOTICE_MIN_W, DOCK_SLOT_W, DRAG_FOCUS_MS, PIN_DRAG_CLICK_GUARD_MS, PIN_DRAG_THRESHOLD, PIN_MOVE_GUARD_MS, applyPinOrder, dockAppTitle, dockDate, dockFlashing, dockIndicator, dockMaxWidth, dockOrder, dockSlots, digitSlotCount, slotApp, dragShift, dragTarget, pinMoveFor, reorderPinned, type DockApp, type DockEdge } from '../lib/dock'
import { dockOverflow } from '../lib/dock-overflow'
import { MAGNIFY_MS, magnifyActive, magnifyTransform } from '../lib/dock-magnify'
import { appBadge, badgeLabel } from '../lib/dock-badge'
import { closedClockSeconds } from '../lib/closed-clock'
import { MOODS, type Mood } from '../lib/moods'
import { DOCK_TRAY_W, dockTrayFit, dockTrayItems, trayTitle, type TrayItem } from '../lib/tray'
import { NEKO_NAME, type NekoLook } from '../lib/neko'
import type { DockSettings } from '../lib/settings'
import type { TaskbarKey } from '../lib/taskbar'
import { useClock } from '../hooks/use-clock'
import type { DockApi } from '../hooks/use-dock'
import type { TrayApi } from '../hooks/use-tray'
import { useCan } from '../hooks/use-capabilities'
import { useMotionLevel } from '../hooks/use-motion-level'
import { useDrives } from '../hooks/use-drives'
import { useSurfaceView } from '../hooks/use-surface-window'
import { onSurfaceEvent } from '../lib/surface-docs'
import { dockUsbTitle } from '../lib/system-icons'
import type { PanelTarget } from '../lib/shell'
import { bellLabel, isChipId, type ItemId } from '../lib/surface-items'

const NEKO_WAKE_MS = 300 // parar o mouse na zona do Neko abre o painel
const DOCK_ITEM = 'button, [data-dock-item]' // apps e botões do dock (clicar neles não abre o painel)

interface DockBarProps {
  dock: DockApi
  options: DockSettings
  /** mesmos chips do notch fechado do topo; `slots` diz o que o dock mostra e em que ordem (lib/surface-items.ts) */
  chips: ClosedChipsProps
  /** sem os itens fixos (privacidade, microfone, tela vista e a contagem do foco): na janela do dock de "Os dois" eles são do notch e não rodam aqui */
  noFixed?: boolean
  /** o módulo Apps está ligado: o botão ⊞ abre a busca de apps; sem ele abre o menu de energia */
  appsModule?: boolean
  /** botão ⊞ com o botão direito (e sem o módulo Apps): abre o menu de energia embaixo dele, centrado neste ponto (px da janela) */
  onPowerMenu?: (x: number) => void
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
  /** botões que abrem partes do próprio notch (keyboard: abre pronto para digitar) */
  onOpenPart: (part: DockPart, opts?: { keyboard?: boolean }) => void
  /** clique no selo de notificações de um app (ou "Notificações" no menu dele): abre os Avisos na seção Windows, só com as notificações desse app (chave do app no dock) */
  onOpenNotifs?: (key: string) => void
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
  /** ícones promovidos da bandeja do Windows, à vista antes do "^" (vazio = opção desligada, host sem bandeja ou Modo Jogo); só cabem os que a largura deixa */
  trayIcons: TrayItem[]
  /** ações dos ícones da bandeja (clique abre o app; botão direito: menu do app, ou a Bandeja do Windows sem os dados dele) */
  trayActions: TrayApi['actions']
  /** avisos do notch ainda não vistos (ponto âmbar no sino) */
  unread: number
  /** "…": abre o cartão com os apps que não couberam na barra, centrado neste ponto (px da janela) */
  onOverflow?: (x: number) => void
  /** o cartão do "…" está aberto (o botão fica destacado) */
  overflowOpen?: boolean
  /** quais apps ficaram de fora da barra (chaves, na ordem da lista); a lista vazia = tudo cabe. O notch dimensiona o cartão com isto */
  onOverflowKeys?: (keys: string[]) => void
  /** um ícone está sendo arrastado (esconder sozinho espera; os ícones que crescem desligam) */
  onDragging?: (on: boolean) => void
  /** borda do dock: os ícones que crescem sobem para o lado de dentro da tela */
  edge?: DockEdge
  /** prévia dos Ajustes (components/surface-preview.tsx): não pede ícones ao host nem mostra o realce de arquivo arrastado; as outras mensagens já não saem (a prévia desliga as capacidades que as mandam) */
  preview?: boolean
}

// Barras de dock montadas agora, da mais antiga à mais nova (Win+1…9: só a última responde)
const slotOwners: object[] = []

const pressKey = (key: TaskbarKey) => send({ type: 'taskbarKey', key })

/** Centro horizontal (px da janela) do botão: o menu abre embaixo dele */
const centerOf = (el: HTMLElement) => {
  const r = el.getBoundingClientRect()
  return r.x + r.width / 2
}

// A parte do dock que vem depois dos apps, em corridas de itens do mesmo grupo: cada grupo mantém o espaçamento que sempre teve
// (chips: 10 px; bandeja e status: 2 px; hora e data: um bloco só; sino e canto: juntos). O Neko, o ⊞ e os apps ficam à esquerda
type RunKind = 'chips' | 'sys' | 'clock' | 'end'
interface Run {
  kind: RunKind
  slots: ItemSlot[]
}
const runKind = (id: ItemId): RunKind => (isChipId(id) ? 'chips' : id === 'trayIcons' || id === 'tray' || id === 'status' ? 'sys' : id === 'time' || id === 'date' ? 'clock' : 'end')
function groupRuns(slots: readonly ItemSlot[]): Run[] {
  const runs: Run[] = []
  for (const slot of slots) {
    const kind = runKind(slot.id)
    const last = runs[runs.length - 1]
    if (last && last.kind === kind) last.slots.push(slot)
    else runs.push({ kind, slots: [slot] })
  }
  return runs
}

/** Destinos dos botões do dock: apps = busca e fixados; device = aba Note (rede, som, bateria); notices = central de avisos; calendar = Agenda (hora) */
export type DockPart = PanelTarget

// Dock dentro do notch fechado: Neko (abre o painel), apps fixados e abertos, chips, status, hora e data
export function DockBar({ dock, options, chips, noFixed = false, appsModule = true, onPowerMenu, mood, look, nekoHint, game, hoverOpen, notice, onWidth, onOpen, onOpenPart, onOpenNotifs, onAppMenu, onAppHover, onTrayMenu, trayOpen, trayIcons, trayActions, unread, onDesktop, onOverflow, overflowOpen = false, onOverflowKeys, onDragging, edge = 'bottom', preview = false }: DockBarProps) {
  const { apps, foreground, status, badges, launching, actions } = dock
  const level = useMotionLevel()
  const icons = useAppIcons()
  const canTray = useCan('tray')
  const drives = useDrives() // unidades removíveis: o ícone USB abre o menu do "^", onde ficam as unidades e o Ejetar
  // Notificações pendentes por app (o host só lê com a capacidade e o ajuste ligados, mas a interface também respeita os dois)
  const toastsOn = useCan('dockBadges') && options.notifications
  const canFeed = useCan('notifList') // a lista das notificações do Windows nos Avisos: o selo vira botão para ela
  const contentRef = useRef<HTMLDivElement>(null)
  const middleRef = useRef<HTMLDivElement>(null)
  const trayRef = useRef<HTMLDivElement>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  const [chrome, setChrome] = useState(0)
  const [trayBase, setTrayBase] = useState(0) // o resto do dock sem os ícones da bandeja (decide quantos deles cabem)
  const [noticeMax, setNoticeMax] = useState(DOCK_NOTICE_MAX_W)
  // Largura útil da janela (muda com o tamanho P, M ou G): o dock nunca passa dela
  const viewW = useSurfaceView().w
  const maxW = dockMaxWidth(viewW)
  const wake = useRef<number | undefined>(undefined)
  // O botão apertado foi um item do dock? (a lista pode mudar entre apertar e soltar: aí o clique cai no contêiner)
  const downOnItem = useRef(false)

  // Arrastar um fixado: o ícone segue o ponteiro, as outras vagas abrem espaço (drag = qual e para onde) e, ao soltar, a ordem nova
  // fica na tela (pending, valendo só para a lista de apps em que foi feita) até o host confirmar com a lista dele
  const [drag, setDrag] = useState<{ key: string; to: number } | null>(null)
  const [pending, setPending] = useState<{ base: DockApp[]; keys: string[] } | null>(null)
  const pendingTimer = useRef<number | undefined>(undefined)
  const shownApps = pending && pending.base === apps ? applyPinOrder(apps, pending.keys) : apps

  // Com "Abertos primeiro" os apps com janela vêm antes dos fechados (a ordem de cada grupo não muda); o que não cabe vai para o cartão do "…"
  // O item "Apps" desligado tira a lista inteira (a barra fica só com o resto)
  const slots = chips.slots
  const slotOn = (id: ItemId) => slots.some((s) => s.id === id && s.on)
  const appsOn = slotOn('apps')
  const list = useMemo(() => (appsOn ? dockOrder(options.openApps ? shownApps : shownApps.filter((a) => a.pinned), options.openFirst) : []), [shownApps, options.openApps, options.openFirst, appsOn])
  const { shown } = dockSlots(list.length, chrome, maxW)
  const count = list.length
  // Os apps que não cabem vão para o cartão do "…" (no lugar da rolagem); o app em foco e os que piscam sobem para a barra
  const { bar, hidden } = useMemo(() => dockOverflow(list, shown, foreground), [list, shown, foreground])
  const overflowing = hidden.length > 0
  const dragFrom = drag ? bar.findIndex((a) => a.key === drag.key) : -1
  // Ícones que crescem: o ícone sob o mouse e os vizinhos; desligado no movimento reduzido, no Modo Jogo e arrastando
  const [hoverKey, setHoverKey] = useState<string | null>(null)
  const magnify = magnifyActive({ on: options.magnify, level, game, dragging: drag !== null })
  const hoverAt = magnify && hoverKey ? bar.findIndex((a) => a.key === hoverKey) : null
  // Ícones da bandeja: os promovidos, até onde a largura deixa (as vagas mínimas de app e o resto do dock têm prioridade); o "^" fica sempre
  const trayShown = dockTrayItems(trayIcons, dockTrayFit(maxW, trayBase, count))

  // Win+1…9: o host conta a vaga N só se ela está à vista; o pedido (shellOpen slot) faz o mesmo que o clique nela, na ordem que aparece.
  // Só os apps da barra contam (a vaga 1 é o primeiro app); o "…" e os apps do cartão ficam de fora
  const canWinKey = useCan('winKey')
  const slotsVisible = digitSlotCount(bar.length)
  const slotView = useRef({ list: bar, shown: bar.length, actions })
  useEffect(() => {
    slotView.current = { list: bar, shown: bar.length, actions }
  })
  useEffect(() => {
    if (canWinKey) send({ type: 'dockSlots', visible: slotsVisible })
  }, [canWinKey, slotsVisible])
  useEffect(() => {
    if (!canWinKey) return
    // Só a barra montada por último responde (na troca Neko ↔ dock a anterior ainda pode estar saindo); a última a sair devolve Win+N ao Windows
    const token = {}
    slotOwners.push(token)
    const off = onHostMessage((message) => {
      if (message.type !== 'shellOpen' || message.part !== 'slot' || slotOwners[slotOwners.length - 1] !== token) return
      const view = slotView.current
      const app = slotApp(view.list, view.shown, message.index)
      if (app) view.actions.click(app.key)
    })
    return () => {
      off()
      slotOwners.splice(slotOwners.indexOf(token), 1)
      if (!slotOwners.length) send({ type: 'dockSlots', visible: 0 })
    }
  }, [canWinKey])

  // Pede só os ícones que ainda não chegaram (o pedido repete se a interface recarregou)
  useEffect(() => {
    if (!preview) requestAppIcons(list.map((a) => a.icon))
  }, [list, icons, preview])
  useEffect(() => {
    if (!preview) requestAppIcons(trayShown.map((i) => i.icon))
  }, [trayShown, icons, preview])
  // Avisa o notch quais apps ficaram de fora (ele dimensiona o cartão do "…"); ao sair da tela, nenhum
  useEffect(() => {
    onOverflowKeys?.(hidden.map((a) => a.key))
    return () => onOverflowKeys?.([])
  }, [hidden, onOverflowKeys])
  const dragging = drag !== null
  useEffect(() => {
    onDragging?.(dragging)
    return () => onDragging?.(false)
  }, [dragging, onDragging])
  useEffect(
    () => () => {
      window.clearTimeout(wake.current)
      window.clearTimeout(pendingTimer.current)
    },
    [],
  )

  // O arrasto anda pelas vagas da barra (a lista inteira, quando tudo cabe); ao soltar, a vaga vira a posição na lista inteira
  const onDragMove = (key: string, dx: number) => {
    const from = bar.findIndex((a) => a.key === key)
    if (from < 0) return
    const to = dragTarget(from, dx, bar.length)
    setDrag((d) => (d && d.key === key && d.to === to ? d : { key, to }))
  }
  const onDragEnd = (key: string, dx: number, commit: boolean) => {
    setDrag(null)
    const from = list.findIndex((a) => a.key === key)
    if (!commit || from < 0) return
    const target = bar[dragTarget(bar.findIndex((a) => a.key === key), dx, bar.length)]
    const to = target ? list.findIndex((a) => a.key === target.key) : -1
    const move = to < 0 ? null : pinMoveFor(list, from, to)
    if (!move) return
    const keys = apps.filter((a) => a.pinned).map((a) => a.key)
    setPending({ base: apps, keys: reorderPinned(keys, move.key, move.before) })
    window.clearTimeout(pendingTimer.current)
    pendingTimer.current = window.setTimeout(() => setPending(null), PIN_MOVE_GUARD_MS) // o host recusou (não respondeu): volta à ordem dele
    actions.move(move.key, move.before)
  }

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
      setTrayBase(rest - (trayRef.current?.offsetWidth ?? 0))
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

  // A cauda: tudo o que vem depois dos apps, na ordem dos Ajustes
  const dockedChips = { ...chips, docked: true }
  const tailRuns = groupRuns(slots.filter((s) => s.id !== 'neko' && s.id !== 'windows' && s.id !== 'apps'))
  const firstChips = tailRuns.findIndex((r) => r.kind === 'chips')
  const firstClock = tailRuns.findIndex((r) => r.kind === 'clock')
  const renderRun = (run: Run, index: number): ReactNode => {
    const key = `${run.kind}-${run.slots[0].id}`
    if (run.kind === 'chips') {
      return (
        <div key={key} className="flex items-center gap-2.5 empty:hidden">
          {index === firstChips && !noFixed && <FixedChips onScreenView={chips.onScreenView} />}
          {run.slots.map(({ id, on }) => (
            <Fragment key={id}>
              {on && isChipId(id) && <ChipNode id={id} {...dockedChips} />}
              {id === 'fps' && !noFixed && chips.focus && <FocusCountdown focus={chips.focus} />}
              {id === 'fps' && !noFixed && <TimerCountdown />}
              {id === 'fps' && !noFixed && <SilenceChip onOpen={() => onOpenPart('notices')} />}
            </Fragment>
          ))}
        </div>
      )
    }
    if (run.kind === 'sys') {
      return (
        <div key={key} className="flex items-center gap-0.5">
          {run.slots.map(({ id, on }) => {
            if (!on) return null
            if (id === 'trayIcons') {
              return (
                <div key={id} ref={trayRef} className="flex items-center empty:hidden">
                  {trayShown.map((item) => (
                    <DockTrayIcon
                      key={item.id}
                      item={item}
                      icon={item.icon ? icons.get(item.icon) : undefined}
                      onOpen={() => {
                        if (item.open === 'note') onOpenPart('device')
                        else if (item.open === 'none') trayActions.windows()
                        else trayActions.open(item.id)
                      }}
                      onMenu={() => (item.menu ? trayActions.menu(item.id) : trayActions.windows())}
                    />
                  ))}
                </div>
              )
            }
            if (id === 'tray') {
              return (
                <Fragment key={id}>
                  {canTray && drives.items.length > 0 && (
                    <DockButton label={dockUsbTitle(drives.items.length)} active={trayOpen} onClick={(event) => onTrayMenu(centerOf(event.currentTarget))} width={24}>
                      <Usb size={14} />
                    </DockButton>
                  )}
                  {canTray && (
                    <DockButton label="Bandeja" active={trayOpen} onClick={(event) => onTrayMenu(centerOf(event.currentTarget))} width={22}>
                      <ChevronUp size={14} />
                    </DockButton>
                  )}
                </Fragment>
              )
            }
            return (
              <Fragment key={id}>
                {status && <StatusIcons status={status} onClick={() => onOpenPart('device')} />}
                {status?.kb && <KeyboardLayout kb={status.kb} />}
              </Fragment>
            )
          })}
        </div>
      )
    }
    if (run.kind === 'clock') {
      // hora e data são um bloco só (a data embaixo da hora), no lugar de quem vier primeiro
      const timeOn = slotOn('time')
      const dateOn = slotOn('date')
      if (index !== firstClock || (!timeOn && !dateOn)) return null
      return <DockClock key={key} seconds={closedClockSeconds(chips.items.seconds, game, preview ? null : chips.power)} time={timeOn} date={dateOn} onClick={() => onOpenPart('calendar')} />
    }
    return (
      <div key={key} className="flex items-center">
        {run.slots.map(({ id, on }) => {
          if (!on) return null
          if (id === 'bell') {
            return (
              <DockButton key={id} label={bellLabel(unread)} onClick={() => onOpenPart('notices')}>
                <span className="relative grid place-items-center">
                  <Bell size={14} />
                  {unread > 0 && <span className="absolute -top-0.5 -right-0.5 size-[6px] rounded-full bg-amber-300 ring-2 ring-[color:var(--bg-mid,#0d0d12)]" />}
                </span>
              </DockButton>
            )
          }
          return (
            <button
              key={id}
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
          )
        })}
      </div>
    )
  }

  return (
    <div data-file-drop className="relative flex h-full items-center justify-center">
      {!preview && <FileDropHint />}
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
          {slots.map(({ id, on }) => {
            if (id === 'neko') {
              return (
                <Fragment key="neko">
                  {on && (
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
                      {game ? <Gamepad2 size={18} className="text-emerald-400" /> : <Neko mood={mood} look={look} size={24} animated={false} lively={!preview} title="" />}
                    </button>
                  )}
                  <div ref={noticeRef} className="flex shrink-0">
                    {notice?.(noticeMax)}
                  </div>
                </Fragment>
              )
            }
            if (id !== 'windows' || !on) return null
            // ⊞: o clique abre a busca de apps (sem o módulo Apps, o menu de energia); o botão direito abre o menu de energia no lugar do ícone
            return (
              <DockButton
                key="windows"
                label={appsModule ? 'Apps (botão direito: energia)' : 'Energia'}
                onClick={(event) => {
                  if (appsModule) onOpenPart('apps', { keyboard: true })
                  else onPowerMenu?.(centerOf(event.currentTarget))
                }}
                onContextMenu={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  onPowerMenu?.(centerOf(event.currentTarget))
                }}
                width={32}
              >
                <LayoutGrid size={16} />
              </DockButton>
            )
          })}
          {list.length > 0 && <Separator />}
        </div>

        <div
          ref={middleRef}
          // com os ícones crescendo o conteúdo não é cortado (o ícone crescido sobe um pouco além da barra); senão, as vagas ficam dentro dela
          className={`flex shrink-0 items-center ${magnify ? 'overflow-visible' : 'overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'}`}
          style={{ width: shown * DOCK_SLOT_W }}
          onWheel={() => onAppHover(null, 0)} // a roda do mouse fecha a prévia das janelas
        >
          {bar.map((app, index) => (
            <DockSlot
              key={app.key}
              app={app}
              icon={app.icon ? icons.get(app.icon) : undefined}
              toasts={toastsOn ? (badges.get(app.key) ?? 0) : 0}
              onNotifs={canFeed ? onOpenNotifs : undefined}
              foreground={foreground}
              launching={app.key in launching}
              actions={actions}
              onMenu={onAppMenu}
              onHover={(key, x) => {
                if (options.magnify) setHoverKey(key)
                onAppHover(key, x)
              }}
              shift={drag && dragFrom >= 0 ? dragShift(index, dragFrom, drag.to) : null}
              onDragMove={onDragMove}
              onDragEnd={onDragEnd}
              grow={magnify ? { transform: magnifyTransform(index, hoverAt, edge), edge } : undefined}
            />
          ))}
          {overflowing && (
            <DockButton label={`Mais ${hidden.length} ${hidden.length === 1 ? 'app' : 'apps'}`} active={overflowOpen} onClick={(event) => onOverflow?.(centerOf(event.currentTarget))} width={DOCK_SLOT_W}>
              <Ellipsis size={16} />
            </DockButton>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <Separator />
          {!preview && <DesktopSwitcher />}
          {tailRuns.map(renderRun)}
        </div>
      </div>
    </div>
  )
}

// Ícone promovido da bandeja do Windows: clique abre o app; botão direito abre o menu do próprio app (com os dados ao vivo) ou, sem eles, a bandeja do Windows (Win+B)
function DockTrayIcon({ item, icon, onOpen, onMenu }: { item: TrayItem; icon?: string; onOpen: () => void; onMenu: () => void }) {
  return (
    <button
      type="button"
      data-dock-item
      data-tray-item={item.id}
      title={`${trayTitle(item)} (botão direito: ${item.menu ? 'menu do app' : 'Bandeja do Windows'})`}
      aria-label={trayTitle(item)}
      onClick={onOpen}
      onContextMenu={(event) => {
        // o menu do ícone não é o menu rápido do notch
        event.preventDefault()
        event.stopPropagation()
        onMenu()
      }}
      className="grid h-8 shrink-0 place-items-center rounded-lg transition hover:bg-white/10 active:scale-95"
      style={{ width: DOCK_TRAY_W }}
    >
      {icon ? (
        <img src={icon} alt="" draggable={false} className="size-4 object-contain" />
      ) : (
        <span className="grid size-4 place-items-center rounded-[4px] bg-white/10 text-white/45">
          <AppWindow size={11} />
        </span>
      )}
    </button>
  )
}

const Separator = () => <span className="mx-1.5 h-[18px] w-px shrink-0 bg-white/10" />

function DockButton({
  label,
  onClick,
  children,
  width = 28,
  active = false,
  onContextMenu,
}: {
  label: string
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
  children: ReactNode
  width?: number
  active?: boolean
  onContextMenu?: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <button
      type="button"
      data-dock-item
      title={label}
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
  /** clique no selo (só com notificações do Windows pendentes): abre a lista delas, filtrada por este app */
  onNotifs?: (key: string) => void
  foreground: string | null
  /** acabou de ser aberto e a janela ainda não apareceu: o ícone pula duas vezes e o ponto fica apagado */
  launching: boolean
  actions: DockApi['actions']
  onMenu: (key: string, x: number) => void
  onHover: (key: string | null, x: number) => void
  /** quanto a vaga anda (px) para abrir espaço enquanto outro ícone é arrastado; null = ninguém arrasta */
  shift: number | null
  /** o fixado desta vaga é arrastado: deslocamento horizontal desde o clique (px) */
  onDragMove: (key: string, dx: number) => void
  /** soltou (commit) ou cancelou o arrasto */
  onDragEnd: (key: string, dx: number, commit: boolean) => void
  /** ícones que crescem ligados: o `transform` do ícone desta vaga (undefined = tamanho normal) e a borda do dock (de onde o ícone cresce); ausente = efeito desligado */
  grow?: { transform: string | undefined; edge: DockEdge }
  /** sem arrastar para reordenar (a vaga no cartão do "…") */
  fixed?: boolean
}

// Uma vaga de app: clique alterna (abre / foca / minimiza), Shift+clique e meio abrem outra instância, direito abre o menu.
// Fixado: arrastar o ícone (ponteiro com captura, a partir de PIN_DRAG_THRESHOLD px) muda a ordem; Esc cancela. O clique curto continua sendo clique.
// Arquivo arrastado e parado em cima traz a janela do app para a frente (soltar aqui não faz nada: useDropGuard)
export function DockSlot({ app, icon, toasts, onNotifs, foreground, launching, actions, onMenu, onHover, shift, onDragMove, onDragEnd, grow, fixed = false }: DockSlotProps) {
  const state = dockIndicator(app, foreground)
  const badge = appBadge(app, toasts)
  const openFeed = toasts > 0 ? onNotifs : undefined // o selo só é botão com notificação pendente
  const dragTimer = useRef<number | undefined>(undefined)
  const stopDrag = () => window.clearTimeout(dragTimer.current)
  useEffect(() => stopDrag, [])

  // Arrasto deste ícone: dx = deslocamento desde o clique (null = parado); press guarda o botão apertado
  const [dx, setDx] = useState<number | null>(null)
  const press = useRef<{ id: number; x: number; started: boolean; cancelled: boolean } | null>(null)
  const ignoreClick = useRef(false)
  const clickTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(clickTimer.current), [])
  const swallowClick = () => {
    ignoreClick.current = true
    window.clearTimeout(clickTimer.current)
    clickTimer.current = window.setTimeout(() => (ignoreClick.current = false), PIN_DRAG_CLICK_GUARD_MS)
  }
  const dragging = dx !== null
  // Esc cancela o arrasto (antes de qualquer outro tratamento do Esc); o ícone volta e a soltura seguinte não faz nada
  useEffect(() => {
    if (!dragging) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      if (press.current) press.current.cancelled = true
      setDx(null)
      onDragEnd(app.key, 0, false)
    }
    return onSurfaceEvent('keydown', onKey, true)
  }, [dragging, app.key, onDragEnd])
  const finishPress = (event: PointerEvent<HTMLButtonElement>, commit: boolean) => {
    const p = press.current
    if (!p || p.id !== event.pointerId) return
    press.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (p.started) {
      swallowClick()
      if (!p.cancelled) {
        setDx(null)
        onDragEnd(app.key, event.clientX - p.x, commit)
      }
      return
    }
    // soltou fora do botão (a captura faria o clique cair nele): não é clique
    const r = event.currentTarget.getBoundingClientRect()
    if (!commit || event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) swallowClick()
  }
  const appIcon = icon ? (
    <img src={icon} alt="" draggable={false} className={`size-[22px] object-contain ${launching ? 'dock-launching' : ''}`} />
  ) : (
    <span className={`grid size-[22px] place-items-center rounded-md bg-white/10 text-[11px] font-bold text-white/70 ${launching ? 'dock-launching' : ''}`}>{app.name.slice(0, 1).toUpperCase()}</span>
  )
  return (
    <button
      type="button"
      data-dock-item
      data-dragging={dragging || undefined}
      onPointerDown={(event) => {
        if (!app.pinned || fixed || event.button !== 0) return
        press.current = { id: event.pointerId, x: event.clientX, started: false, cancelled: false }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        const p = press.current
        if (!p || p.id !== event.pointerId || p.cancelled) return
        const delta = event.clientX - p.x
        if (!p.started) {
          if (Math.abs(delta) < PIN_DRAG_THRESHOLD) return
          p.started = true
          onHover(null, 0) // a prévia das janelas fecha enquanto arrasta
        }
        setDx(delta)
        onDragMove(app.key, delta)
      }}
      onPointerUp={(event) => finishPress(event, true)}
      onPointerCancel={(event) => finishPress(event, false)}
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
      onClick={(event) => {
        if (ignoreClick.current) {
          ignoreClick.current = false // o clique que sobra de um arrasto (ou de soltar fora do botão) não faz nada
          return
        }
        if (event.shiftKey && app.launchable) actions.launch(app.key)
        else actions.click(app.key)
      }}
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
      className={`relative grid h-9 shrink-0 touch-none place-items-center rounded-lg transition hover:bg-white/10 active:scale-95 ${dragging ? 'z-10 bg-white/15' : ''}`}
      // arrastando: o ícone segue o ponteiro sem atraso e fica um pouco maior; as outras vagas deslizam para abrir espaço (só enquanto arrasta)
      style={{
        width: DOCK_SLOT_W,
        translate: dragging ? `${dx}px 0` : shift ? `${shift}px 0` : undefined, // `translate` e `scale` são independentes (um `transform` seria escalado junto)
        scale: dragging ? '1.06' : undefined,
        transition: dragging ? 'none' : undefined,
      }}
    >
      {grow ? (
        // só `transform` e 120 ms; cresce de baixo para cima (no topo, de cima para baixo)
        <span className="grid place-items-center" style={{ transform: grow.transform, transformOrigin: grow.edge === 'top' ? 'top' : 'bottom', transition: `transform ${MAGNIFY_MS}ms ease-out` }}>
          {appIcon}
        </span>
      ) : (
        appIcon
      )}
      {launching && state === 'none' && <span data-launching-dot className="absolute bottom-[1.5px] left-1/2 h-[2px] w-2 -translate-x-1/2 rounded-full bg-white/20" />}
      {state !== 'none' && (
        <span
          className={`absolute bottom-[1.5px] left-1/2 h-[2px] -translate-x-1/2 rounded-full ${
            state === 'focus' ? 'w-3.5 bg-white' : state === 'open' ? 'w-2 bg-white/50' : 'w-2 bg-white/20'
          }`}
        />
      )}
      {badge.count !== null ? (
        // número de não lidos (do título); piscando, o selo fica âmbar. Com notificação do Windows pendente o selo é um botão: abre a lista delas
        // (o pointerdown e o click não sobem: não arrastam o ícone nem alternam a janela do app)
        <span
          className={`absolute top-[2px] right-[2px] grid h-[14px] min-w-[14px] place-items-center rounded-full px-[3px] text-[9px] leading-none font-bold tabular-nums ring-2 ring-[color:var(--bg-mid,#0d0d12)] ${
            badge.flashing ? 'bg-amber-300 text-black' : 'bg-rose-500 text-white'
          } ${openFeed ? 'cursor-pointer hover:brightness-125' : ''}`}
          data-notif-badge={openFeed ? '' : undefined}
          title={openFeed ? `Ver as notificações do Windows (${toasts})` : undefined}
          onPointerDown={openFeed ? (event) => event.stopPropagation() : undefined}
          onClick={
            openFeed
              ? (event) => {
                  event.stopPropagation()
                  openFeed(app.key)
                }
              : undefined
          }
        >
          {badgeLabel(badge.count)}
        </span>
      ) : (
        dockFlashing(app) && <span className="absolute top-[3px] right-[4px] size-[5px] rounded-full bg-amber-300" />
      )}
    </button>
  )
}

// Hora (e data embaixo): só este trecho redesenha a cada minuto (ou segundo; no Modo Jogo o `seconds` já chega falso). Clique abre a Agenda; a dica tem a data por extenso.
// Só a data (item Hora desligado em "Os dois"): a data sozinha, em uma linha
function DockClock({ seconds, time, date, onClick }: { seconds: boolean; time: boolean; date: boolean; onClick: () => void }) {
  const now = useClock(time && seconds ? 1000 : 60_000)
  const text = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined })
  return (
    <button
      type="button"
      data-dock-item
      title={now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      aria-label="Abrir a Agenda"
      onClick={onClick}
      className="-mx-1 flex h-8 shrink-0 flex-col items-end justify-center rounded-lg px-1 leading-none transition hover:bg-white/10 active:scale-95"
    >
      {time && <span className="text-[12.5px] font-semibold tracking-wide text-white/90 tabular-nums">{text}</span>}
      {date && <span className={`text-[10px] font-medium tabular-nums ${time ? 'mt-[3px] text-white/50' : 'text-[11.5px] text-white/70'}`}>{dockDate(now)}</span>}
    </button>
  )
}
