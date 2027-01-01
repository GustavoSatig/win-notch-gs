import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { ClosedPill, type ClosedChipsProps, type ItemSlot } from './closed-pill'
import { HangingMascot, SittingMascot } from './mascot'
import { ThinLine } from './thin-line'
import { DockBar } from './dock-bar'
import { DockStack, type DockStackCard } from './dock-stack'
import { DockSurface } from './dock-surface'
import { DockAppMenu } from './dock-app-menu'
import { DockPeek } from './dock-peek'
import { DockOverflowCard } from './dock-overflow-card'
import { TrayMenu } from './tray-menu'
import { PowerMenu } from './power-menu'
import { DockNotice, type DockNoticeData } from './dock-notice'
import { UsagePeek } from './usage-peek'
import { NotchSurface } from './notch-surface'
import { isSolid, surfaceFor } from '../lib/style'
import { edgeLimit } from '../lib/edge-limit'
import { QueueSentPeek } from './queue-sent-peek'
import { QueueAskPeek } from './queue-ask'
import { PanelView } from './panel-view'
import { KeyOsd } from './key-osd'
import { AltTabStrip } from './alt-tab-strip'
import { PhoneClipCard } from './phone-clip-card'
import { BatteryPeek, DiscreetQuestionPeek, DonePeek, GameSummaryPeek, PermissionPeek, PlanPeek, QuestionPeek, VpnGamePeek } from './peeks'
import { QuickMenuCard } from './quick-menu-card'
import { MeetingPeek } from './meeting-peek'
import { ReminderPeek } from './reminder-peek'
import { FocusPeek } from './focus-peek'
import { useReminders } from '../hooks/use-reminders'
import type { NoticesRequest } from './notices-view'
import { NekoStyleContext, NekoWorkContext, resolveMoodStyle } from '../lib/neko-style'
import { NekoSkinProvider } from './neko-skin-provider'
import { finishedWorkMs, formatLimitUntil, moodFor, questionPeekHeight, type ClaudeSession } from '../lib/claude'
import { permissionHeight, planPeekHeightGuess, surfaceRequest } from '../lib/ask'
import { useAskExtra } from '../hooks/use-ask-extra'
import { useAskKeys } from '../hooks/use-ask-keys'
import { useAskPick } from '../hooks/use-ask-pick'
import { StackedCard } from './ask-stack'
import { cardStack, NO_STACK, pendingCards } from '../lib/card-stack'
import type { ClaudeSessionOrigin } from '../lib/integration'
import { onHostMessage, send } from '../lib/bridge'
import type { OpenMenu } from '../lib/menus'
import { useClock } from '../hooks/use-clock'
import { useClaude } from '../hooks/use-claude'
import { useNow } from '../hooks/use-now'
import { useMedia } from '../hooks/use-media'
import { useDevice } from '../hooks/use-device'
import { chipItems, slotsFor, SURFACE_ITEMS, type ItemsSource } from '../lib/surface-items'
import { useGameMode } from '../hooks/use-game'
import { useKeyOsd } from '../hooks/use-key-osd'
import { useWheelVolume } from '../hooks/use-wheel-volume'
import { usePhoneClipCard } from '../hooks/use-phone-transfer'
import { useFps, useGameSummary, useMiniPower, useMiniSystem, useNotchSettings, usePlacement } from '../hooks/use-notch-settings'
import { useFocus } from '../hooks/use-focus'
import { focusDoneText, type FocusDone } from '../lib/focus-cycle'
import { moreFocus, startFocus, stopFocus } from '../lib/focus-store'
import { useQueue } from '../hooks/use-queue'
import { useNotes } from '../hooks/use-notes'
import { taskReminders, useTasks } from '../hooks/use-tasks'
import { useChat } from '../hooks/use-chat'
import { useWork } from '../hooks/use-work'
import { useWorkNotices } from '../hooks/use-work-notices'
import { usePrinter } from '../hooks/use-printer'
import { useScreenShare } from '../hooks/use-screen-share'
import { ScreenViewCard } from './screen-view-card'
import { PhoneInboxCard } from './phone-inbox-card'
import { usePhoneInbox } from '../hooks/use-phone-inbox'
import { PrinterPeek } from './printer-peek'
import { RemotePowerCard } from './remote-power-card'
import { ShortcutCard } from './shortcut-card'
import { usePhoneAppClose } from '../hooks/use-phone-app-close'
import { useShortcutRun } from '../hooks/use-shortcut-run'
import { useVpnNotice } from '../hooks/use-vpn-notice'
import { useScriptNotice } from '../hooks/use-script-notice'
import { ScriptNoticeCard } from './script-notice-card'
import { useWhatsNew, wantNewsList } from '../hooks/use-whats-new'
import { newsFree } from '../lib/whats-new'
import { WhatsNewCard } from './whats-new'
import { useScreenshot } from '../hooks/use-screenshot'
import { ScreenshotCard } from './screenshot-card'
import { useGameAsk } from '../hooks/use-game-ask'
import { GameAskCard } from './game-ask-card'
import { useRemotePower } from '../hooks/use-remote-power'
import { useAltTab } from '../hooks/use-alt-tab'
import { useWake } from '../hooks/use-wake'
import { altTabLayout } from '../lib/alt-tab'
import { useAgenda } from '../hooks/use-agenda'
import { useApps } from '../hooks/use-apps'
import { useAccessories } from '../hooks/use-accessories'
import { useMeetingAlerts } from '../hooks/use-meeting-alerts'
import { useNotices } from '../hooks/use-notices'
import { useScreens } from '../hooks/use-screens'
import { useUsage } from '../hooks/use-usage'
import { useUsageAlerts } from '../hooks/use-usage-alerts'
import { useLimitBack } from '../hooks/use-limit-back'
import { useAgents } from '../hooks/use-agents'
import { useAgentNotices } from '../hooks/use-agent-notices'
import { useDock } from '../hooks/use-dock'
import { useDropGuard } from '../hooks/use-drop-guard'
import { useDockJump } from '../hooks/use-dock-jump'
import { useDockTabs } from '../hooks/use-dock-tabs'
import { useDockThumbs } from '../hooks/use-dock-thumbs'
import { useWindowThumbs, useWindowsView } from '../hooks/use-windows-view'
import { useDockPeek, usePeekSettle } from '../hooks/use-dock-peek'
import { useCardMenus } from '../hooks/use-card-menus'
import { useNotchDrag } from '../hooks/use-notch-drag'
import { usePanelClose } from '../hooks/use-panel-close'
import { useDockAttention } from '../hooks/use-dock-attention'
import { useDockAutoHide } from '../hooks/use-dock-autohide'
import { dockOverflowSize } from '../lib/dock-overflow'
import { magnifyActive, magnifyPop } from '../lib/dock-magnify'
import { useInCall } from '../hooks/use-privacy'
import { useQuiet } from '../hooks/use-quiet'
import { HeldPeek } from './held-peek'
import { pushNotice } from '../lib/notices'
import { quietNow, setQuietInputs } from '../lib/quiet-store'
import { useClickArea, view } from '../hooks/use-click-area'
import { useAnswers } from '../hooks/use-answers'
import { useDeviceActions } from '../hooks/use-device-actions'
import { useLauncherCommands } from '../hooks/use-launcher-commands'
import { useTray } from '../hooks/use-tray'
import { CapabilitiesContext, useCapabilities } from '../hooks/use-capabilities'
import { useDockWindow } from '../hooks/use-dock-window'
import { ModulesContext, useActiveModules } from '../hooks/use-modules'
import { can, canAskKeys, canDockWindow, canScreenshots, canVolumeStep, canWallpaper } from '../lib/capabilities'
import type { SettingsPage } from '../lib/settings-pages'
import type { GameSummary } from '../lib/settings'
import { panelView, type PanelTarget } from '../lib/shell'
import { currentPane, panelCeiling, panelHeight, type PanelPlace } from '../lib/panel-size'
import { sizeTransition } from '../lib/motion'
import { MotionContext, useResolvedMotion } from '../hooks/use-motion-level'
import { LookContext, lookView, useApplyLook } from '../hooks/use-look'
import { GlassContext, useWallpaperFeed } from '../hooks/use-wallpaper'
import { visibleTabs, type Tab } from '../lib/panel-tabs'
import { paneToOpen, snapshotPane, type LastPane } from '../lib/last-pane'
import { CLOSED_MIN_W, DONE_NEXT_W, NO_AUTO_OPEN, QUESTION_MAX_H, SIZES, THIN_ISLAND, THIN_WAKE_MS, quickMenuWidth, type Mode } from '../lib/notch-modes'
import { tabsForApp } from '../lib/dock-tabs'
import { DOCK_H, DOCK_MENU_W, DOCK_QUESTION_MAX_H, DOCK_R, DOCK_WINDOW_MARGIN, dockJumpFit, dockMenuHeight, dockPeekSize, peekTabsFit, type DockEdge, type DockThumbSlot, type DockWindowAction } from '../lib/dock'
import { GLOW_MARGIN, NEKO_SEAT, notchCenter } from '../lib/bounds'
import { SELF_CARDS, type CardKind } from '../lib/surface'
import { partSurface, resolveSurfaces, type SurfaceId, type SurfacesInput } from '../lib/surface-owner'
import { anyFocus, onSurfaceEvent, queryAnyDoc } from '../lib/surface-docs'
import { trayMenuHeight } from '../lib/tray'
import { useDrives } from '../hooks/use-drives'
import { powerItemMessage, powerMenuHeight, powerOptions } from '../lib/power-menu'
import { useAppIcons } from '../lib/app-icons'
import { claudeUsage, describeLook, isNearLimit, nekoLook } from '../lib/neko'
import { nextToday } from '../lib/ical'
import { nextForSession } from '../lib/queue'
import { anyRunning } from '../lib/work'
import type { MediaAction } from '../lib/media'

const DOCK_PEEK_OFF_MS = 1500 // depois que o mouse sai, o dock some e sobra só o Neko
const noopPointer = () => {}
const DOCK_WINDOW_W = 880 // largura útil da janela do host (900) sem as curvas
const CARD_ARM_MS = 350 // cartão que aparece sozinho (permissão, pergunta...): os botões só aceitam clique depois disso
// Onde apertar não começa arrasto (controles do painel)
const NO_DRAG = 'button, a, input, select, textarea, [role="slider"], [role="switch"], [data-no-drag]'
const OPEN_DELAY_MS = 140
const HIDDEN_WAKE_MS = 320 // mascote pendurado: o mouse precisa parar um pouco em cima (passar rápido não abre)
const CLOSE_DELAY_MS = 320
const PANEL_SWAP_MS = 50 // painel que muda de janela em "Os dois": o tempo entre fechar de um lado e abrir no outro
const FOCUS_CHECK_MS = 1000 // painel aberto pelo teclado: se a janela não ganhou o foco até aqui, volta a seguir o mouse
const PANEL_SHRINK_MARGIN = 8 // painel do Controle que encolhe: o mouse precisa ficar pelo menos isto acima da borda de baixo da altura nova
const DONE_PEEK_MS = 7000
const DONE_NEXT_PEEK_MS = 20000 // com prompt na fila o aviso fica mais tempo
const FOCUS_PEEK_MS = 15000
const FOCUS_WAIT_PEEK_MS = 60000 // a pausa acabou: o próximo foco espera um clique, então o cartão fica mais
const SUMMARY_PEEK_MS = 30000
const FOCUS_MORE_MIN = 5

