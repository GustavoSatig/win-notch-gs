import { cloneElement, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ClosedPill, type ClosedChipsProps } from './closed-pill'
import { HangingMascot, SittingMascot } from './mascot'
import { ThinLine } from './thin-line'
import { DockBar } from './dock-bar'
import { DockStack, type DockStackCard } from './dock-stack'
import { DockSurface } from './dock-surface'
import { DockAppMenu } from './dock-app-menu'
import { DockPeek } from './dock-peek'
import { TrayMenu } from './tray-menu'
import { PowerMenu } from './power-menu'
import { DockNotice, type DockNoticeData } from './dock-notice'
import { UsagePeek } from './usage-peek'
import { SurfaceLayers } from './surface-layers'
import { isSolid, styleVars, surfaceFor, thinLineColor } from '../lib/style'
import { edgeLimit } from '../lib/edge-limit'
import { QueueSentPeek } from './queue-sent-peek'
import { QueueAskPeek } from './queue-ask'
import { PanelView } from './panel-view'
import { KeyOsd } from './key-osd'
import { AltTabStrip } from './alt-tab-strip'
import { PhoneClipCard } from './phone-clip-card'
import { BatteryPeek, DiscreetQuestionPeek, DonePeek, FocusDonePeek, GameSummaryPeek, PermissionPeek, QuestionPeek, VpnGamePeek } from './peeks'
import { QuickMenuCard } from './quick-menu-card'
import { MeetingPeek } from './meeting-peek'
import type { NoticesRequest } from './notices-view'
import { NekoStyleContext, NekoWorkContext, resolveMoodStyle } from '../lib/neko-style'
import { NekoSkinProvider } from './neko-skin-provider'
import { finishedWorkMs, formatLimitUntil, moodFor, questionPeekHeight } from '../lib/claude'
import type { ClaudeSessionOrigin } from '../lib/integration'
import { onHostMessage, send } from '../lib/bridge'
import { useClock } from '../hooks/use-clock'
import { useClaude } from '../hooks/use-claude'
import { useNow } from '../hooks/use-now'
import { useMedia } from '../hooks/use-media'
import { useDevice } from '../hooks/use-device'
import { batteryItemOn } from '../lib/closed-battery'
import { useGameMode } from '../hooks/use-game'
import { useKeyOsd } from '../hooks/use-key-osd'
import { usePhoneClipCard } from '../hooks/use-phone-transfer'
import { useFps, useGameSummary, useMiniPower, useMiniSystem, useNotchSettings, usePlacement } from '../hooks/use-notch-settings'
import { useFocusTimer } from '../hooks/use-focus'
import { useQueue } from '../hooks/use-queue'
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
import { useDockThumbs } from '../hooks/use-dock-thumbs'
import { useWindowThumbs, useWindowsView } from '../hooks/use-windows-view'
import { useDockPeek, usePeekSettle } from '../hooks/use-dock-peek'
import { useCardMenus } from '../hooks/use-card-menus'
import { useNotchDrag } from '../hooks/use-notch-drag'
import { usePanelClose } from '../hooks/use-panel-close'
import { useDockAttention } from '../hooks/use-dock-attention'
import { useInCall } from '../hooks/use-privacy'
import { useClickArea, view } from '../hooks/use-click-area'
import { useAnswers } from '../hooks/use-answers'
import { useDeviceActions } from '../hooks/use-device-actions'
import { useLauncherCommands } from '../hooks/use-launcher-commands'
import { useTray } from '../hooks/use-tray'
import { CapabilitiesContext, useCapabilities } from '../hooks/use-capabilities'
import { useDockWindow } from '../hooks/use-dock-window'
import { ModulesContext, useActiveModules } from '../hooks/use-modules'
import { can, canDockWindow } from '../lib/capabilities'
import type { SettingsPage } from '../lib/settings-pages'
import { panelView, type PanelTarget } from '../lib/shell'
import { currentPane, panelCeiling, panelHeight, type PanelPlace } from '../lib/panel-size'
import { contentMotion, sizeTransition } from '../lib/motion'
import { MotionContext, useResolvedMotion } from '../hooks/use-motion-level'
import { visibleTabs, type Tab } from '../lib/panel-tabs'
import { CLOSED_MIN_W, DONE_NEXT_W, NO_AUTO_OPEN, QUESTION_MAX_H, SIZES, THIN_ISLAND, THIN_WAKE_MS, quickMenuWidth, type Mode } from '../lib/notch-modes'
import { DOCK_H, DOCK_MENU_W, DOCK_QUESTION_MAX_H, DOCK_R, DOCK_WINDOW_MARGIN, dockJumpFit, dockMenuHeight, dockPeekSize, type DockEdge, type DockWindowAction } from '../lib/dock'
import { GLOW_MARGIN, NEKO_SEAT, SHOULDER, THIN_GLOW, notchCenter } from '../lib/bounds'
import { SELF_CARDS, resolveSurface, type SurfaceInput } from '../lib/surface'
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
const noopAppHover = () => {} // na janela do dock de "Os dois" a prévia dos apps ainda não existe
const DOCK_WINDOW_W = 880 // largura útil da janela do host (900) sem as curvas
const CARD_ARM_MS = 350 // cartão que aparece sozinho (permissão, pergunta...): os botões só aceitam clique depois disso
// Onde apertar não começa arrasto (controles do painel)
const NO_DRAG = 'button, a, input, select, textarea, [role="slider"], [role="switch"], [data-no-drag]'
const OPEN_DELAY_MS = 140
const HIDDEN_WAKE_MS = 320 // mascote pendurado: o mouse precisa parar um pouco em cima (passar rápido não abre)
const CLOSE_DELAY_MS = 320
const FOCUS_CHECK_MS = 1000 // painel aberto pelo teclado: se a janela não ganhou o foco até aqui, volta a seguir o mouse
const DONE_PEEK_MS = 7000
const DONE_NEXT_PEEK_MS = 20000 // com prompt na fila o aviso fica mais tempo
const FOCUS_PEEK_MS = 15000
const SUMMARY_PEEK_MS = 30000
const FOCUS_MORE_MIN = 5