export function Notch() {
  const [open, setOpen] = useState(false)
  const menus = useCardMenus() // menu rápido, de um app do dock, do "^" e do ⊞: um aberto por vez (abre centrado no botão: menus.x)
  const { open: openMenu, close: closeMenu } = menus
  // "Os dois": em qual janela o painel e o menu rápido ou de energia estão abertos (o menu de um app e o "^" são sempre do dock).
  // Nos outros modos ficam em 'notch' e nada olha para eles
  const [panelAt, setPanelAt] = useState<SurfaceId>('notch')
  const [menuAt, setMenuAt] = useState<SurfaceId>('notch')
  const panelAtRef = useRef(panelAt)
  const menuAtRef = useRef(menuAt)
  useEffect(() => {
    panelAtRef.current = panelAt
    menuAtRef.current = menuAt
  })
  const openMenuAt = useCallback(
    (menu: OpenMenu, at: SurfaceId) => {
      setMenuAt(at)
      openMenu(menu)
    },
    [openMenu],
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Página aberta nos Ajustes; key muda a cada abertura para a página pedida valer mesmo com os Ajustes já abertos
  const [settingsPage, setSettingsPage] = useState<{ page: SettingsPage; key: number }>({ page: 'general', key: 0 })
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [agentsOpen, setAgentsOpen] = useState(false) // tela dos Agentes dentro da aba Agora (como a Agenda)
  const [mediaOpen, setMediaOpen] = useState(false) // tela Música dentro da aba Agora
  const [notesOpen, setNotesOpen] = useState(false) // tela Notas dentro da aba Agora
  const [tasksOpen, setTasksOpen] = useState(false) // tela Hoje (tarefas) dentro da aba Agora
  const [noticesOpen, setNoticesOpen] = useState(false)
  const [windowsOpen, setWindowsOpen] = useState(false) // visão de tarefas do notch (grade de janelas, Win+Tab) por cima das abas
  const [noticesRequest, setNoticesRequest] = useState<NoticesRequest | null>(null) // Avisos abertos pelo selo ou menu de um app do dock: já na seção Windows, filtrada por esse app
  const [dockPeek, setDockPeek] = useState(false) // dock à mostra na exibição dinâmica (mouse em cima do Neko sentado)
  const peeker = useDockPeek() // prévia das janelas de um app do dock
  const { peek, dismiss: dismissPeek, block: blockPeek, release: releasePeek } = peeker
  const [tab, setTab] = useState<Tab>('now')
  // Aba Apps: parte aberta (janelas ou bandeja), pedido de foco na busca (muda a cada pedido) e se veio do teclado
  const [appsPane, setAppsPane] = useState<'windows' | 'tray'>('windows')
  const [focusRequest, setFocusRequest] = useState(0)
  const [keyboardHint, setKeyboardHint] = useState(false)
  const [launcherWatch, setLauncherWatch] = useState(false) // busca da aba Apps com texto: o host lê os controles (energia, som) para os comandos do launcher
  const [noteRequest, setNoteRequest] = useState<{ view: 'background' | 'printer'; key: number } | undefined>(undefined) // pedido para a aba Note abrir o Segundo plano ou a Impressora (chave nova a cada pedido)
  const [donePeek, setDonePeek] = useState<string | null>(null)
  const openTimer = useRef<number | undefined>(undefined)
  const closeTimer = useRef<number | undefined>(undefined)
  const peekOffTimer = useRef<number | undefined>(undefined)
  const dockCloseTimer = useRef<number | undefined>(undefined) // "Os dois": o mouse saiu da janela do dock (o do notch é o closeTimer)
  const doneTimer = useRef<number | undefined>(undefined)
  const [pillW, setPillW] = useState(SIZES.closed.w)
  const [dockPillW, setDockPillW] = useState(SIZES.closed.w) // largura do dock da janela do dock ("Os dois"): o dock e a faixa medem cada um a sua
  // Modo Dock: uma ação levou a outro app (clique num app, menu do app, Bandeja, área de trabalho): parar o mouse no Neko
  // não reabre o painel até o mouse sair da área do notch (clicar no Neko abre sempre)
  const suppressHoverOpen = useRef(false)
  // Modo Dock com a barra do Windows escondida: janelas pedindo atenção (piscando); o dock aparece enquanto houver alguma
  const attention = useDockAttention()
  // Dock · "…": quais apps ficaram de fora da barra (a barra diz; o cartão e o tamanho dele saem daqui) e se um ícone está sendo arrastado
  const [overflowKeys, setOverflowKeys] = useState<string[]>([])
  const [dockDrag, setDockDrag] = useState(false)
  const reportOverflow = useCallback((keys: string[]) => setOverflowKeys((prev) => (prev.length === keys.length && prev.every((k, i) => k === keys[i]) ? prev : keys)), [])

  // Digitando na Fila: o notch não fecha quando o mouse sai
  const typing = useRef(false)
  const setTyping = useCallback((on: boolean) => {
    typing.current = on
  }, [])
  // Painel aberto pelo teclado (tecla Win): o mouse parado fora não fecha; fecha com Esc, Win de novo ou ao perder o foco.
  // Passar o mouse no notch devolve o controle ao mouse
  const heldOpen = useRef(false)
  const pointerIn = useRef(false)
  const focusCheck = useRef<number | undefined>(undefined)
  // O que está na tela agora (o openPart lê daqui para saber se o pedido é da parte que já está aberta)
  const shown = useRef({ open: false, settings: false, calendar: false, agents: false, media: false, notes: false, tasks: false, notices: false, windows: false, tab: 'now' as Tab, pane: 'windows' as string })
  // Reabrir na última aba: o que o painel mostrava quando fechou (só na memória: recarregar a página zera) e a página dos Ajustes que a tela dela mostra agora
  const lastPane = useRef<LastPane | null>(null)
  const settingsPageNow = useRef<SettingsPage | null>(null)
  const onSettingsPage = useCallback((page: SettingsPage) => {
    settingsPageNow.current = page
  }, [])
  const queueSize = useRef(0)

  // Em chamada (outro app usando o microfone ou a câmera): é um dos motivos do silêncio (lib/quiet.ts, useQuiet mais abaixo). O que a chamada muda no pedido do Claude vem de `quiet.discreet` (lib/in-call.ts)
  const capabilities = useCapabilities()
  const inCall = useInCall(can(capabilities, 'privacyUse'))
  // As sessões de agora, para quem precisa do nome da sessão antes de `useClaude` devolvê-las
  const sessionsRef = useRef<ClaudeSession[]>([])

  // "Terminou": o som não confere nada (o bridge cala em silêncio). Em silêncio ou no Modo Jogo o cartão não aparece e o aviso fica no sino, com o tópico ou o projeto (nunca o resumo)
  const showDone = useCallback((sessionId: string) => {
    window.clearTimeout(doneTimer.current)
    send({ type: 'sound', kind: 'done' })
    const state = quietNow()
    if (state.hush || state.reasons.includes('game')) {
      const session = sessionsRef.current.find((s) => s.id === sessionId)
      const name = session ? session.topic || session.project : ''
      pushNotice({ id: `claude-done:${sessionId}`, source: 'claude', priority: 'normal', title: name ? `${name} terminou` : 'O Claude terminou', text: 'Terminou', actions: [], at: Date.now() })
      return
    }
    setDonePeek(sessionId)
    doneTimer.current = window.setTimeout(() => setDonePeek(null), queueSize.current ? DONE_NEXT_PEEK_MS : DONE_PEEK_MS)
  }, [])

  // Foco ou pausa acabou: cartão por alguns segundos + som. No Modo Jogo, e quando o foco acabou com o PC dormindo, o aviso fica também no sino
  const [focusDone, setFocusDone] = useState<(FocusDone & { text: string }) | null>(null)
  const focusDoneTimer = useRef<number | undefined>(undefined)
  const onFocusDone = useCallback((done: FocusDone) => {
    window.clearTimeout(focusDoneTimer.current)
    if (done.event !== 'workLate') {
      setQuietInputs({ focus: false }) // o foco acabou de acabar: sem isto ele mesmo ainda contaria como silêncio e calaria o próprio aviso
      send({ type: 'sound', kind: 'focus' }) // o bridge cala em silêncio; o cartão aparece sempre
    }
    const text = focusDoneText(done, Date.now())
    if (done.event === 'workLate' || quietNow().reasons.includes('game')) pushNotice({ id: `focus:${done.ended.end}`, source: 'focus', priority: 'normal', title: text, text: 'Foco', actions: [], at: Date.now() })
    setFocusDone({ ...done, text })
    focusDoneTimer.current = window.setTimeout(() => setFocusDone(null), done.event === 'breakDone' ? FOCUS_WAIT_PEEK_MS : FOCUS_PEEK_MS)
  }, [])
  const focus = useFocus(onFocusDone)
  // O cartão só vale enquanto o que ele diz é verdade: a pausa ainda roda, ou nada recomeçou por outro caminho (menu rápido, busca)
  const focusCard = focusDone && (focusDone.event === 'workDone' ? focus?.phase === 'break' : focus === null) ? focusDone : null

  // Fecha painel, menu e Ajustes juntos
  const openSettings = useCallback((page: SettingsPage = 'general') => {
    setSettingsPage((prev) => ({ page, key: prev.key + 1 }))
    setNoticesOpen(false)
    setWindowsOpen(false)
    setCalendarOpen(false)
    setAgentsOpen(false)
    setMediaOpen(false)
    setNotesOpen(false)
    setTasksOpen(false)
    setSettingsOpen(true)
  }, [])

  // Guarda o que o painel mostra antes de fechar (nada se ele já está fechado: fechar de novo não renova a hora)
  const rememberPane = useCallback(() => {
    const v = shown.current
    if (!v.open) return
    lastPane.current = snapshotPane({ windows: v.windows, notices: v.notices, settings: v.settings, calendar: v.calendar, agents: v.agents, media: v.media, notes: v.notes, tasks: v.tasks, tab: v.tab, page: settingsPageNow.current }, Date.now())
  }, [])

  const closePanel = useCallback(() => {
    rememberPane()
    setOpen(false)
    closeMenu()
    setSettingsOpen(false)
    setCalendarOpen(false)
    setAgentsOpen(false)
    setMediaOpen(false)
    setNotesOpen(false)
    setTasksOpen(false)
    setNoticesOpen(false)
    setWindowsOpen(false)
    dismissPeek()
    setAppsPane('windows')
    setKeyboardHint(false)
    heldOpen.current = false
    window.clearTimeout(focusCheck.current)
  }, [closeMenu, dismissPeek, rememberPane])
  // "Os dois": fecha o que está aberto numa janela só (o mouse saiu dela); o que está aberto na outra continua
  const closeSide = useCallback(
    (at: SurfaceId) => {
      if (panelAtRef.current === at) {
        rememberPane()
        setOpen(false)
        setSettingsOpen(false)
        setCalendarOpen(false)
        setAgentsOpen(false)
        setMediaOpen(false)
        setNotesOpen(false)
        setTasksOpen(false)
        setNoticesOpen(false)
        setWindowsOpen(false)
        setAppsPane('windows')
        setKeyboardHint(false)
        heldOpen.current = false
        window.clearTimeout(focusCheck.current)
      }
      if (menuAtRef.current === at) closeMenu()
      if (at === 'dock') dismissPeek()
    },
    [closeMenu, dismissPeek, rememberPane],
  )
  // Arrastar o notch: ao começar, cancela abertura e fechamento pendentes e fecha o painel
  const drag = useNotchDrag(() => {
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
    closePanel()
  })

  const { sessions, requests: allRequests, limit, tick } = useClaude(showDone)
  const { settings, save: saveSettings, loaded: settingsLoaded } = useNotchSettings()
  const usageState = useUsage(settings.usageAccounts)
  const usage = claudeUsage(usageState.sources)
  const { requests, decide, answer, open: openToApprove, always: alwaysAllow } = useAnswers(allRequests, tick)
  const askPick = useAskPick(requests) // o pedido do Claude que a tela mostra: o escolhido nas setas do cartão, ou o mais antigo
  const ask = askPick.ask
  const askExtra = useAskExtra(ask?.id) // campo do motivo / do que mudar (ou a linha do "Sempre") aberto, só para este pedido
  const askDanger = Boolean(ask?.danger) // comando perigoso (o hook sempre manda o motivo, o parser troca vazio por "parece perigoso"): cartão vermelho, mais alto
  const askSurface = surfaceRequest(Boolean(ask), Boolean(ask?.plan || ask?.questions))
  const doneSession = donePeek ? sessions.find((s) => s.id === donePeek && s.state === 'done') : undefined
  const active = useActiveModules(settings.modules, capabilities) // módulo ligado e capacidade disponível
  const canGame = can(capabilities, 'gameMode') // o item "Modo Jogo" do menu rápido só existe com ela
  const canDock = can(capabilities, 'dock') // "Virar dock" precisa do dock
  // "Os dois": a faixa do notch na janela principal e o dock inteiro numa segunda janela (portal). Variantes forçadas (faixa + dock completo);
  // `both` só vale com a janela do dock aberta (o host só esconde a barra do Windows depois do aviso dockWindowOpened)
  const bothWanted = settings.layout === 'both' && canDockWindow(capabilities)
  const dockWin = useDockWindow(bothWanted)
  const both = dockWin !== null
  const mood = moodFor(sessions, requests, tick, limit, isNearLimit(usage), settings.neko)
  const workedMs = finishedWorkMs(sessions, tick) // quanto durou o trabalho que acabou de terminar (o Neko faz o pulinho duplo nos longos)
  // Estilo (fundo, borda e brilho) de cada lado; o brilho geral vem do Estilo e o ajuste por humor do Neko passa na frente
  const notchSurface = surfaceFor(settings.style, 'notch')
  const dockSurface = surfaceFor(settings.style, 'dock')
  const solid = isSolid(capabilities) // sem transparência: variante sólida
  // moodStyle.glow: brilho do modo escolhido (vai para o DockStack); a caixa do Modo Notch usa notchGlow
  const moodStyle = resolveMoodStyle(mood, settings.neko, (settings.layout === 'dock' ? dockSurface : notchSurface).glow.on)
  const notchGlow = resolveMoodStyle(mood, settings.neko, notchSurface.glow.on).glow
  const bothDockGlow = resolveMoodStyle(mood, settings.neko, dockSurface.glow.on).glow
  // Limite do Claude na linha de baixo (faixa fechada e base do dock); null = só o brilho
  const edge = useMemo(() => (settings.style.limitOnEdge ? edgeLimit(usageState.sources, usageState.now) : null), [settings.style.limitOnEdge, usageState.sources, usageState.now])
  const limitLabel = limit ? formatLimitUntil(limit, tick) || 'limite' : ''
  const clock = useClock()
  const { state: agenda, between: agendaBetween, actions: agendaActions } = useAgenda()
  const nextEvent = useMemo(() => nextToday(agendaBetween, clock), [agendaBetween, clock])
  const { sessions: media, images } = useMedia()
  const playing = media.find((m) => m.playing)
  // Acessórios do Neko: óculos (trabalhando), fone (trabalhando + música), mouse (computer use), sombras (sessões em paralelo)
  const look = nekoLook(sessions, Boolean(playing))
  const nekoHint = describeLook(look, usage)
  const liveNow = useNow(1000, open && (sessions.some((s) => s.state === 'working') || Boolean(playing)))
  const now = Math.max(liveNow, tick)
  const { controls, system, patch } = useDevice(open && (tab === 'device' || (tab === 'apps' && launcherWatch)))
  const { devices: accessories, alert: batteryAlert, dismiss: dismissBattery, refresh: refreshBattery } = useAccessories()
  // Aba Note aberta: bateria dos acessórios atualizada (o host só lê de novo se a última leitura estiver velha)
  useEffect(() => {
    if (open && tab === 'device') refreshBattery()
  }, [open, tab, refreshBattery])
  const game = useGameMode()
  const { quiet, held, dismissHeld } = useQuiet({ game, call: inCall, focus: focus?.phase === 'work', windowsFocus: settings.quiet.windowsFocus }) // a fonte única de "quieto ou não" (lib/quiet.ts); a pausa não silencia
  const motionLevel = useResolvedMotion(game, settings.look.motion) // Modo Jogo = economia; senão vale a escolha dos Ajustes (automático: o Windows decide)
  useApplyLook(settings.look, moodStyle.color) // cor de destaque no elemento raiz
  const appearance = lookView(settings.look, moodStyle.color)
  useWake() // acordou do sono do host (tela cheia, jogo): responde awake no próximo quadro
  useDropGuard(!game) // arquivo solto na janela nunca navega a interface; em cima da pílula ou do dock (fora do Modo Jogo) manda ao celular
  const printer = usePrinter(active.printer, game) // impressora 3D: estado e avisos (esquentando sem imprimir, impressão pronta)
  const phoneInbox = usePhoneInbox() // o que o celular mandou (link, arquivo): cartão com [Abrir] [Copiar] [Ignorar]
  const screenShare = useScreenShare() // o celular está vendo a tela do PC: chip vermelho e cartão com o [Parar]
  const agentGroups = useAgents()
  useAgentNotices(agentGroups, sessions)
  const { alert: levelAlert, dismiss: dismissLevel } = useUsageAlerts(usageState.sources, settings.usageAlerts, game)
  // "O limite do Claude voltou" usa o mesmo cartão de uso (a volta, quando sai, vem na frente do aviso de nível)
  const limitBack = useLimitBack({ limit, sessions, sources: usageState.sources, tick, on: settings.usageAlerts.on, game, hush: quiet.hush })
  const usageAlert = limitBack.alert ?? levelAlert
  const dismissUsage = () => {
    limitBack.dismiss()
    dismissLevel()
  }
  const { alert: meetingAlert, dismiss: dismissMeeting } = useMeetingAlerts(agendaBetween, settings.meetingAlerts && settings.packs.work && active.agenda, game)
  const reminders = useReminders(game, taskReminders) // lembretes com soneca (> lembrar 15m ...): um timer só, cartão de 60 s
  const { notices, unread } = useNotices()
  const miniSystem = useMiniSystem()
  const miniPower = useMiniPower()
  const placement = usePlacement()
  const { dx, floating, up, dragging } = placement
  // Vidro fosco: o papel de parede da tela do notch por baixo do fundo. Só pede ao host com o ajuste ligado, a capacidade e janela com transparência
  const glassOn = settings.look.glass !== 'off' && canWallpaper(capabilities) && !solid
  const wallpaper = useWallpaperFeed(glassOn)
  const gap = placement.edgeGap ?? GLOW_MARGIN
  // Modo Dock: a verdade é do host (a janela já está na base); o ajuste salvo pode estar um instante à frente
  const docked = placement.layout === 'dock'
  const dockEdge: DockEdge = docked && placement.edge === 'top' ? 'top' : 'bottom' // borda do dock (no topo: colado, com o cartão abaixo)
  const canLayout = docked || canDock // "Virar notch" sempre volta; "Virar dock" só com o dock
  // O que aparece em repouso em cada superfície, na ordem dos Ajustes (lib/surface-items.ts); item de módulo desligado não aparece
  const itemsSource: ItemsSource = { layout: docked ? 'dock' : both ? 'both' : 'notch', closed: settings.closed, dock: settings.dock, surfaceItems: settings.surfaceItems }
  const liveSlots = (surface: SurfaceId): ItemSlot[] =>
    slotsFor(itemsSource, surface).map(({ id, on }) => {
      const module = SURFACE_ITEMS[id].module
      return { id, on: on && (!module || active[module]) }
    })
  const notchSlots = liveSlots('notch')
  const dockSlots = liveSlots('dock')
  const appIcons = useAppIcons()
  const screens = useScreens()
  const fps = useFps()
  const { summary, clear: clearSummary } = useGameSummary()
  const keyOsd = useKeyOsd(!game) // teclas de volume e mudo: barra do notch por ~1,5 s (o host só manda com a capacidade keyOsd)
  // Roda do mouse no volume: na faixa, na barra de volume e no topo do painel do notch (nunca no dock, que fica só com os ícones de status). O giro que vale cancela o painel que ia abrir
  const wheel = useWheelVolume(() => window.clearTimeout(openTimer.current))
  const wheelVolume = canVolumeStep(capabilities) && settings.wheelVolume && !game && !docked
  const phoneClip = usePhoneClipCard(!game) // o celular mandou um texto para o PC: cartão de 3 s com a contagem de caracteres (nunca o conteúdo)
  const remotePower = useRemotePower() // contagem de energia pedida pelo celular: cartão com Cancelar (o host executa no fim)
  const altTab = useAltTab() // Alt+Tab do notch (opção Ajustes › Teclas): o host manda a lista e a janela marcada; a faixa aparece 120 ms depois
  const vpnNotice = useVpnNotice() // o Modo Jogo ligou com VPN ligada: cartão de 6 s (só rótulos de cliente) e uma linha no sino
  const shortcutRun = useShortcutRun() // atalho do celular começou: cartão de 3 s com o nome
  const entryState = { game, inCall, thin: settings.thin, quiet: quiet.hush } // o que manda um aviso de fora só para o sino (lib/entry-delivery.ts)
  const scriptNotice = useScriptNotice(entryState) // aviso vindo de script (API local): cartão de 6 s e uma linha no sino
  const whatsNew = useWhatsNew(capabilities) // o notch foi atualizado: cartão de 30 s, uma vez por versão, e uma linha no sino
  const screenshot = useScreenshot(canScreenshots(capabilities) && settings.screenshotCard) // print novo: cartão de 8 s, sem som; responde a um gesto, então não passa pelo entry-delivery
  const gameAsk = useGameAsk(canGame && !game) // a FACEIT veio para a frente: "Vai jogar?" por 12 s, sem som; nunca liga sozinho e responde a um gesto, então não passa pelo entry-delivery
  const appClose = usePhoneAppClose() // celular pediu para fechar um app do PC: mesmo cartão de 3 s (nome só em memória)
  const lastAsk = useRef<string | undefined>(undefined)
  const { items: queue, targets: queueTargetList, sent: queueSent, dismissSent, actions: queueActions } = useQueue()
  const { notes, actions: notesActions } = useNotes(can(capabilities, 'notes')) // notas rápidas: o store mora fora do painel (o timer de gravação não morre com ele)
  const { tasks, actions: tasksActions } = useTasks(can(capabilities, 'tasks')) // lista de hoje: o store mora fora do painel (as repetições de gravação não morrem com ele)
  const appsState = useApps()
  useEffect(() => {
    sessionsRef.current = sessions
  }, [sessions])
  // Fila mandada e resumo da partida: em silêncio ou no Modo Jogo o cartão não aparece (lib/surface.ts) e o aviso fica no sino, sem o texto do prompt
  const sentNoticed = useRef<string | null>(null)
  const sentLabel = queueSent ? (queueTargetList.find((t) => t.id === queueSent.session)?.label ?? 'Claude Code') : ''
  useEffect(() => {
    if (!queueSent || sentNoticed.current === queueSent.id) return
    sentNoticed.current = queueSent.id
    const state = quietNow()
    if (state.hush || state.reasons.includes('game')) pushNotice({ id: `queue-sent:${queueSent.id}`, source: 'claude', priority: 'normal', title: 'Fila mandada', text: sentLabel, actions: [], at: Date.now() })
  }, [queueSent, sentLabel])
  const summaryNoticed = useRef<GameSummary | null>(null)
  useEffect(() => {
    if (!summary || summaryNoticed.current === summary) return
    summaryNoticed.current = summary
    const state = quietNow()
    if (state.hush || state.reasons.includes('game')) pushNotice({ id: `game-summary:${Date.now()}`, source: 'game', priority: 'normal', title: 'Resumo da partida', text: `${summary.app} · ${Math.round(summary.avg)} FPS em média`, actions: [], at: Date.now() })
  }, [summary])
  // Próximo da sessão que terminou: o primeiro dela ou de qualquer sessão (itens de outra sessão não aparecem)
  const nextPrompt = doneSession ? nextForSession(queue, doneSession.id) : undefined
  // Projeto e origem da sessão mais recente: "usar" um prompt da fila foca o VS Code dele (ou o app Claude Desktop)
  const latest = sessions.reduce<{ project: string; origin: ClaudeSessionOrigin; at: number }>(
    (best, s) => (s.updatedAt > best.at ? { project: s.project, origin: s.origin, at: s.updatedAt } : best),
    { project: '', origin: 'unknown', at: 0 },
  )

  // Modo Jogo: nenhum aviso aparece sozinho (o hook manda os pedidos para o terminal)
  // O que fica em repouso (Neko, faixa ou dock), o cartão por cima e o trecho de aviso do dock: regras em lib/surface.ts
  // (pedido/pergunta do Claude tem prioridade sobre os menus; no Modo Dock, Claude trabalhando não mostra o dock)
  const surfaceInput: SurfacesInput = {
    layout: both ? 'both' : docked ? 'dock' : 'notch',
    variant: bothWanted ? { notch: 'strip', dock: 'full' } : settings.variant,
    thin: settings.thin,
    notchEmpty: both && !notchSlots.some((slot) => slot.on), // "Os dois" com nada ligado no notch: ele vira a linha do Modo fino
    floating,
    dragging,
    game,
    focusRunning: focus !== null || reminders.timer, // a contagem do foco, da pausa ou do timer precisa da faixa à mostra
    claudeActive: sessions.some((s) => s.state === 'working' || s.state === 'waiting'),
    dockPeek,
    attention: docked && attention.size > 0,
    open,
    menu: menus.quick,
    appMenu: menus.appKey !== null,
    trayMenu: menus.tray,
    powerMenu: menus.power,
    dockOverflow: (docked || both) && menus.overflow && overflowKeys.length > 0,
    appPeek: (docked || both) && peek !== null,
    request: askSurface,
    done: doneSession ? (nextPrompt ? 'next' : 'plain') : 'none',
    meeting: Boolean(meetingAlert),
    reminder: reminders.shown !== null,
    sent: Boolean(queueSent),
    focusDone: Boolean(focusCard),
    vpnGame: Boolean(vpnNotice.notice),
    keyOsd: Boolean(keyOsd),
    phoneClip: Boolean(phoneClip),
    screenshot: screenshot.shot !== null,
    gameAsk: gameAsk.ask !== null,
    battery: Boolean(batteryAlert),
    usage: Boolean(usageAlert),
    summary: Boolean(summary),
    printer: Boolean(printer.alert),
    held: Boolean(held),
    remotePower: Boolean(remotePower.countdown),
    altTab: altTab.visible,
    screenView: screenShare.share.on,
    screenCard: screenShare.card,
    shortcutCard: Boolean(shortcutRun || appClose),
    scriptNotice: Boolean(scriptNotice.notice),
    news: whatsNew.news !== null,
    phoneInbox: phoneInbox.card !== null,
    quiet: quiet.hush,
  }
  // O host só observa as janelas com o dock à mostra (no Dock · Neko, só com o mouse em cima, um aviso ou um cartão)
  // ou, no Modo Notch, com o painel aberto na aba Apps (prévia das janelas dos fixados)
  const dockVisible = docked && resolveSurfaces(surfaceInput, panelAt, menuAt).dock.dockVisible
  const statusInNotch = !docked && notchSlots.some((slot) => slot.id === 'status' && slot.on) // o status vem da mesma leitura do dock
  const dock = useDock(docked ? dockVisible : both || statusInNotch || (canDock && active.apps && open && tab === 'apps' && !settingsOpen && !noticesOpen))
  const dockThumbs = useDockThumbs()
  // Visão de tarefas: o host só observa as janelas (e desenha as miniaturas) com ela aberta
  const windowsView = useWindowsView(open && windowsOpen && can(capabilities, 'windowsView'))
  const windowThumbs = useWindowThumbs()
  // a visão de tarefas no painel do dock de "Os dois": as miniaturas são desenhadas na janela do dock
  const reportWindowThumbs = windowThumbs.report
  const windowThumbsDock = useMemo(() => ({ shown: windowThumbs.shown, report: (items: DockThumbSlot[]) => reportWindowThumbs(items, 'dock') }), [windowThumbs.shown, reportWindowThumbs])
  // Blocos com miniatura ao vivo na prévia: ajuste ligado, host com a capacidade e fora do Modo Jogo (nele, sempre a lista)
  const thumbsOn = (docked || both) && settings.dock.thumbnails && can(capabilities, 'dockThumbs') && !game
  const appMenuApp = menus.appKey ? dock.apps.find((a) => a.key === menus.appKey) : undefined
  // Recentes (jump list) do app do menu: só com a capacidade dockJump e o menu à mostra; a seção entra quando a lista chega e cabe na janela
  const jumpList = useDockJump(appMenuApp && can(capabilities, 'dockJump') ? appMenuApp.key : null)
  const cardWin: Window = dockWin ? dockWin.win : window // a janela em que os cartões do dock aparecem (a do dock, em "Os dois")
  const jumpRows = appMenuApp ? dockJumpFit(appMenuApp, jumpList.length, view(cardWin)) : 0
  // Bandeja: o menu do "^" pede a lista completa; só o dock à mostra (com a opção ligada e fora do Modo Jogo) pede só os ícones promovidos
  const showTrayIcons = (docked || both) && dockSlots.some((slot) => slot.id === 'trayIcons' && slot.on) && can(capabilities, 'tray') && !game
  const tray = useTray(menus.tray ? 'full' : showTrayIcons && (dockVisible || both) ? 'promoted' : 'off')
  const drives = useDrives() // unidades removíveis: contam na altura do menu do "^"
  // Prévia: só com o app ainda tendo janelas (fechou a última pelo ×: o cartão some)
  const peekApp = peek ? dock.apps.find((a) => a.key === peek.key) : undefined
  // Abas do navegador (Opera GX) ao lado da prévia: o host lê uma vez ao abrir; em chamada (discreto) e no Modo Jogo nem pede (o host também confere). Só chegam abas de navegador
  const tabsOn = (docked || both) && settings.dock.browserTabs && can(capabilities, 'browserTabs') && !game && !quiet.discreet
  const dockTabs = useDockTabs(tabsOn && peekApp ? peekApp.key : null)
  const peekTabs = peekApp ? tabsForApp(peekApp, dockTabs.windows) : []
  const surfaces = resolveSurfaces({ ...surfaceInput, appMenu: Boolean(appMenuApp), appPeek: (docked || both) && Boolean(peekApp && peekApp.windows.length) }, panelAt, menuAt)
  const surface = docked ? surfaces.dock : surfaces.notch // a da janela principal
  const card = surface.card
  // Avisos empilhados: os cartões que esperam atrás do de cima (contador dos pedidos, chip "+2" e, no Modo Notch, as bordas)
  const pending = pendingCards({ ...surfaceInput, appPeek: false })
  const stack = card && pending[0] === card ? cardStack(pending, askPick.count, askPick.index) : NO_STACK
  const dockSideKind = both ? surfaces.dock.card : null // o cartão da janela do dock de "Os dois"
  const peekCard = both ? dockSideKind : card // o cartão da janela em que a prévia aparece
  // O que os temporizadores da prévia leem (sempre o estado de agora)
  const trackPeek = peeker.track
  useEffect(() => {
    trackPeek(dock.apps, peekCard)
  })
  // Outro cartão tomou a vez (menu, painel, aviso) ou o app ficou sem janelas: a prévia pendente não volta sozinha depois
  const peekGone = peek !== null && (Boolean(peekCard && peekCard !== 'appPeek') || !peekApp || peekApp.windows.length === 0)
  if (peekGone) peeker.setPeek(null)
  // Modo Dock: avisos de baixa prioridade viram um trecho ao lado do Neko (o dock continua na tela)
  const dockNoticeOther: DockNoticeData | null =
    surface.dockNotice === 'done' && doneSession
      ? { kind: 'done', session: doneSession }
      : surface.dockNotice === 'sent' && queueSent
        ? { kind: 'sent', sent: queueSent, label: queueTargetList.find((t) => t.id === queueSent.session)?.label ?? 'Claude Code' }
        : surface.dockNotice === 'battery' && batteryAlert
          ? { kind: 'battery', device: batteryAlert }
          : surface.dockNotice === 'usage' && usageAlert
            ? { kind: 'usage', alert: usageAlert }
            : surface.dockNotice === 'summary' && summary
              ? { kind: 'summary', summary }
              : surface.dockNotice === 'printer' && printer.alert
                ? { kind: 'printer', notice: printer.alert, name: printer.state.name }
                : null
  const dockNotice: DockNoticeData | null = surface.dockNotice === 'vpnGame' && vpnNotice.notice ? { kind: 'vpnGame', notice: vpnNotice.notice } : dockNoticeOther
  // Cartão de novidades: só num momento livre, sem nada na tela em nenhuma das janelas
  const newsMoment = newsFree({ game, inCall, thin: settings.thin, quiet: quiet.hush, dragging, open, busy: card !== null || dockSideKind !== null || dockNotice !== null })
  const trackNews = whatsNew.track
  useEffect(() => trackNews(newsMoment), [trackNews, newsMoment])
  const overflowApps = useMemo(() => overflowKeys.flatMap((key) => dock.apps.find((a) => a.key === key) ?? []), [overflowKeys, dock.apps])
  // Esconder sozinho: só no dock completo (em "Os dois" ele é sempre completo); o cartão, o aviso, a atenção, o arrasto e o teclado (painel) o seguram à mostra
  const autoHideOn = settings.dock.autoHide && (both || (docked && settings.variant.dock === 'full' && !settings.thin))
  const autoHide = useDockAutoHide({ enabled: autoHideOn, held: (both ? dockSideKind : card) !== null || (docked && dockNotice !== null) || attention.size > 0 || dockDrag })
  // Ícones que crescem: a área clicável ganha 12 px para dentro da tela, só com o mouse no dock
  const magnifyOn = magnifyActive({ on: settings.dock.magnify, level: motionLevel, game, dragging: dockDrag })
  const magnifyArea = magnifyPop(magnifyOn, autoHide.pointerIn)
  // Modo Notch: a caixa única mostra o cartão ou, sem cartão, o Neko pendurado (hidden) ou a faixa (closed)
  const mode: Mode = card ? (card === 'panel' ? 'open' : card) : surface.rest === 'thin' ? 'thin' : surface.rest === 'neko' ? 'hidden' : 'closed'
  const closedW = Math.min(Math.max(CLOSED_MIN_W, pillW), docked ? Math.min(DOCK_WINDOW_W, window.innerWidth - DOCK_WINDOW_MARGIN) : Infinity)
  const dockWinW = dockWin ? dockWin.win.innerWidth : 0
  const bothDockW = Math.min(Math.max(CLOSED_MIN_W, dockPillW), Math.min(DOCK_WINDOW_W, dockWinW - DOCK_WINDOW_MARGIN))
  // A tela dos Agentes (dentro da Agora) só existe com o módulo ligado e algum subagente; se sumiram com ela aberta, volta para a Agora
  const hasAgents = agentGroups.some((g) => g.agents.length > 0)
  const agentsShown = agentsOpen && hasAgents && active.agents
  const mediaShown = mediaOpen && active.media // a tela Música só existe com o módulo ligado
  if (mediaOpen && !mediaShown) setMediaOpen(false)
  const notesShown = notesOpen && can(capabilities, 'notes') // a tela Notas só existe com a capacidade (host antigo, Linux e celular não têm)
  if (notesOpen && !notesShown) setNotesOpen(false)
  const tasksShown = tasksOpen && can(capabilities, 'tasks') // a tela Hoje só existe com a capacidade (host antigo, Linux e celular não têm)
  if (tasksOpen && !tasksShown) setTasksOpen(false)
  if (agentsOpen && !agentsShown) setAgentsOpen(false) // ajuste durante a renderização: sem isso a tela reabriria sozinha quando um subagente voltasse
  // Trabalho: estado do host (a aba só aparece com a config da máquina); o host consulta o que está velho quando a aba aparece
  const work = useWork(open && tab === 'work' && !settingsOpen && !noticesOpen, active.work)
  useWorkNotices(work.state.items, active.work)
  // Ponto fixo no rótulo da aba (sem animação): vermelho sem login, âmbar com build rodando
  const workDot = work.state.error?.code === 'login' ? { color: 'bg-red-400', label: 'sem login no trabalho' } : anyRunning(work.state) ? { color: 'bg-amber-300', label: 'build rodando' } : null
  const tabs = visibleTabs({ active, workConfigured: work.state.configured })
  const activeTab: Tab = tabs.some((t) => t.id === tab) ? tab : 'now'
  // Chat: estado do host e resposta ao vivo; pede o estado quando a aba aparece (ponto na aba se a resposta chegou escondida)
  const chat = useChat(open && activeTab === 'chat' && !settingsOpen && !noticesOpen, active.chat)
  // Altura do aviso de pergunta: a medida pelo próprio aviso (estimativa até medir), com teto
  const [questionMeasured, setQuestionMeasured] = useState(0)
  const questionCap = docked ? DOCK_QUESTION_MAX_H : QUESTION_MAX_H // o plano e a pergunta rolam dentro deste teto
  const questionH = ask?.plan ? Math.min(questionCap, questionMeasured || planPeekHeightGuess(ask.plan, questionCap)) : ask?.questions ? Math.min(questionCap, questionMeasured || questionPeekHeight(ask.questions)) : 0
  const powerOpts = useMemo(() => powerOptions(capabilities), [capabilities]) // Hibernar e a contagem de 10 s dependem do host
  const menuW = quickMenuWidth({ multipleScreens: screens.multiple, moved: placement.moved, canLayout, canGame: canGame || game })
  // Prévia: o tamanho vem da janela de agora (P, M ou G mudam o zoom e, com ele, a largura e a altura em px de CSS)
  const peekTabsShown = peekApp !== undefined && peekTabs.length > 0 && peekTabsFit(peekApp, thumbsOn, view(cardWin)) // sem espaço na largura (4 blocos em M, 3 em G), a prévia fica como hoje
  const peekSize = peekApp ? dockPeekSize(peekApp, thumbsOn, view(cardWin), peekTabsShown) : null
  const peekW = peekSize ? peekSize.w : 0
  const peekH = peekSize ? peekSize.h : 0
  // Prévia parada: o cartão terminou de animar na forma de agora (app, centro, tamanho, janela): só então as miniaturas são medidas
  const peekShape = peek ? `${peek.key}|${peek.x}|${peekW}x${peekH}|${cardWin.innerWidth}x${cardWin.innerHeight}` : ''
  // as miniaturas da prévia ficam na janela do dock de "Os dois" (o DWM desenha nela)
  const reportDockThumbs = dockThumbs.report
  const reportThumbs = useCallback((items: DockThumbSlot[]) => reportDockThumbs(items, both ? 'dock' : undefined), [reportDockThumbs, both])
  const { settled: peekSettled, markSettled: markPeekSettled } = usePeekSettle(peekShape, peekCard === 'appPeek', reportThumbs)
  // Faixa do Alt+Tab: o tamanho vem da janela de agora e de quantas janelas há (7 cartões no máximo)
  const altLayout = altTabLayout(altTab.state.items.length, view())
  const altTabThumbsOn = settings.dock.thumbnails && can(capabilities, 'dockThumbs') && !game
  // Altura do painel por tela (lib/panel-size.ts): dock embaixo e ilha que abre para cima usam uma altura só. Na mesma tela a altura só cresce
  // (apagar um item da Fila não encolhe o painel sob o mouse); fechar o painel ou trocar de tela zera
  const pane = currentPane({ windows: windowsOpen, notices: noticesOpen, settings: settingsOpen, tab: activeTab, calendar: calendarOpen, agents: agentsShown, media: mediaShown, notes: notesShown, tasks: tasksShown })
  // O painel de "Os dois" pode estar na janela do dock (cresce para cima, medido nela) ou na do notch
  const panelOnDock = dockSideKind === 'panel'
  const panelShown = mode === 'open' || panelOnDock
  const panelPlace: PanelPlace = docked || panelOnDock ? 'dock' : floating ? 'island' : 'top'
  const panelGrowsUp = panelOnDock ? true : docked ? dockEdge === 'bottom' : up
  const panelArea = { place: panelPlace, gap, view: view(panelOnDock ? cardWin : undefined) }
  // Controle que abre para baixo: a altura do que está à mostra (o DevicePanel conta; null = cheia: edição, tela interna, folha aberta)
  const [contentH, setContentH] = useState<number | null>(null)
  const wantedH = panelHeight({ pane, items: pane === 'queue' ? queue.length : notices.length, growsUp: panelGrowsUp, content: contentH, ...panelArea })
  const [heldH, setHeldH] = useState<{ pane: string; h: number } | null>(null)
  const panelH = panelShown && heldH && heldH.pane === pane ? Math.min(Math.max(heldH.h, wantedH), panelCeiling(panelArea)) : wantedH
  if (panelShown ? !heldH || heldH.pane !== pane || heldH.h !== panelH : heldH) setHeldH(panelShown ? { pane, h: panelH } : null)
  // O Controle que abre para baixo pode ENCOLHER (sair da edição, de uma tela interna ou de uma folha), mas nunca debaixo do mouse: se o ponteiro ficaria fora da altura nova,
  // o painel fecharia sozinho. Nesse caso segura a altura até o painel fechar ou a tela trocar. Onde está o ponteiro (em relação ao topo do painel) vem do pointermove
  const pointerRel = useRef<number | null>(null)
  const shrinkable = panelShown && pane === 'device' && !panelGrowsUp
  useEffect(() => {
    if (!shrinkable) return
    return onSurfaceEvent('pointermove', (event) => {
      const root = queryAnyDoc('[data-part="panel-root"]')
      pointerRel.current = root ? event.clientY - root.getBoundingClientRect().top : null
    })
  }, [shrinkable])
  useEffect(() => {
    if (!shrinkable || !heldH || heldH.pane !== pane || heldH.h <= wantedH) return
    const rel = pointerRel.current
    if (pointerIn.current && rel !== null && rel > wantedH - PANEL_SHRINK_MARGIN) return
    setHeldH({ pane, h: wantedH })
  }, [shrinkable, heldH, pane, wantedH])
  const size = useMemo(() => {
    if (mode === 'open') return { ...SIZES.open, h: panelH }
    if (mode === 'altTab') return { ...SIZES.altTab, w: altLayout.w, h: altLayout.h }
    if (mode === 'closed') return docked ? { w: closedW, h: DOCK_H, r: DOCK_R } : { ...SIZES.closed, w: closedW }
    if (mode === 'thin') return floating ? THIN_ISLAND : SIZES.thin
    if (mode === 'hidden' && docked) return { ...NEKO_SEAT, r: 0 }
    if (mode === 'appMenu' && appMenuApp) return { ...SIZES.appMenu, w: DOCK_MENU_W, h: dockMenuHeight(appMenuApp, jumpRows) }
    if (mode === 'trayMenu') return { ...SIZES.trayMenu, w: DOCK_MENU_W, h: trayMenuHeight(tray.items ? tray.items.length : null, drives.items.length) }
    // Aberto pelo ⏻ do menu rápido (menus.x nulo): do tamanho do menu rápido, no mínimo. Mais estreito, o mouse (que estava no ⏻, na ponta do menu rápido) ficaria fora do cartão novo e o notch fecharia sozinho
    if (mode === 'powerMenu') return { ...SIZES.powerMenu, w: menus.x === null ? Math.max(DOCK_MENU_W, menuW) : DOCK_MENU_W, h: powerMenuHeight(capabilities.platform, powerOpts) }
    if (mode === 'dockOverflow') return { ...SIZES.dockOverflow, ...dockOverflowSize(overflowApps.length, view(cardWin)) }
    if (mode === 'appPeek' && peekW) return { ...SIZES.appPeek, w: peekW, h: peekH }
    if (mode === 'question') return quiet.discreet ? SIZES.permission : { ...SIZES.question, h: questionH }  // em chamada a pergunta vira uma linha só (sem texto nem opções)
    if (mode === 'permission') return quiet.discreet ? SIZES.permission : { ...SIZES.permission, h: permissionHeight(askExtra.reasonOpen || askExtra.alwaysOpen, askDanger) } // o perigoso é mais alto; o campo "Diga o motivo" ou a linha do "Sempre" aberta acrescenta uma linha
    if (mode === 'volume' && keyOsd?.source === 'wheel') return { ...SIZES.volume, w: Math.max(SIZES.volume.w, closedW) } // aberta pela roda: não encolhe a faixa larga, senão o mouse sai de cima no meio do gesto
    if (mode === 'menu') return { ...SIZES.menu, w: menuW }
    if (mode === 'done' && nextPrompt) return { ...SIZES.done, w: DONE_NEXT_W }
    return SIZES[mode]
  }, [mode, panelH, floating, closedW, questionH, askExtra.reasonOpen, askExtra.alwaysOpen, askDanger, quiet.discreet, menuW, nextPrompt, docked, appMenuApp, jumpRows, tray.items, drives.items.length, peekW, peekH, capabilities.platform, powerOpts, menus.x, altLayout.w, altLayout.h, overflowApps.length, cardWin, keyOsd?.source])
  // "Os dois": tamanho do cartão da janela do dock (menus e prévia de um ícone, menu rápido e painel; os avisos são do notch)
  const dockSideSize = useMemo(() => {
    switch (dockSideKind) {
      case 'panel':
        return { ...SIZES.open, h: panelH }
      case 'appMenu':
        return appMenuApp ? { ...SIZES.appMenu, w: DOCK_MENU_W, h: dockMenuHeight(appMenuApp, jumpRows) } : null
      case 'trayMenu':
        return { ...SIZES.trayMenu, w: DOCK_MENU_W, h: trayMenuHeight(tray.items ? tray.items.length : null, drives.items.length) }
      case 'powerMenu':
        return { ...SIZES.powerMenu, w: menus.x === null ? Math.max(DOCK_MENU_W, menuW) : DOCK_MENU_W, h: powerMenuHeight(capabilities.platform, powerOpts) }
      case 'dockOverflow':
        return { ...SIZES.dockOverflow, ...dockOverflowSize(overflowApps.length, view(cardWin)) }
      case 'appPeek':
        return peekW ? { ...SIZES.appPeek, w: peekW, h: peekH } : null
      case 'menu':
        return { ...SIZES.menu, w: menuW }
      default:
        return null
    }
  }, [dockSideKind, panelH, appMenuApp, jumpRows, tray.items, drives.items.length, menus.x, menuW, capabilities.platform, powerOpts, peekW, peekH, overflowApps.length, cardWin])
  // Crescer ou encolher: compara com o tamanho anterior (estado derivado no render); a mola de encolher não balança
  const [sizeDir, setSizeDir] = useState<{ w: number; h: number; dir: 'grow' | 'shrink' }>({ w: size.w, h: size.h, dir: 'grow' })
  if (size.w !== sizeDir.w || size.h !== sizeDir.h) setSizeDir({ w: size.w, h: size.h, dir: size.h > sizeDir.h || (size.h === sizeDir.h && size.w >= sizeDir.w) ? 'grow' : 'shrink' })
  const sizeMotion = sizeTransition(motionLevel, sizeDir.dir)
  // Menu ou prévia de um app (ou menu do "^"): abre centrado no ícone (não no meio do dock), para o mouse ficar em cima dele
  const anchorX = mode === 'appPeek' ? (peek ? peek.x : null) : mode === 'appMenu' || mode === 'trayMenu' || mode === 'powerMenu' || mode === 'dockOverflow' ? menus.x : null
  const placeDx = anchorX !== null ? anchorX - window.innerWidth / 2 : dx
  const center = notchCenter(placeDx, size.w, view())

  // Pedido ou pergunta nova do Claude: som (o host só toca com "som" ligado e fora do Modo Jogo)
  const askId = ask?.id
  useEffect(() => {
    if (askId && askId !== lastAsk.current) send({ type: 'sound', kind: 'attention' }) // o pedido atravessa o silêncio, sempre sem som (o bridge cala)
    lastAsk.current = askId
  }, [askId])

  // Resumo da partida some sozinho depois de um tempo
  useEffect(() => {
    if (!summary) return
    const timer = window.setTimeout(clearSummary, SUMMARY_PEEK_MS)
    return () => window.clearTimeout(timer)
  }, [summary, clearSummary])

  // Modo Dock: base (dock ou Neko sentado) e cartão (o cartão em retângulo próprio: ver useClickArea)
  const dockBaseKind: 'dock' | 'neko' = surface.rest === 'dock' ? 'dock' : 'neko'
  const dockCard: DockStackCard | null = docked && card ? { kind: card, w: size.w, h: size.h, r: size.r, cx: card === 'appPeek' ? (peek ? peek.x : null) : (card === 'appMenu' || card === 'trayMenu' || card === 'powerMenu' || card === 'dockOverflow') && menus.x !== null ? menus.x : null } : null
  // "Os dois": o cartão da janela do dock (o mesmo desenho do Modo Dock: em cima do dock, do tamanho e do centro do ícone)
  const dockSideCard: DockStackCard | null =
    dockSideKind && dockSideSize
      ? { kind: dockSideKind, w: dockSideSize.w, h: dockSideSize.h, r: dockSideSize.r, cx: dockSideKind === 'appPeek' ? (peek ? peek.x : null) : (dockSideKind === 'appMenu' || dockSideKind === 'trayMenu' || dockSideKind === 'powerMenu' || dockSideKind === 'dockOverflow') && menus.x !== null ? menus.x : null }
      : null
  const { settleDock, settleIsland } = useClickArea({ docked, mode, size, placeDx, dx, floating, up, gap, sizeSetting: settings.size, dockEdge, dockBaseKind, closedW, dockCard, hidden: autoHide.hidden, pop: dockBaseKind === 'dock' ? magnifyArea : 0 })
  // "Os dois": a área clicável da janela do dock (o dock fica sempre inteiro na base e sem cartão; os cartões são todos do notch)
  const dockArea = useClickArea({
    docked: true,
    enabled: both,
    surface: 'dock',
    win: dockWin?.win,
    mode: 'closed',
    size: { w: bothDockW, h: DOCK_H, r: DOCK_R },
    placeDx: 0,
    dx: 0,
    floating: false,
    up: false,
    gap,
    sizeSetting: settings.size,
    dockEdge: 'bottom',
    dockBaseKind: 'dock',
    closedW: bothDockW,
    dockCard: dockSideCard,
    hidden: autoHide.hidden,
    pop: magnifyArea,
  })

  useEffect(() => {
    queueSize.current = queue.length
  }, [queue.length])

  // Host ajusta a memória do WebView2 (economia com o notch fechado); em "Os dois" diz também em qual janela o painel está,
  // e a janela de onde ele saiu ao trocar de lado recebe o fechamento antes
  const panelSent = useRef<{ open: boolean; surface: SurfaceId } | null>(null)
  useEffect(() => {
    const surface: SurfaceId = both ? panelAt : 'notch'
    const was = panelSent.current
    if (was?.open && (!open || was.surface !== surface)) send({ type: 'panel', open: false, ...(was.surface === 'dock' ? { surface: 'dock' as const } : null) })
    if (open) send({ type: 'panel', open: true, ...(surface === 'dock' ? { surface: 'dock' as const } : null) })
    else if (!was) send({ type: 'panel', open: false })
    panelSent.current = { open, surface }
  }, [open, panelAt, both])
  // A janela do dock apareceu ou saiu ("Os dois" ligou ou desligou): o que estava aberto fecha e os lados voltam para o notch
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'dockWindow') return
        closePanel()
        setPanelAt('notch')
        setMenuAt('notch')
      }),
    [closePanel],
  )

  // Host avisa que o cursor saiu (o WebView2 às vezes perde o pointerleave quando o mouse sai rápido)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'pointer' || message.inside || typing.current || heldOpen.current) return
        // o mouse saindo de uma janela só fecha o que está nela: o painel do outro lado continua
        if (message.surface === 'dock') {
          window.clearTimeout(dockCloseTimer.current)
          dockCloseTimer.current = window.setTimeout(() => closeSide('dock'), CLOSE_DELAY_MS)
          return
        }
        window.clearTimeout(openTimer.current)
        window.clearTimeout(closeTimer.current)
        closeTimer.current = window.setTimeout(both ? () => closeSide('notch') : closePanel, CLOSE_DELAY_MS)
        window.clearTimeout(peekOffTimer.current)
        peekOffTimer.current = window.setTimeout(() => setDockPeek(false), DOCK_PEEK_OFF_MS)
      }),
    [closePanel, closeSide, both],
  )

  // Cartão que aparece sozinho: os botões só aceitam clique CARD_ARM_MS depois (o clique que já vinha não cai em "Permitir")
  const armKey = card && SELF_CARDS.includes(card) ? `${card}|${ask?.id ?? ''}|${donePeek ?? ''}|${reminders.shown?.id ?? ''}|${card === 'screenshot' ? (screenshot.shot?.id ?? '') : ''}|${card === 'gameAsk' ? gameAsk.seq : ''}` : ''
  const [armedKey, setArmedKey] = useState('')
  useEffect(() => {
    if (!armKey) return
    const timer = window.setTimeout(() => setArmedKey(armKey), CARD_ARM_MS)
    return () => window.clearTimeout(timer)
  }, [armKey])
  const armed = !armKey || armedKey === armKey
  // Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega o cartão de permissão (o host só registra a tecla; use-ask-keys.ts confere de novo o que está na tela)
  const askKeys = useAskKeys({
    on: canAskKeys(capabilities) && settings.askKeys,
    ask,
    shown: card === 'permission' || dockSideKind === 'permission',
    discreet: quiet.discreet,
    extraOpen: askExtra.reasonOpen || askExtra.alwaysOpen,
    armed,
    onAllow: (request) => decide(request, 'permitir'),
    onDeny: (request) => decide(request, 'negar'),
  })
  // Pergunta: Ctrl+Alt da esquerda + número (use-question-keys.ts, dentro do cartão)
  const questionKeysOn = canAskKeys(capabilities) && settings.askKeys && !quiet.discreet && (card === 'question' || dockSideKind === 'question')

  usePanelClose(closePanel, heldOpen)

  // at = a janela em que o painel abre ("Os dois"; nos outros modos sempre o notch). Aberto num lado e pedido no outro: fecha, troca de lado e
  // abre no quadro seguinte (sem animação cruzada entre as duas janelas)
  const openPanel = useCallback(
    (at: SurfaceId = 'notch') => {
      window.clearTimeout(closeTimer.current)
      window.clearTimeout(dockCloseTimer.current)
      setDonePeek(null)
      closeMenu()
      dismissPeek()
      if (open && panelAtRef.current !== at) {
        setOpen(false)
        setPanelAt(at)
        window.setTimeout(() => setOpen(true), PANEL_SWAP_MS)
        return
      }
      setPanelAt(at)
      setOpen(true)
    },
    [closeMenu, dismissPeek, open],
  )
  // Abertura sem destino pedido (mouse na faixa, clique, mouse no dock ou no Neko): painel fechado volta ao que mostrava ao fechar, dentro de
  // LAST_PANE_MS (lib/last-pane.ts), senão abre na Agora; já aberto não mexe (trocar de janela em "Os dois" continua no que está aberto)
  const openLast = useCallback(
    (at: SurfaceId = 'notch') => {
      if (!shown.current.open) {
        const want = paneToOpen(lastPane.current, Date.now())
        setNoticesOpen(false)
        setWindowsOpen(false)
        setTab(want.tab)
        if (want.sheet === 'settings') openSettings(want.page ?? 'general')
        else {
          setSettingsOpen(false)
          // a tela que sumiu (Agenda desligada, música parou, sem agentes) não volta: fica só a aba
          setCalendarOpen(want.sheet === 'calendar' && active.agenda)
          setAgentsOpen(want.sheet === 'agents' && hasAgents && active.agents)
          setMediaOpen(want.sheet === 'media' && active.media && media.length > 0)
          setNotesOpen(want.sheet === 'notes' && can(capabilities, 'notes'))
          setTasksOpen(want.sheet === 'tasks' && can(capabilities, 'tasks'))
        }
      }
      openPanel(at)
    },
    [openPanel, openSettings, active.agenda, active.agents, active.media, media.length, hasAgents, capabilities],
  )
  // Aberto por um aviso do Claude (permissão / terminou): vai direto para a aba Agora, no notch
  const openNow = useCallback(() => {
    setTab('now')
    openPanel('notch')
  }, [openPanel])
  // Abre um destino do notch (botões do dock, chips, hora e pedidos do host, como a tecla Win); keyboard: o pedido veio do teclado
  // (só as partes do host chegam pelo teclado). Destinos: tabela da seção 5 de docs/refatoracao-modos-notch-dock.md
  const openPart = useCallback(
    (target: PanelTarget, opts?: { keyboard?: boolean; at?: SurfaceId }) => {
      // Em "Os dois": quem pediu escolhe a janela; o que vem das teclas Win segue a tabela (Win, Win+S, Win+B e Win+Tab no dock; Win+N e Win+A no notch)
      const at: SurfaceId = both ? (opts?.at ?? (opts?.keyboard && typeof target === 'string' ? partSurface(target) : 'notch')) : 'notch'
      if (opts?.keyboard) {
        // Win de novo com a mesma parte aberta pelo teclado: fecha (alterna)
        const v = shown.current
        const current = !v.open || v.settings || v.calendar ? null : v.windows ? 'windows' : v.notices ? 'notices' : v.tab === 'apps' ? (v.pane === 'tray' ? 'tray' : 'apps') : v.tab === 'device' ? 'device' : null
        if (heldOpen.current && current === target) {
          closePanel()
          return
        }
        heldOpen.current = true
        send({ type: 'keyboard', on: true, ...(both && at === 'dock' ? { surface: 'dock' as const } : null) })
        // O Windows não passou o foco para o notch (sem foco não dá para usar o teclado): volta a seguir o mouse
        window.clearTimeout(focusCheck.current)
        focusCheck.current = window.setTimeout(() => {
          if (!heldOpen.current || anyFocus()) return
          heldOpen.current = false
          if (!pointerIn.current && !typing.current) closeTimer.current = window.setTimeout(closePanel, CLOSE_DELAY_MS)
        }, FOCUS_CHECK_MS)
      }
      if (target === 'notices') setNoticesRequest(null) // aberto sem filtro (o selo do dock pede o filtro logo depois)
      const view = panelView(target, active.agenda)
      setSettingsOpen(false)
      setCalendarOpen(false)
      setAgentsOpen(view.agents)
      setMediaOpen(view.media)
      setNotesOpen(view.notes)
      setTasksOpen(view.tasks)
      setNoticesOpen(view.notices)
      setWindowsOpen(view.windows)
      if (view.tab) setTab(view.tab)
      if (view.appsPane) setAppsPane(view.appsPane)
      if (view.calendar) setCalendarOpen(true)
      if (view.background) setNoteRequest((r) => ({ view: 'background', key: (r?.key ?? 0) + 1 }))
      if (view.printer) setNoteRequest((r) => ({ view: 'printer', key: (r?.key ?? 0) + 1 }))
      if (view.settings) openSettings(view.settings)
      setKeyboardHint(Boolean(opts?.keyboard))
      setFocusRequest((n) => n + 1)
      openPanel(at)
    },
    [openPanel, closePanel, openSettings, active.agenda, both],
  )
  // O que é aberto de dentro do painel (a aba Apps, o launcher, os Ajustes) fica na janela em que o painel já está
  const openPartInPanel = useCallback((target: PanelTarget, opts?: { keyboard?: boolean }) => openPart(target, { ...opts, at: panelAtRef.current }), [openPart])
  // Selo ou menu de um app do dock: os Avisos abrem na seção Windows, só com as notificações desse app (chave do app no dock)
  const openNotifFeed = useCallback(
    (key: string) => {
      openPart('notices', { at: 'dock' }) // o selo do ícone é do dock: os Avisos abrem ali
      setNoticesRequest({ filter: key, key: Date.now() })
    },
    [openPart],
  )
  useEffect(() => {
    shown.current = { open, settings: settingsOpen, calendar: calendarOpen, agents: agentsShown, media: mediaShown, notes: notesShown, tasks: tasksShown, notices: noticesOpen, windows: windowsOpen, tab, pane: appsPane }
  })
  // Host pede para abrir uma parte (tecla Win): abre e confirma
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'shellOpen') return
        if (message.part === 'slot') {
          send({ type: 'shellAck', part: 'slot' }) // Win+1…9: quem abre a vaga é o DockBar (ele tem a lista que aparece); aqui só confirma
          return
        }
        openPart(message.part, { keyboard: true })
        send({ type: 'shellAck', part: message.part })
      }),
    [openPart],
  )
  // Arquivo de ajustes escolhido: a caixa do sistema fechou o painel, então a prévia reabre a página Perfis. Uma vez por arquivo (token):
  // a página pede o estado ao montar, e reabrir a cada resposta não teria fim
  const transferToken = useRef<string | null>(null)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'settingsTransfer' || message.state !== 'preview' || !message.token || message.token === transferToken.current) return
        transferToken.current = message.token
        openPart({ settings: 'profiles' })
      }),
    [openPart],
  )

  // Com pedido de permissão ou pergunta na tela, o notch não abre o painel sozinho (dá para clicar nos botões)
  // Avisos com botão também não: "terminou" com prompt na fila, foco acabou, resumo da partida
  const canOpenPanel = !(NO_AUTO_OPEN.includes(mode) || (mode === 'done' && nextPrompt))
  const handleEnter = () => {
    heldOpen.current = false
    pointerIn.current = true
    window.clearTimeout(closeTimer.current)
    window.clearTimeout(peekOffTimer.current)
    if (dragging || drag.started() || !canOpenPanel) return
    if (docked) {
      // Modo dock: nos ícones passar o mouse não abre o painel (quem abre é a zona do Neko, dentro do DockBar).
      // Exibição dinâmica: parar o mouse no Neko sentado mostra o dock, não o painel
      if (mode === 'hidden') openTimer.current = window.setTimeout(() => setDockPeek(true), HIDDEN_WAKE_MS)
      if (mode === 'hidden' || mode === 'closed') return
    }
    // Mouse já parado aqui quando o notch inicia: sem os ajustes não se sabe se é para abrir por mouse ou por clique, então não abre
    if (!settingsLoaded) return
    // Abrir por clique: passar o mouse só acorda o Neko pendurado (exibição dinâmica)
    if (settings.openPanel === 'click' && mode !== 'hidden') return
    openTimer.current = window.setTimeout(() => openLast(), mode === 'hidden' ? HIDDEN_WAKE_MS : mode === 'thin' ? THIN_WAKE_MS : OPEN_DELAY_MS)
  }
  const handleLeave = () => {
    pointerIn.current = false
    suppressHoverOpen.current = false
    releasePeek()
    window.clearTimeout(openTimer.current)
    if (docked) {
      window.clearTimeout(peekOffTimer.current)
      peekOffTimer.current = window.setTimeout(() => setDockPeek(false), DOCK_PEEK_OFF_MS)
    }
    if (typing.current) return
    closeTimer.current = window.setTimeout(both ? () => closeSide('notch') : closePanel, CLOSE_DELAY_MS)
  }
  // "Os dois": a janela do dock tem as entradas e saídas dela. Passar o mouse nela nunca abre o painel (quem abre é o Neko do dock)
  // e sair dela fecha só o que está nela
  const handleEnterDock = () => {
    heldOpen.current = false
    pointerIn.current = true
    window.clearTimeout(dockCloseTimer.current)
  }
  const handleLeaveDock = () => {
    pointerIn.current = false
    suppressHoverOpen.current = false
    releasePeek()
    if (typing.current) return
    window.clearTimeout(dockCloseTimer.current)
    dockCloseTimer.current = window.setTimeout(() => closeSide('dock'), CLOSE_DELAY_MS)
  }
  // Dock: a zona do Neko abre o painel (parar o mouse ou clicar); nunca no meio de um arrasto.
  // Parar o mouse logo depois de levar a outro app não abre (até sair da área); clicar abre sempre
  const openFromDock = (via?: 'hover') => {
    if (dragging || drag.started()) return
    if (via === 'hover' && suppressHoverOpen.current) return
    openLast(both ? 'dock' : 'notch')
  }
  // Ação do dock que leva a outro app: fecha o cartão (o app aparece sem nada por cima) e trava a abertura por passar o mouse
  const leaveForApp = useCallback(() => {
    suppressHoverOpen.current = true
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
    closePanel()
  }, [closePanel])
  const dockActions = useMemo<typeof dock.actions>(
    () => ({
      ...dock.actions,
      click: (key: string) => {
        blockPeek(key)
        leaveForApp()
        dock.actions.click(key)
      },
      launch: (key: string) => {
        blockPeek(key)
        leaveForApp()
        dock.actions.launch(key)
      },
      jumpOpen: (key: string, id: string) => {
        blockPeek(key)
        leaveForApp()
        dock.actions.jumpOpen(key, id)
      },
      window: (id: string, action: DockWindowAction) => {
        leaveForApp()
        dock.actions.window(id, action)
      },
    }),
    [dock.actions, leaveForApp, blockPeek],
  )
  const trayActions = useMemo<typeof tray.actions>(
    () => ({
      open: (id: string, mode?: 'app') => {
        leaveForApp()
        tray.actions.open(id, mode)
      },
      // o menu do app abre junto do mouse: o notch sai da frente
      menu: (id: string) => {
        leaveForApp()
        tray.actions.menu(id)
      },
      windows: () => {
        leaveForApp()
        tray.actions.windows()
      },
      // fechar e forçar ficam no menu: mostram o andamento ali
      close: tray.actions.close,
      kill: tray.actions.kill,
      dismissClose: tray.actions.dismissClose,
    }),
    [tray.actions, leaveForApp],
  )
  // Aviso do dock: clicar abre o painel e dispensa o aviso; o × só dispensa
  const dismissDockNotice = () => {
    if (!dockNotice) return
    if (dockNotice.kind === 'vpnGame') vpnNotice.dismiss()
    else if (dockNotice.kind === 'done') {
      window.clearTimeout(doneTimer.current)
      setDonePeek(null)
    } else if (dockNotice.kind === 'sent') dismissSent()
    else if (dockNotice.kind === 'battery') dismissBattery()
    else if (dockNotice.kind === 'usage') dismissUsage()
    else if (dockNotice.kind === 'printer') printer.dismiss()
    else clearSummary()
  }
  // Os mesmos chips do notch fechado do topo (o dock reaproveita); cada superfície mostra os seus itens (slots), na ordem dos Ajustes
  const chipBase: Omit<ClosedChipsProps, 'slots' | 'items'> = {
    limit,
    limitLabel,
    playing,
    images,
    system: miniSystem,
    power: miniPower,
    fps,
    queueCount: queue.length,
    usage: usageState.sources,
    agents: agentGroups,
    focus,
    docked,
    onOpen: (target) => openPart(target),
    onScreenView: screenShare.showCard,
  }
  const chips: ClosedChipsProps = { ...chipBase, slots: docked ? dockSlots : notchSlots, items: chipItems((docked ? dockSlots : notchSlots).filter((slot) => slot.on).map((slot) => slot.id), settings.closed) }
  const dockChips: ClosedChipsProps = { ...chipBase, slots: dockSlots, items: chipItems(dockSlots.filter((slot) => slot.on).map((slot) => slot.id), settings.closed) }

  const focusSession = useCallback((project: string, origin: ClaudeSessionOrigin) => send({ type: 'focus', project, origin }), [])
  const mediaAction = useCallback((id: string, action: MediaAction) => send({ type: 'media', id, action }), [])
  const focusMedia = useCallback((id: string) => send({ type: 'mediaFocus', id }), [])
  const deviceActions = useDeviceActions(patch)
  const { launcherContext, runLauncherCommand } = useLauncherCommands({ capabilities, active, game, layout: both ? 'both' : docked ? 'dock' : 'notch', controls, settings, saveSettings, deviceActions, openPart: openPartInPanel, closePanel })

  // Menu de um app do dock: abre no dock (o cartão do "…" também o usa)
  const onDockAppMenu = (key: string, x: number) => {
    window.clearTimeout(closeTimer.current)
    window.clearTimeout(dockCloseTimer.current)
    dismissPeek()
    openMenuAt({ kind: 'app', key, x }, 'dock')
  }
  // O JSX de cada cartão, feito uma vez (o desenho é o mesmo em qualquer janela): `shows` diz se algum lado mostra o cartão
  const shows = (kind: CardKind) => card === kind || dockSideKind === kind
  const cardNodes: Partial<Record<CardKind, ReactNode>> = {
    appMenu: shows('appMenu') && appMenuApp && (
        <DockAppMenu
          app={appMenuApp}
          icons={appIcons}
          actions={dockActions}
          onDone={() => closeMenu('app')}
          toasts={can(capabilities, 'notifList') && can(capabilities, 'dockBadges') && settings.dock.notifications ? (dock.badges.get(appMenuApp.key) ?? 0) : 0}
          onNotifications={() => openNotifFeed(appMenuApp.key)}
          jump={jumpList.slice(0, jumpRows)}
        />
      ),
    appPeek: shows('appPeek') && peekApp && (
        <DockPeek
          app={peekApp}
          icons={appIcons}
          thumbs={thumbsOn}
          settled={peekSettled}
          thumbsShown={dockThumbs.shown}
          onThumbs={reportThumbs}
          onFocus={(id) => dockActions.window(id, 'focus')}
          onClose={(id) => dock.actions.window(id, 'close')}
          tabs={peekTabsShown ? peekTabs : undefined}
          onTab={(id) => {
            dockTabs.open(id) // primeiro: o leaveForApp fecha a prévia e a limpeza faz o host esquecer a lista
            leaveForApp()
          }}
          onPointerEnter={peeker.enter}
          onPointerLeave={peeker.leave}
        />
      ),
    dockOverflow: shows('dockOverflow') && overflowApps.length > 0 && (
      <DockOverflowCard apps={overflowApps} dock={{ ...dock, actions: dockActions }} notifications={settings.dock.notifications} onNotifs={openNotifFeed} onMenu={onDockAppMenu} />
    ),
    trayMenu: shows('trayMenu') && <TrayMenu items={tray.items} icons={appIcons} actions={trayActions} closing={tray.closing} onNote={() => openPart('device')} onDone={() => closeMenu('tray')} />,
    powerMenu: shows('powerMenu') && (
        <PowerMenu
          platform={capabilities.platform}
          {...powerOpts}
          onRun={(item) => {
            closeMenu('power')
            send(powerItemMessage(item))
          }}
          onClose={() => closeMenu('power')}
        />
      ),
    permission: shows('permission') && ask &&
        (ask.queue ? (
          <QueueAskPeek request={ask} onAnswer={(yes) => decide(ask, yes ? 'permitir' : 'negar')} onOpen={openNow} discreet={quiet.discreet} />
        ) : (
          <PermissionPeek
            request={ask}
            onDecide={(d, message) => decide(ask, d, message)}
            onOpen={openNow}
            discreet={quiet.discreet}
            reasonOpen={askExtra.reasonOpen}
            onOpenReason={askExtra.openReason}
            onCloseReason={askExtra.closeReason}
            alwaysOpen={askExtra.alwaysOpen}
            onOpenAlways={askExtra.openAlways}
            onCloseAlways={askExtra.closeAlways}
            onAlways={() => alwaysAllow(ask)}
            onTyping={setTyping}
            keyHints={askKeys}
          />
        )),
    question: (
      <>
        {shows('question') && ask && quiet.discreet && <DiscreetQuestionPeek request={ask} onOpen={openNow} onTerminal={() => decide(ask, 'terminal')} />}
        {shows('question') && ask && !quiet.discreet && ask.plan && (
          <PlanPeek
            key={ask.id}
            request={{ ...ask, plan: ask.plan }}
            cardMax={questionCap}
            reasonOpen={askExtra.reasonOpen}
            onApprove={() => decide(ask, 'permitir')}
            onRequestChange={(text) => decide(ask, 'negar', text)}
            onOpenReason={askExtra.openReason}
            onCloseReason={askExtra.closeReason}
            onOpenApp={() => openToApprove(ask)}
            onTerminal={() => decide(ask, 'terminal')}
            onTyping={setTyping}
            onHeight={setQuestionMeasured}
          />
        )}
        {shows('question') && ask && !quiet.discreet && !ask.plan && (
          <QuestionPeek key={ask.id} request={ask} onAnswer={(a, free) => answer(ask, a, free)} onTerminal={() => decide(ask, 'terminal')} onTyping={setTyping} onHeight={setQuestionMeasured} keys={{ on: questionKeysOn, armed }} cardMax={questionCap} />
        )}
      </>
    ),
    menu: shows('menu') && (
        <QuickMenuCard
          game={game}
          settings={settings}
          saveSettings={saveSettings}
          onClose={() => closeMenu('quick')}
          onPower={() => openMenuAt({ kind: 'power', x: null }, menuAt)}
          moved={placement.moved}
          docked={docked}
          layoutAt={both ? menuAt : undefined}
          canLayout={canLayout}
          screens={screens}
        />
      ),
    done: shows('done') && doneSession && (
        <DonePeek
          session={doneSession}
          next={nextPrompt}
          onOpen={openNow}
          onUseNext={() => {
            if (nextPrompt) queueActions.use(nextPrompt.id, doneSession.project, doneSession.origin)
            setDonePeek(null)
          }}
        />
      ),
    sent: shows('sent') && queueSent && <QueueSentPeek sent={queueSent} label={queueTargetList.find((t) => t.id === queueSent.session)?.label ?? 'Claude Code'} onClose={dismissSent} />,
    focus: shows('focus') && focusCard && (
        <FocusPeek
          event={focusCard.event}
          text={focusCard.text}
          onMore={() => {
            setFocusDone(null)
            moreFocus(focusCard.ended, FOCUS_MORE_MIN)
          }}
          onStart={() => {
            setFocusDone(null)
            startFocus(focusCard.ended.minutes, focusCard.ended.breakMinutes, undefined, focusCard.ended.task)
          }}
          onStop={() => {
            setFocusDone(null)
            stopFocus()
          }}
          onClose={() => setFocusDone(null)}
        />
      ),
    held: shows('held') && held && (
      <HeldPeek
        line={held.line}
        onSee={() => {
          dismissHeld()
          openPart('notices')
        }}
        onClose={dismissHeld}
      />
    ),
    volume: shows('volume') && keyOsd && <KeyOsd info={keyOsd} />,
    phoneClip: shows('phoneClip') && phoneClip && <PhoneClipCard item={phoneClip} />,
    screenshot: shows('screenshot') && screenshot.shot && <ScreenshotCard shot={screenshot.shot} card={screenshot} phoneEnabled={settings.phone.enabled} discreet={quiet.discreet} />,
    gameAsk: shows('gameAsk') && gameAsk.ask && <GameAskCard ask={gameAsk.ask} card={gameAsk} />,
    meeting: shows('meeting') && meetingAlert && <MeetingPeek alert={meetingAlert} onJoin={agendaActions.joinCall} onClose={dismissMeeting} />,
    reminder: shows('reminder') && reminders.shown && <ReminderPeek reminder={reminders.shown} discreet={quiet.discreet} onSnooze={(minutes) => reminders.snooze(reminders.shown!.id, minutes)} onDone={() => reminders.done(reminders.shown!.id)} />,
    battery: shows('battery') && batteryAlert && <BatteryPeek device={batteryAlert} onClose={dismissBattery} />,
    usage: shows('usage') && usageAlert && <UsagePeek alert={usageAlert} onClose={dismissUsage} />,
    summary: shows('summary') && summary && <GameSummaryPeek summary={summary} onClose={clearSummary} />,
    remotePower: shows('remotePower') && remotePower.countdown && <RemotePowerCard action={remotePower.countdown.action} seconds={remotePower.seconds} origin={remotePower.origin} onCancel={remotePower.cancel} onNow={remotePower.now} />,
    altTab: shows('altTab') && altTab.state.open && <AltTabStrip state={altTab.state} layout={altLayout} thumbsOn={altTabThumbsOn} thumbs={windowThumbs} onPick={altTab.pick} />,
    printer: shows('printer') && printer.alert && (
        <PrinterPeek
          notice={printer.alert}
          name={printer.state.name}
          onOpen={() => {
            printer.dismiss()
            openPart('printer')
          }}
          onClose={printer.dismiss}
        />
      ),
    vpnGame: shows('vpnGame') && vpnNotice.notice && <VpnGamePeek notice={vpnNotice.notice} onClose={vpnNotice.dismiss} />,
    shortcut: shows('shortcut') && (appClose || shortcutRun) && <ShortcutCard run={shortcutRun} appClose={appClose} />,
    scriptNotice: shows('scriptNotice') && scriptNotice.notice && <ScriptNoticeCard notice={scriptNotice.notice} onClose={scriptNotice.dismiss} />,
    news: shows('news') && whatsNew.news && (
      <WhatsNewCard
        news={whatsNew.news}
        wave={settings.neko.gestures !== 'none'}
        onSee={() => {
          whatsNew.dismiss()
          wantNewsList()
          openPart({ settings: 'about' })
        }}
        onClose={whatsNew.dismiss}
      />
    ),
    phoneInbox: shows('phoneInbox') && phoneInbox.card && <PhoneInboxCard item={phoneInbox.card} onAct={phoneInbox.act} onClose={phoneInbox.hide} />,
    screenView: shows('screenView') && screenShare.share.on && <ScreenViewCard share={screenShare.share} onStop={screenShare.stop} onClose={screenShare.hideCard} />,
    panel: shows('panel') && (
        <PanelView
          keyOsd={keyOsd}
          docked={docked || both}
          onWheelVolume={wheelVolume && !panelOnDock ? wheel.onWheel : undefined}
          tabs={tabs}
          activeTab={activeTab}
          pane={pane}
          setTab={setTab}
          settingsOpen={settingsOpen}
          setSettingsOpen={setSettingsOpen}
          calendarOpen={calendarOpen}
          setCalendarOpen={setCalendarOpen}
          agentsOpen={agentsShown}
          setAgentsOpen={setAgentsOpen}
          mediaOpen={mediaShown}
          setMediaOpen={setMediaOpen}
          notesOpen={notesShown}
          setNotesOpen={setNotesOpen}
          notes={notes}
          notesActions={notesActions}
          tasksOpen={tasksShown}
          setTasksOpen={setTasksOpen}
          tasks={tasks}
          tasksActions={tasksActions}
          noticesOpen={noticesOpen}
          setNoticesOpen={setNoticesOpen}
          noticesRequest={noticesRequest}
          setNoticesRequest={setNoticesRequest}
          windowsOpen={windowsOpen && can(capabilities, 'windowsView')}
          setWindowsOpen={setWindowsOpen}
          windowsView={windowsView}
          windowThumbs={panelOnDock ? windowThumbsDock : windowThumbs}
          settingsPage={settingsPage}
          onSettingsPage={onSettingsPage}
          openSettings={openSettings}
          openPart={openPartInPanel}
          closePanel={closePanel}
          setTyping={setTyping}
          workDot={workDot}
          unread={unread}
          capabilities={capabilities}
          active={active}
          settings={settings}
          saveSettings={saveSettings}
          usageState={usageState}
          usage={usage}
          clock={clock}
          now={now}
          agenda={agenda}
          agendaBetween={agendaBetween}
          agendaActions={agendaActions}
          notices={notices}
          sessions={sessions}
          requests={requests}
          limit={limit}
          chat={chat}
          work={work}
          queue={queue}
          queueTargets={queueTargetList}
          queueActions={queueActions}
          queueProject={latest.project}
          queueOrigin={latest.origin}
          appsState={appsState}
          appsPane={appsPane}
          setAppsPane={setAppsPane}
          focusRequest={focusRequest}
          keyboardHint={keyboardHint}
          dockApps={dock.apps}
          onDockWindow={dock.actions.window}
          launcher={launcherContext}
          onCommand={runLauncherCommand}
          onNeedDevice={setLauncherWatch}
          agentGroups={agentGroups}
          onFocusSession={focusSession}
          controls={controls}
          system={system}
          deviceActions={deviceActions}
          images={images}
          accessories={accessories}
          noteRequest={noteRequest}
          onContentHeight={setContentH}
          printer={printer}
          media={media}
          onMediaAction={mediaAction}
          onFocusMedia={focusMedia}
          onDecide={decide}
          onAnswer={answer}
          onOpen={openToApprove}
          onAlways={alwaysAllow}
          nextEvent={nextEvent}
        />
      ),
  }
  // O "^" e os menus do ⊞ e do "…": abrem no dock
  const onDockPowerMenu = (x: number) => {
    window.clearTimeout(closeTimer.current)
    window.clearTimeout(dockCloseTimer.current)
    dismissPeek()
    openMenuAt({ kind: 'power', x }, 'dock')
  }
  const onDockOverflow = (x: number) => {
    window.clearTimeout(closeTimer.current)
    window.clearTimeout(dockCloseTimer.current)
    dismissPeek()
    openMenuAt({ kind: 'overflow', x }, 'dock')
  }
  const onDockTrayMenu = (x: number) => {
    window.clearTimeout(closeTimer.current)
    window.clearTimeout(dockCloseTimer.current)
    dismissPeek()
    openMenuAt({ kind: 'tray', x }, 'dock')
  }
  // O dock do Modo Dock
  const dockBar = (
      <DockBar
        dock={{ ...dock, actions: dockActions }}
        options={settings.dock}
        chips={chips}
        mood={mood}
        look={look}
        nekoHint={nekoHint}
        game={game}
        hoverOpen={settings.openPanel === 'hover'}
        notice={
          dockNotice
            ? (maxWidth) => (
                <DockNotice
                  data={dockNotice}
                  maxWidth={maxWidth}
                  onOpen={() => {
                    dismissDockNotice()
                    if (dockNotice.kind === 'vpnGame') return // só informa: clicar dispensa
                    if (dockNotice.kind === 'done') openNow()
                    else if (dockNotice.kind === 'printer') openPart('printer')
                    else openLast()
                  }}
                  onDismiss={dismissDockNotice}
                />
              )
            : undefined
        }
        onWidth={setPillW}
        onOpen={openFromDock}
        onOpenPart={(part, opts) => openPart(part, { ...opts, at: 'dock' })} // os botões do dock abrem o painel no dock (em "Os dois"; nos outros modos o `at` não conta)
        onOpenNotifs={openNotifFeed}
        onDesktop={leaveForApp}
        onAppHover={peeker.onAppHover}
        onAppMenu={onDockAppMenu}
        trayOpen={menus.tray}
        trayIcons={showTrayIcons ? (tray.promoted ?? []) : []}
        trayActions={trayActions}
        unread={unread}
        onTrayMenu={onDockTrayMenu}
        appsModule={active.apps}
        onPowerMenu={onDockPowerMenu}
        onOverflow={onDockOverflow}
        overflowOpen={menus.overflow}
        onOverflowKeys={reportOverflow}
        onDragging={setDockDrag}
        edge={dockEdge}
      />
  )
  const cardContent = card && cardNodes[card] ? <StackedCard node={cardNodes[card]} askId={card === 'permission' || card === 'question' ? ask?.id : undefined} stack={stack} onStep={askPick.step} /> : null
  // O dock da janela do dock de "Os dois": o mesmo, mas sem aviso ao lado do Neko (são cartões do notch), sem chips nem hora (também são do notch,
  // onde rodam uma vez só) e com a largura medida à parte
  const bothDockBar = (
    <DockBar
      dock={{ ...dock, actions: dockActions }}
      options={settings.dock}
      chips={dockChips}
      noFixed
      mood={mood}
      look={look}
      nekoHint={nekoHint}
      game={game}
      hoverOpen={settings.openPanel === 'hover'}
      onWidth={setDockPillW}
      onOpen={openFromDock}
      onOpenPart={(part, opts) => openPart(part, { ...opts, at: 'dock' })}
      onOpenNotifs={openNotifFeed}
      onDesktop={leaveForApp}
      onAppHover={peeker.onAppHover}
      onAppMenu={onDockAppMenu}
      trayOpen={menus.tray}
      trayIcons={showTrayIcons ? (tray.promoted ?? []) : []}
      trayActions={trayActions}
      unread={unread}
      onTrayMenu={onDockTrayMenu}
      appsModule={active.apps}
      onPowerMenu={onDockPowerMenu}
      onOverflow={onDockOverflow}
      overflowOpen={menus.overflow}
      onOverflowKeys={reportOverflow}
      onDragging={setDockDrag}
    />
  )
  // Base do Modo Dock: Neko sentado ou o dock
  const baseContent = dockBaseKind === 'neko' ? dockEdge === 'top' ? <HangingMascot mood={mood} /> : <SittingMascot mood={mood} /> : dockBar
  // Abrir por clique: clicar no notch fora dos botões abre o painel
  const onSurfaceClick = (event: ReactMouseEvent) => {
    if (open || settings.openPanel !== 'click' || !canOpenPanel || (docked && mode === 'closed') || (event.target as Element).closest(NO_DRAG)) return
    openLast()
  }
  // Botão direito: menu rápido (não fecha mais o notch direto)
  // at = a janela em que se clicou ("Os dois"): o menu abre nela; de um clique no outro lado, ele muda de lado em vez de fechar
  const onSurfaceMenu = (event: ReactMouseEvent, at: SurfaceId = 'notch') => {
    event.preventDefault()
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
    window.clearTimeout(dockCloseTimer.current)
    if (!both || panelAt === at) {
      rememberPane()
      setOpen(false)
      setSettingsOpen(false)
    }
    dismissPeek()
    const moving = both && menus.quick && menuAt !== at
    setMenuAt(at)
    if (!moving) menus.toggleQuick()
  }

  return (
    <MotionContext.Provider value={motionLevel}>
    <LookContext.Provider value={appearance}>
    <GlassContext.Provider value={{ level: glassOn ? settings.look.glass : 'off', src: wallpaper.src, tone: wallpaper.tone, state: wallpaper.state, hidden: dragging }}>
    <CapabilitiesContext.Provider value={capabilities}>
    <ModulesContext.Provider value={active}>
    <NekoStyleContext.Provider value={settings.neko}>
    <NekoWorkContext.Provider value={workedMs}>
    <NekoSkinProvider neko={settings.neko}>
    {docked ? (
      <DockStack
        edge={dockEdge}
        base={dockBaseKind}
        baseW={closedW}
        dx={dx}
        card={dockCard}
        armed={armed}
        moodColor={moodStyle.color}
        glow={moodStyle.glow}
        look={{ surface: dockSurface, solid, limit: edge }}
        baseContent={baseContent}
        cardContent={cardContent}
        autoHide={autoHide}
        overflowVisible={magnifyOn && dockBaseKind === 'dock'}
        onSettled={() => {
          settleDock()
          markPeekSettled()
        }}
        onPointerEnter={handleEnter}
        onPointerLeave={handleLeave}
        onClick={onSurfaceClick}
        onContextMenu={onSurfaceMenu}
      />
    ) : (
      <NotchSurface
        mode={mode}
        open={open && (!both || panelAt === 'notch')}
        floating={floating}
        up={up}
        gap={gap}
        dragging={dragging}
        center={center}
        size={size}
        sizeMotion={sizeMotion}
        motionLevel={motionLevel}
        style={notchSurface}
        solid={solid}
        moodColor={moodStyle.color}
        glow={notchGlow}
        edge={edge}
        armed={armed}
        stack={docked ? 0 : stack.edges}
        onPointerDown={(event) => {
          if (event.button !== 0 || docked || (event.target as Element).closest(NO_DRAG)) return // o dock não arrasta
          drag.begin(event.screenX, event.screenY)
        }}
        onPointerEnter={() => {
          wheel.onEnter()
          handleEnter()
        }}
        onPointerLeave={() => {
          wheel.onLeave()
          handleLeave()
        }}
        onClick={onSurfaceClick}
        onContextMenu={onSurfaceMenu}
        onWheel={wheelVolume && (mode === 'closed' || (mode === 'volume' && keyOsd?.kind !== 'mic' && keyOsd?.kind !== 'game')) ? wheel.onWheel : undefined}
        onSettled={settleIsland}
      >
        {mode === 'hidden' && <HangingMascot mood={mood} />}
        {mode === 'thin' && <ThinLine />}
        {mode === 'closed' && (
          <ClosedPill {...chips} mood={mood} look={look} nekoHint={nekoHint} game={game} onWidth={setPillW} clickable={settings.openPanel === 'click'} wheelVolume={wheelVolume} desktops={both ? 'off' : settings.openPanel === 'click' ? 'full' : 'number'} status={dock.status} unread={unread} onOpenPart={(part) => openPart(part)} />
        )}
        {cardContent}
      </NotchSurface>
    )}
    {dockWin && (
      <DockSurface win={dockWin}>
        <DockStack
          edge="bottom"
          base="dock"
          baseW={bothDockW}
          dx={0}
          card={dockSideCard}
          armed
          moodColor={moodStyle.color}
          glow={bothDockGlow}
          look={{ surface: dockSurface, solid, limit: edge }}
          baseContent={bothDockBar}
          cardContent={dockSideKind ? cardNodes[dockSideKind] : null}
          autoHide={autoHide}
          overflowVisible={magnifyOn}
          onSettled={() => {
            dockArea.settleDock()
            markPeekSettled()
          }}
          onPointerEnter={handleEnterDock}
          onPointerLeave={handleLeaveDock}
          onClick={noopPointer}
          onContextMenu={(event) => onSurfaceMenu(event, 'dock')}
        />
      </DockSurface>
    )}
    </NekoSkinProvider>
    </NekoWorkContext.Provider>
    </NekoStyleContext.Provider>
    </ModulesContext.Provider>
    </CapabilitiesContext.Provider>
    </GlassContext.Provider>
    </LookContext.Provider>
    </MotionContext.Provider>
  )
}