export function Notch() {
  const [open, setOpen] = useState(false)
  const menus = useCardMenus() // menu rápido, de um app do dock, do "^" e do ⊞: um aberto por vez (abre centrado no botão: menus.x)
  const { open: openMenu, close: closeMenu } = menus
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Página aberta nos Ajustes; key muda a cada abertura para a página pedida valer mesmo com os Ajustes já abertos
  const [settingsPage, setSettingsPage] = useState<{ page: SettingsPage; key: number }>({ page: 'general', key: 0 })
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [agentsOpen, setAgentsOpen] = useState(false) // tela dos Agentes dentro da aba Agora (como a Agenda)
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
  const doneTimer = useRef<number | undefined>(undefined)
  const [pillW, setPillW] = useState(SIZES.closed.w)
  const [dockPillW, setDockPillW] = useState(SIZES.closed.w) // largura do dock da janela do dock ("Os dois"): o dock e a faixa medem cada um a sua
  // Modo Dock: uma ação levou a outro app (clique num app, menu do app, Bandeja, área de trabalho): parar o mouse no Neko
  // não reabre o painel até o mouse sair da área do notch (clicar no Neko abre sempre)
  const suppressHoverOpen = useRef(false)
  // Modo Dock com a barra do Windows escondida: janelas pedindo atenção (piscando); o dock aparece enquanto houver alguma
  const attention = useDockAttention()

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
  const shown = useRef({ open: false, settings: false, calendar: false, notices: false, windows: false, tab: 'now' as string, pane: 'windows' as string })
  const queueSize = useRef(0)

  // Em chamada (outro app usando o microfone ou a câmera): sem som de aviso e avisos discretos (lib/in-call.ts). O ref é para os callbacks lerem o valor de agora
  const capabilities = useCapabilities()
  const inCall = useInCall(can(capabilities, 'privacyUse'))
  const inCallNow = useRef(inCall)
  useEffect(() => {
    inCallNow.current = inCall
  }, [inCall])

  const showDone = useCallback((sessionId: string) => {
    window.clearTimeout(doneTimer.current)
    if (!inCallNow.current) send({ type: 'sound', kind: 'done' })
    setDonePeek(sessionId)
    doneTimer.current = window.setTimeout(() => setDonePeek(null), queueSize.current ? DONE_NEXT_PEEK_MS : DONE_PEEK_MS)
  }, [])

  // Foco acabou: aviso por alguns segundos + som
  const [focusDone, setFocusDone] = useState<number | null>(null)
  const focusDoneTimer = useRef<number | undefined>(undefined)
  const onFocusDone = useCallback((minutes: number) => {
    window.clearTimeout(focusDoneTimer.current)
    send({ type: 'sound', kind: 'focus' })
    setFocusDone(minutes)
    focusDoneTimer.current = window.setTimeout(() => setFocusDone(null), FOCUS_PEEK_MS)
  }, [])
  const { focus, start: startFocus, stop: stopFocus } = useFocusTimer(onFocusDone)

  // Fecha painel, menu e Ajustes juntos
  const openSettings = useCallback((page: SettingsPage = 'general') => {
    setSettingsPage((prev) => ({ page, key: prev.key + 1 }))
    setNoticesOpen(false)
    setWindowsOpen(false)
    setCalendarOpen(false)
    setAgentsOpen(false)
    setSettingsOpen(true)
  }, [])

  const closePanel = useCallback(() => {
    setOpen(false)
    closeMenu()
    setSettingsOpen(false)
    setCalendarOpen(false)
    setAgentsOpen(false)
    setNoticesOpen(false)
    setWindowsOpen(false)
    dismissPeek()
    setAppsPane('windows')
    setKeyboardHint(false)
    heldOpen.current = false
    window.clearTimeout(focusCheck.current)
  }, [closeMenu, dismissPeek])
  // Arrastar o notch: ao começar, cancela abertura e fechamento pendentes e fecha o painel
  const drag = useNotchDrag(() => {
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
    closePanel()
  })

  const { sessions, requests: allRequests, limit, tick } = useClaude(showDone)
  const { settings, save: saveSettings } = useNotchSettings()
  const usageState = useUsage(settings.usageAccounts)
  const usage = claudeUsage(usageState.sources)
  const { requests, decide, answer } = useAnswers(allRequests, tick)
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
  const motionLevel = useResolvedMotion(game) // Modo Jogo = economia; senão o Windows decide (a escolha do Gustavo entra na parte 4)
  useWake() // acordou do sono do host (tela cheia, jogo): responde awake no próximo quadro
  useDropGuard(!game) // arquivo solto na janela nunca navega a interface; em cima da pílula ou do dock (fora do Modo Jogo) manda ao celular
  const printer = usePrinter(active.printer, game) // impressora 3D: estado e avisos (esquentando sem imprimir, impressão pronta)
  const phoneInbox = usePhoneInbox() // o que o celular mandou (link, arquivo): cartão com [Abrir] [Copiar] [Ignorar]
  const screenShare = useScreenShare() // o celular está vendo a tela do PC: chip vermelho e cartão com o [Parar]
  const agentGroups = useAgents()
  useAgentNotices(agentGroups, sessions)
  const { alert: levelAlert, dismiss: dismissLevel } = useUsageAlerts(usageState.sources, settings.usageAlerts, game)
  // "O limite do Claude voltou" usa o mesmo cartão de uso (a volta, quando sai, vem na frente do aviso de nível)
  const limitBack = useLimitBack({ limit, sessions, sources: usageState.sources, tick, on: settings.usageAlerts.on, game, inCall })
  const usageAlert = limitBack.alert ?? levelAlert
  const dismissUsage = () => {
    limitBack.dismiss()
    dismissLevel()
  }
  const { alert: meetingAlert, dismiss: dismissMeeting } = useMeetingAlerts(agendaBetween, settings.meetingAlerts && active.agenda, game)
  const { notices, unread } = useNotices()
  const miniSystem = useMiniSystem()
  const miniPower = useMiniPower()
  const placement = usePlacement()
  const { dx, floating, up, dragging } = placement
  const gap = placement.edgeGap ?? GLOW_MARGIN
  // Modo Dock: a verdade é do host (a janela já está na base); o ajuste salvo pode estar um instante à frente
  const docked = placement.layout === 'dock'
  const dockEdge: DockEdge = docked && placement.edge === 'top' ? 'top' : 'bottom' // borda do dock (no topo: colado, com o cartão abaixo)
  const canLayout = docked || canDock // "Virar notch" sempre volta; "Virar dock" só com o dock
  const appIcons = useAppIcons()
  const screens = useScreens()
  const fps = useFps()
  const { summary, clear: clearSummary } = useGameSummary()
  const keyOsd = useKeyOsd(!game) // teclas de volume e mudo: barra do notch por ~1,5 s (o host só manda com a capacidade keyOsd)
  const phoneClip = usePhoneClipCard(!game) // o celular mandou um texto para o PC: cartão de 3 s com a contagem de caracteres (nunca o conteúdo)
  const remotePower = useRemotePower() // contagem de energia pedida pelo celular: cartão com Cancelar (o host executa no fim)
  const altTab = useAltTab() // Alt+Tab do notch (opção Ajustes › Teclas): o host manda a lista e a janela marcada; a faixa aparece 120 ms depois
  const vpnNotice = useVpnNotice() // o Modo Jogo ligou com VPN ligada: cartão de 6 s (só rótulos de cliente) e uma linha no sino
  const shortcutRun = useShortcutRun() // atalho do celular começou: cartão de 3 s com o nome
  const appClose = usePhoneAppClose() // celular pediu para fechar um app do PC: mesmo cartão de 3 s (nome só em memória)
  const lastAsk = useRef<string | undefined>(undefined)
  const { items: queue, targets: queueTargetList, sent: queueSent, dismissSent, actions: queueActions } = useQueue()
  const appsState = useApps()
  // Próximo da sessão que terminou: o primeiro dela ou de qualquer sessão (itens de outra sessão não aparecem)
  const nextPrompt = doneSession ? nextForSession(queue, doneSession.id) : undefined
  // Projeto e origem da sessão mais recente: "usar" um prompt da fila foca o VS Code dele (ou o app Claude Desktop)
  const latest = sessions.reduce<{ project: string; origin: ClaudeSessionOrigin; at: number }>(
    (best, s) => (s.updatedAt > best.at ? { project: s.project, origin: s.origin, at: s.updatedAt } : best),
    { project: '', origin: 'unknown', at: 0 },
  )

  // Modo Jogo: nenhum aviso aparece sozinho (o hook manda os pedidos para o terminal)
  const asking = requests[0]?.questions
  // O que fica em repouso (Neko, faixa ou dock), o cartão por cima e o trecho de aviso do dock: regras em lib/surface.ts
  // (pedido/pergunta do Claude tem prioridade sobre os menus; no Modo Dock, Claude trabalhando não mostra o dock)
  const surfaceInput: SurfaceInput = {
    layout: docked ? 'dock' : 'notch',
    variant: bothWanted ? { notch: 'strip', dock: 'full' } : settings.variant,
    thin: settings.thin,
    floating,
    dragging,
    game,
    focusRunning: Boolean(focus),
    claudeActive: sessions.some((s) => s.state === 'working' || s.state === 'waiting'),
    dockPeek,
    attention: docked && attention.size > 0,
    open,
    menu: menus.quick,
    appMenu: menus.appKey !== null,
    trayMenu: menus.tray,
    powerMenu: menus.power,
    appPeek: docked && peek !== null,
    request: requests.length ? (asking ? 'question' : 'permission') : 'none',
    done: doneSession ? (nextPrompt ? 'next' : 'plain') : 'none',
    meeting: Boolean(meetingAlert),
    sent: Boolean(queueSent),
    focusDone: Boolean(focusDone),
    vpnGame: Boolean(vpnNotice.notice),
    keyOsd: Boolean(keyOsd),
    phoneClip: Boolean(phoneClip),
    battery: Boolean(batteryAlert),
    usage: Boolean(usageAlert),
    summary: Boolean(summary),
    printer: Boolean(printer.alert),
    remotePower: Boolean(remotePower.countdown),
    altTab: altTab.visible,
    screenView: screenShare.share.on,
    screenCard: screenShare.card,
    shortcutCard: Boolean(shortcutRun || appClose),
    phoneInbox: phoneInbox.card !== null,
    inCall,
  }
  // O host só observa as janelas com o dock à mostra (no Dock · Neko, só com o mouse em cima, um aviso ou um cartão)
  // ou, no Modo Notch, com o painel aberto na aba Apps (prévia das janelas dos fixados)
  const dockVisible = docked && resolveSurface(surfaceInput).dockVisible
  const dock = useDock(docked ? dockVisible : both || (canDock && active.apps && open && tab === 'apps' && !settingsOpen && !noticesOpen))
  const dockThumbs = useDockThumbs()
  // Visão de tarefas: o host só observa as janelas (e desenha as miniaturas) com ela aberta
  const windowsView = useWindowsView(open && windowsOpen && can(capabilities, 'windowsView'))
  const windowThumbs = useWindowThumbs()
  // Blocos com miniatura ao vivo na prévia: ajuste ligado, host com a capacidade e fora do Modo Jogo (nele, sempre a lista)
  const thumbsOn = docked && settings.dock.thumbnails && can(capabilities, 'dockThumbs') && !game
  const appMenuApp = menus.appKey ? dock.apps.find((a) => a.key === menus.appKey) : undefined
  // Recentes (jump list) do app do menu: só com a capacidade dockJump e o menu à mostra; a seção entra quando a lista chega e cabe na janela
  const jumpList = useDockJump(appMenuApp && can(capabilities, 'dockJump') ? appMenuApp.key : null)
  const jumpRows = appMenuApp ? dockJumpFit(appMenuApp, jumpList.length, view()) : 0
  // Bandeja: o menu do "^" pede a lista completa; só o dock à mostra (com a opção ligada e fora do Modo Jogo) pede só os ícones promovidos
  const showTrayIcons = (docked || both) && settings.dock.tray && can(capabilities, 'tray') && !game
  const tray = useTray(menus.tray ? 'full' : showTrayIcons && (dockVisible || both) ? 'promoted' : 'off')
  const drives = useDrives() // unidades removíveis: contam na altura do menu do "^"
  // Prévia: só com o app ainda tendo janelas (fechou a última pelo ×: o cartão some)
  const peekApp = peek ? dock.apps.find((a) => a.key === peek.key) : undefined
  const surface = resolveSurface({ ...surfaceInput, appMenu: Boolean(appMenuApp), appPeek: docked && Boolean(peekApp && peekApp.windows.length) })
  const card = surface.card
  // O que os temporizadores da prévia leem (sempre o estado de agora)
  const trackPeek = peeker.track
  useEffect(() => {
    trackPeek(dock.apps, card)
  })
  // Outro cartão tomou a vez (menu, painel, aviso) ou o app ficou sem janelas: a prévia pendente não volta sozinha depois
  const peekGone = peek !== null && (Boolean(card && card !== 'appPeek') || !peekApp || peekApp.windows.length === 0)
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
  // Modo Notch: a caixa única mostra o cartão ou, sem cartão, o Neko pendurado (hidden) ou a faixa (closed)
  const mode: Mode = card ? (card === 'panel' ? 'open' : card) : surface.rest === 'thin' ? 'thin' : surface.rest === 'neko' ? 'hidden' : 'closed'
  const closedW = Math.min(Math.max(CLOSED_MIN_W, pillW), docked ? Math.min(DOCK_WINDOW_W, window.innerWidth - DOCK_WINDOW_MARGIN) : Infinity)
  const dockWinW = dockWin ? dockWin.win.innerWidth : 0
  const bothDockW = Math.min(Math.max(CLOSED_MIN_W, dockPillW), Math.min(DOCK_WINDOW_W, dockWinW - DOCK_WINDOW_MARGIN))
  // A tela dos Agentes (dentro da Agora) só existe com o módulo ligado e algum subagente; se sumiram com ela aberta, volta para a Agora
  const hasAgents = agentGroups.some((g) => g.agents.length > 0)
  const agentsShown = agentsOpen && hasAgents && active.agents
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
  const questionH = asking ? Math.min(docked ? DOCK_QUESTION_MAX_H : QUESTION_MAX_H, questionMeasured || questionPeekHeight(asking)) : 0
  const powerOpts = useMemo(() => powerOptions(capabilities), [capabilities]) // Hibernar e a contagem de 10 s dependem do host
  const menuW = quickMenuWidth({ multipleScreens: screens.multiple, moved: placement.moved, canLayout, canGame })
  // Prévia: o tamanho vem da janela de agora (P, M ou G mudam o zoom e, com ele, a largura e a altura em px de CSS)
  const peekSize = peekApp ? dockPeekSize(peekApp, thumbsOn, view()) : null
  const peekW = peekSize ? peekSize.w : 0
  const peekH = peekSize ? peekSize.h : 0
  // Prévia parada: o cartão terminou de animar na forma de agora (app, centro, tamanho, janela): só então as miniaturas são medidas
  const peekShape = peek ? `${peek.key}|${peek.x}|${peekW}x${peekH}|${window.innerWidth}x${window.innerHeight}` : ''
  const reportThumbs = dockThumbs.report
  const { settled: peekSettled, markSettled: markPeekSettled } = usePeekSettle(peekShape, card === 'appPeek', reportThumbs)
  // Faixa do Alt+Tab: o tamanho vem da janela de agora e de quantas janelas há (7 cartões no máximo)
  const altLayout = altTabLayout(altTab.state.items.length, view())
  const altTabThumbsOn = settings.dock.thumbnails && can(capabilities, 'dockThumbs') && !game
  // Altura do painel por tela (lib/panel-size.ts): dock embaixo e ilha que abre para cima usam uma altura só. Na mesma tela a altura só cresce
  // (apagar um item da Fila não encolhe o painel sob o mouse); fechar o painel ou trocar de tela zera
  const pane = currentPane({ windows: windowsOpen, notices: noticesOpen, settings: settingsOpen, tab: activeTab, calendar: calendarOpen, agents: agentsShown })
  const panelPlace: PanelPlace = docked ? 'dock' : floating ? 'island' : 'top'
  const panelGrowsUp = docked ? dockEdge === 'bottom' : up
  const panelArea = { place: panelPlace, gap, view: view() }
  const wantedH = panelHeight({ pane, items: pane === 'queue' ? queue.length : notices.length, growsUp: panelGrowsUp, ...panelArea })
  const [heldH, setHeldH] = useState<{ pane: string; h: number } | null>(null)
  const panelH = mode === 'open' && heldH && heldH.pane === pane ? Math.min(Math.max(heldH.h, wantedH), panelCeiling(panelArea)) : wantedH
  if (mode === 'open' ? !heldH || heldH.pane !== pane || heldH.h !== panelH : heldH) setHeldH(mode === 'open' ? { pane, h: panelH } : null)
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
    if (mode === 'appPeek' && peekW) return { ...SIZES.appPeek, w: peekW, h: peekH }
    if (mode === 'question') return inCall ? SIZES.permission : { ...SIZES.question, h: questionH }  // em chamada a pergunta vira uma linha só (sem texto nem opções)
    if (mode === 'menu') return { ...SIZES.menu, w: menuW }
    if (mode === 'done' && nextPrompt) return { ...SIZES.done, w: DONE_NEXT_W }
    return SIZES[mode]
  }, [mode, panelH, floating, closedW, questionH, inCall, menuW, nextPrompt, docked, appMenuApp, jumpRows, tray.items, drives.items.length, peekW, peekH, capabilities.platform, powerOpts, menus.x, altLayout.w, altLayout.h])
  // Crescer ou encolher: compara com o tamanho anterior (estado derivado no render); a mola de encolher não balança
  const [sizeDir, setSizeDir] = useState<{ w: number; h: number; dir: 'grow' | 'shrink' }>({ w: size.w, h: size.h, dir: 'grow' })
  if (size.w !== sizeDir.w || size.h !== sizeDir.h) setSizeDir({ w: size.w, h: size.h, dir: size.h > sizeDir.h || (size.h === sizeDir.h && size.w >= sizeDir.w) ? 'grow' : 'shrink' })
  const sizeMotion = sizeTransition(motionLevel, sizeDir.dir)
  // Menu ou prévia de um app (ou menu do "^"): abre centrado no ícone (não no meio do dock), para o mouse ficar em cima dele
  const anchorX = mode === 'appPeek' ? (peek ? peek.x : null) : mode === 'appMenu' || mode === 'trayMenu' || mode === 'powerMenu' ? menus.x : null
  const placeDx = anchorX !== null ? anchorX - window.innerWidth / 2 : dx
  const center = notchCenter(placeDx, size.w, view())

  // Pedido ou pergunta nova do Claude: som (o host só toca com "som" ligado e fora do Modo Jogo)
  const askId = requests[0]?.id
  useEffect(() => {
    if (askId && askId !== lastAsk.current && !inCallNow.current) send({ type: 'sound', kind: 'attention' })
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
  const dockCard: DockStackCard | null = docked && card ? { kind: card, w: size.w, h: size.h, r: size.r, cx: card === 'appPeek' ? (peek ? peek.x : null) : (card === 'appMenu' || card === 'trayMenu' || card === 'powerMenu') && menus.x !== null ? menus.x : null } : null
  const { settleDock, settleIsland } = useClickArea({ docked, mode, size, placeDx, dx, floating, up, gap, sizeSetting: settings.size, dockEdge, dockBaseKind, closedW, dockCard })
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
    dockCard: null,
  })

  useEffect(() => {
    queueSize.current = queue.length
  }, [queue.length])

  // Host ajusta a memória do WebView2 (economia com o notch fechado)
  useEffect(() => {
    send({ type: 'panel', open })
  }, [open])

  // Host avisa que o cursor saiu (o WebView2 às vezes perde o pointerleave quando o mouse sai rápido)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'pointer' || message.surface === 'dock' || message.inside || typing.current || heldOpen.current) return // o mouse saindo do dock não fecha o painel do notch
        window.clearTimeout(openTimer.current)
        window.clearTimeout(closeTimer.current)
        closeTimer.current = window.setTimeout(closePanel, CLOSE_DELAY_MS)
        window.clearTimeout(peekOffTimer.current)
        peekOffTimer.current = window.setTimeout(() => setDockPeek(false), DOCK_PEEK_OFF_MS)
      }),
    [closePanel],
  )

  // Cartão que aparece sozinho: os botões só aceitam clique CARD_ARM_MS depois (o clique que já vinha não cai em "Permitir")
  const armKey = card && SELF_CARDS.includes(card) ? `${card}|${requests[0]?.id ?? ''}|${donePeek ?? ''}` : ''
  const [armedKey, setArmedKey] = useState('')
  useEffect(() => {
    if (!armKey) return
    const timer = window.setTimeout(() => setArmedKey(armKey), CARD_ARM_MS)
    return () => window.clearTimeout(timer)
  }, [armKey])
  const armed = !armKey || armedKey === armKey

  usePanelClose(closePanel, heldOpen)

  const openPanel = useCallback(() => {
    window.clearTimeout(closeTimer.current)
    setDonePeek(null)
    closeMenu()
    dismissPeek()
    setOpen(true)
  }, [closeMenu, dismissPeek])
  // Aberto por um aviso do Claude (permissão / terminou): vai direto para a aba Agora
  const openNow = useCallback(() => {
    setTab('now')
    openPanel()
  }, [openPanel])
  // Abre um destino do notch (botões do dock, chips, hora e pedidos do host, como a tecla Win); keyboard: o pedido veio do teclado
  // (só as partes do host chegam pelo teclado). Destinos: tabela da seção 5 de docs/refatoracao-modos-notch-dock.md
  const openPart = useCallback(
    (target: PanelTarget, opts?: { keyboard?: boolean }) => {
      if (opts?.keyboard) {
        // Win de novo com a mesma parte aberta pelo teclado: fecha (alterna)
        const v = shown.current
        const current = !v.open || v.settings || v.calendar ? null : v.windows ? 'windows' : v.notices ? 'notices' : v.tab === 'apps' ? (v.pane === 'tray' ? 'tray' : 'apps') : v.tab === 'device' ? 'device' : null
        if (heldOpen.current && current === target) {
          closePanel()
          return
        }
        heldOpen.current = true
        send({ type: 'keyboard', on: true })
        // O Windows não passou o foco para o notch (sem foco não dá para usar o teclado): volta a seguir o mouse
        window.clearTimeout(focusCheck.current)
        focusCheck.current = window.setTimeout(() => {
          if (!heldOpen.current || document.hasFocus()) return
          heldOpen.current = false
          if (!pointerIn.current && !typing.current) closeTimer.current = window.setTimeout(closePanel, CLOSE_DELAY_MS)
        }, FOCUS_CHECK_MS)
      }
      if (target === 'notices') setNoticesRequest(null) // aberto sem filtro (o selo do dock pede o filtro logo depois)
      const view = panelView(target, active.agenda)
      setSettingsOpen(false)
      setCalendarOpen(false)
      setAgentsOpen(view.agents)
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
      openPanel()
    },
    [openPanel, closePanel, openSettings, active.agenda],
  )
  // Selo ou menu de um app do dock: os Avisos abrem na seção Windows, só com as notificações desse app (chave do app no dock)
  const openNotifFeed = useCallback(
    (key: string) => {
      openPart('notices')
      setNoticesRequest({ filter: key, key: Date.now() })
    },
    [openPart],
  )
  useEffect(() => {
    shown.current = { open, settings: settingsOpen, calendar: calendarOpen, notices: noticesOpen, windows: windowsOpen, tab, pane: appsPane }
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
    // Abrir por clique: passar o mouse só acorda o Neko pendurado (exibição dinâmica)
    if (settings.openPanel === 'click' && mode !== 'hidden') return
    openTimer.current = window.setTimeout(openPanel, mode === 'hidden' ? HIDDEN_WAKE_MS : mode === 'thin' ? THIN_WAKE_MS : OPEN_DELAY_MS)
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
    closeTimer.current = window.setTimeout(closePanel, CLOSE_DELAY_MS)
  }
  // Dock: a zona do Neko abre o painel (parar o mouse ou clicar); nunca no meio de um arrasto.
  // Parar o mouse logo depois de levar a outro app não abre (até sair da área); clicar abre sempre
  const openFromDock = (via?: 'hover') => {
    if (dragging || drag.started()) return
    if (via === 'hover' && suppressHoverOpen.current) return
    openPanel()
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
  // Os mesmos chips do notch fechado do topo (o dock reaproveita)
  const chips: ClosedChipsProps = {
    items: { ...settings.closed, media: settings.closed.media && active.media, queue: settings.closed.queue && active.queue, usage: settings.closed.usage && active.usage, agents: settings.closed.agents && active.agents, battery: batteryItemOn(settings.closed.battery, docked, settings.dock.status) },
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

  const focusSession = useCallback((project: string, origin: ClaudeSessionOrigin) => send({ type: 'focus', project, origin }), [])
  const mediaAction = useCallback((id: string, action: MediaAction) => send({ type: 'media', id, action }), [])
  const focusMedia = useCallback((id: string) => send({ type: 'mediaFocus', id }), [])
  const deviceActions = useDeviceActions(patch)
  const { launcherContext, runLauncherCommand } = useLauncherCommands({ capabilities, active, game, docked, controls, settings, saveSettings, deviceActions, openPart, closePanel })

  // Conteúdo do cartão (o mesmo nos dois modos: na caixa do Modo Notch ou em cima do dock)
  const cardContent = card && (
    <>
      {card === 'appMenu' && appMenuApp && (
        <DockAppMenu
          app={appMenuApp}
          icons={appIcons}
          actions={dockActions}
          onDone={() => closeMenu('app')}
          toasts={can(capabilities, 'notifList') && can(capabilities, 'dockBadges') && settings.dock.notifications ? (dock.badges.get(appMenuApp.key) ?? 0) : 0}
          onNotifications={() => openNotifFeed(appMenuApp.key)}
          jump={jumpList.slice(0, jumpRows)}
        />
      )}
      {card === 'appPeek' && peekApp && (
        <DockPeek
          app={peekApp}
          icons={appIcons}
          thumbs={thumbsOn}
          settled={peekSettled}
          thumbsShown={dockThumbs.shown}
          onThumbs={reportThumbs}
          onFocus={(id) => dockActions.window(id, 'focus')}
          onClose={(id) => dock.actions.window(id, 'close')}
          onPointerEnter={peeker.enter}
          onPointerLeave={peeker.leave}
        />
      )}
      {card === 'trayMenu' && <TrayMenu items={tray.items} icons={appIcons} actions={trayActions} closing={tray.closing} onNote={() => openPart('device')} onDone={() => closeMenu('tray')} />}
      {card === 'powerMenu' && (
        <PowerMenu
          platform={capabilities.platform}
          {...powerOpts}
          onRun={(item) => {
            closeMenu('power')
            send(powerItemMessage(item))
          }}
          onClose={() => closeMenu('power')}
        />
      )}
      {card === 'permission' &&
        (requests[0].queue ? (
          <QueueAskPeek request={requests[0]} onAnswer={(yes) => decide(requests[0], yes ? 'permitir' : 'negar')} onOpen={openNow} discreet={inCall} />
        ) : (
          <PermissionPeek request={requests[0]} onDecide={(d) => decide(requests[0], d)} onOpen={openNow} discreet={inCall} />
        ))}
      {card === 'question' && inCall && <DiscreetQuestionPeek request={requests[0]} onOpen={openNow} onTerminal={() => decide(requests[0], 'terminal')} />}
      {card === 'question' && !inCall && (
        <QuestionPeek key={requests[0].id} request={requests[0]} onAnswer={(a) => answer(requests[0], a)} onTerminal={() => decide(requests[0], 'terminal')} onHeight={setQuestionMeasured} />
      )}
      {card === 'menu' && (
        <QuickMenuCard
          game={game}
          focusRunning={Boolean(focus)}
          settings={settings}
          saveSettings={saveSettings}
          startFocus={startFocus}
          stopFocus={stopFocus}
          onClose={() => closeMenu('quick')}
          onPower={() => openMenu({ kind: 'power', x: null })}
          moved={placement.moved}
          docked={docked}
          canLayout={canLayout}
          screens={screens}
        />
      )}
      {card === 'done' && doneSession && (
        <DonePeek
          session={doneSession}
          next={nextPrompt}
          onOpen={openNow}
          onUseNext={() => {
            if (nextPrompt) queueActions.use(nextPrompt.id, doneSession.project, doneSession.origin)
            setDonePeek(null)
          }}
        />
      )}
      {card === 'sent' && queueSent && <QueueSentPeek sent={queueSent} label={queueTargetList.find((t) => t.id === queueSent.session)?.label ?? 'Claude Code'} onClose={dismissSent} />}
      {card === 'focus' && focusDone && (
        <FocusDonePeek
          minutes={focusDone}
          onMore={() => {
            setFocusDone(null)
            startFocus(FOCUS_MORE_MIN)
          }}
          onClose={() => setFocusDone(null)}
        />
      )}
      {card === 'volume' && keyOsd && <KeyOsd info={keyOsd} />}
      {card === 'phoneClip' && phoneClip && <PhoneClipCard item={phoneClip} />}
      {card === 'meeting' && meetingAlert && <MeetingPeek alert={meetingAlert} onJoin={agendaActions.joinCall} onClose={dismissMeeting} />}
      {card === 'battery' && batteryAlert && <BatteryPeek device={batteryAlert} onClose={dismissBattery} />}
      {card === 'usage' && usageAlert && <UsagePeek alert={usageAlert} onClose={dismissUsage} />}
      {card === 'summary' && summary && <GameSummaryPeek summary={summary} onClose={clearSummary} />}
      {card === 'remotePower' && remotePower.countdown && <RemotePowerCard action={remotePower.countdown.action} seconds={remotePower.seconds} origin={remotePower.origin} onCancel={remotePower.cancel} onNow={remotePower.now} />}
      {card === 'altTab' && altTab.state.open && <AltTabStrip state={altTab.state} layout={altLayout} thumbsOn={altTabThumbsOn} thumbs={windowThumbs} onPick={altTab.pick} />}
      {card === 'printer' && printer.alert && (
        <PrinterPeek
          notice={printer.alert}
          name={printer.state.name}
          onOpen={() => {
            printer.dismiss()
            openPart('printer')
          }}
          onClose={printer.dismiss}
        />
      )}
      {card === 'vpnGame' && vpnNotice.notice && <VpnGamePeek notice={vpnNotice.notice} onClose={vpnNotice.dismiss} />}
      {card === 'shortcut' && (appClose || shortcutRun) && <ShortcutCard run={shortcutRun} appClose={appClose} />}
      {card === 'phoneInbox' && phoneInbox.card && <PhoneInboxCard item={phoneInbox.card} onAct={phoneInbox.act} onClose={phoneInbox.hide} />}
      {card === 'screenView' && screenShare.share.on && <ScreenViewCard share={screenShare.share} onStop={screenShare.stop} onClose={screenShare.hideCard} />}
      {card === 'panel' && (
        <PanelView
          keyOsd={keyOsd}
          docked={docked}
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
          noticesOpen={noticesOpen}
          setNoticesOpen={setNoticesOpen}
          noticesRequest={noticesRequest}
          setNoticesRequest={setNoticesRequest}
          windowsOpen={windowsOpen && can(capabilities, 'windowsView')}
          setWindowsOpen={setWindowsOpen}
          windowsView={windowsView}
          windowThumbs={windowThumbs}
          settingsPage={settingsPage}
          openSettings={openSettings}
          openPart={openPart}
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
          printer={printer}
          media={media}
          onMediaAction={mediaAction}
          onFocusMedia={focusMedia}
          onDecide={decide}
          onAnswer={answer}
          nextEvent={nextEvent}
        />
      )}
    </>
  )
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
                    else openPanel()
                  }}
                  onDismiss={dismissDockNotice}
                />
              )
            : undefined
        }
        onWidth={setPillW}
        onOpen={openFromDock}
        onOpenPart={openPart}
        onOpenNotifs={openNotifFeed}
        onDesktop={leaveForApp}
        onAppHover={peeker.onAppHover}
        onAppMenu={(key, x) => {
          window.clearTimeout(closeTimer.current)
          dismissPeek()
          openMenu({ kind: 'app', key, x })
        }}
        trayOpen={menus.tray}
        trayIcons={showTrayIcons ? (tray.promoted ?? []) : []}
        trayActions={trayActions}
        unread={unread}
        onTrayMenu={(x) => {
          window.clearTimeout(closeTimer.current)
          dismissPeek()
          openMenu({ kind: 'tray', x })
        }}
      />
  )
  // O dock da janela do dock de "Os dois": o mesmo, mas sem aviso, prévia nem menus (são cartões do notch: parte 2) e com a largura medida à parte
  const bothDockBar = cloneElement(dockBar, { onWidth: setDockPillW, notice: undefined, onAppHover: noopAppHover, onAppMenu: noopAppHover, onTrayMenu: noopAppHover })
  // Base do Modo Dock: Neko sentado ou o dock
  const baseContent = dockBaseKind === 'neko' ? dockEdge === 'top' ? <HangingMascot mood={mood} /> : <SittingMascot mood={mood} /> : dockBar
  // Abrir por clique: clicar no notch fora dos botões abre o painel
  const onSurfaceClick = (event: ReactMouseEvent) => {
    if (open || settings.openPanel !== 'click' || !canOpenPanel || (docked && mode === 'closed') || (event.target as Element).closest(NO_DRAG)) return
    openPanel()
  }
  // Botão direito: menu rápido (não fecha mais o notch direto)
  const onSurfaceMenu = (event: ReactMouseEvent) => {
    event.preventDefault()
    window.clearTimeout(openTimer.current)
    window.clearTimeout(closeTimer.current)
    setOpen(false)
    setSettingsOpen(false)
    dismissPeek()
    menus.toggleQuick()
  }

  return (
    <MotionContext.Provider value={motionLevel}>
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
      <motion.div
        className="fixed -translate-x-1/2 select-none"
        style={{ paddingInline: SHOULDER, ...(mode === 'thin' ? (up ? { paddingTop: THIN_GLOW } : { paddingBottom: THIN_GLOW }) : null), ...(up ? { bottom: gap } : { top: floating ? gap : 0 }) }}
        initial={false}
        animate={{ left: center }}
        transition={dragging ? { duration: 0 } : sizeMotion}
        onPointerDown={(event) => {
          if (event.button !== 0 || docked || (event.target as Element).closest(NO_DRAG)) return // o dock não arrasta
          drag.begin(event.screenX, event.screenY)
        }}
        onPointerEnter={handleEnter}
        onPointerLeave={handleLeave}
        onClick={onSurfaceClick}
        onContextMenu={onSurfaceMenu}
      >
        <motion.div
          className="notch relative"
          data-open={open}
          data-hidden={mode === 'hidden'}
          data-thin={mode === 'thin'}
          data-floating={floating}
          data-glow={notchGlow}
          data-solid={solid}
          style={{ ...styleVars(notchSurface, moodStyle.color, 'box'), '--thin-c': thinLineColor(notchSurface) } as CSSProperties}
          initial={false}
          animate={{
            width: size.w,
            height: size.h,
            borderBottomLeftRadius: size.r,
            borderBottomRightRadius: size.r,
            borderTopLeftRadius: floating ? size.r : 0,
            borderTopRightRadius: floating ? size.r : 0,
          }}
          transition={sizeMotion}
          onAnimationComplete={settleIsland}
        >
          <SurfaceLayers kind="box" limit={mode === 'closed' ? edge : null} inset={size.r} />

          <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: 'inherit' }}>
            <AnimatePresence initial={false} mode="popLayout">
              {/* Opacidade e deslocamento (lib/motion.ts: a GPU compõe sem redesenhar; blur animado engasgava em GPU integrada). A origem fica do lado
                  da borda (em cima; embaixo na ilha que abre para cima): o aviso nasce da pílula.
                  Painel aberto já nasce no tamanho final, centrado: o layout dele não é refeito a cada quadro da expansão */}
              <motion.div
                key={mode}
                className={mode === 'open' ? 'absolute left-1/2' : 'absolute inset-0'}
                style={{ ...(mode === 'open' ? { width: size.w, height: size.h, marginLeft: -size.w / 2, ...(up ? { bottom: 0 } : { top: 0 }) } : null), transformOrigin: up ? '50% 100%' : '50% 0%', pointerEvents: armed ? undefined : 'none' }}
                {...contentMotion(motionLevel)}
              >
                {mode === 'hidden' && <HangingMascot mood={mood} />}
                {mode === 'thin' && <ThinLine />}
                {mode === 'closed' && <ClosedPill {...chips} mood={mood} look={look} nekoHint={nekoHint} game={game} onWidth={setPillW} clickable={settings.openPanel === 'click'} />}
                {cardContent}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </motion.div>
    )}
    {dockWin && (
      <DockSurface win={dockWin}>
        <DockStack
          edge="bottom"
          base="dock"
          baseW={bothDockW}
          dx={0}
          card={null}
          armed
          moodColor={moodStyle.color}
          glow={bothDockGlow}
          look={{ surface: dockSurface, solid, limit: edge }}
          baseContent={bothDockBar}
          cardContent={null}
          onSettled={dockArea.settleDock}
          onPointerEnter={noopPointer}
          onPointerLeave={noopPointer}
          onClick={noopPointer}
          onContextMenu={(event) => event.preventDefault()}
        />
      </DockSurface>
    )}
    </NekoSkinProvider>
    </NekoWorkContext.Provider>
    </NekoStyleContext.Provider>
    </ModulesContext.Provider>
    </CapabilitiesContext.Provider>
    </MotionContext.Provider>
  )
}
