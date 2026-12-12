import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bell, Settings } from 'lucide-react'
import { ClaudeCard } from './claude-card'
import { ClockCard, MascotCard } from './side-cards'
import { MediaCard } from './media-card'
import { ClosedPill, type ClosedChipsProps } from './closed-pill'
import { HangingMascot, SittingMascot } from './mascot'
import { SettingsView } from './settings-view'
import { DockBar } from './dock-bar'
import { DockStack, type DockStackCard } from './dock-stack'
import { DockAppMenu } from './dock-app-menu'
import { DockPeek } from './dock-peek'
import { TrayMenu } from './tray-menu'
import { PowerMenu } from './power-menu'
import { DockNotice, type DockNoticeData } from './dock-notice'
import { AgentsTab } from './agents-tab'
import { UsageChip } from './usage-chip'
import { UsagePeek } from './usage-peek'
import { CalendarView } from './calendar-view'
import { SurfaceLayers } from './surface-layers'
import { isSolid, styleVars, surfaceFor } from '../lib/style'
import { edgeLimit } from '../lib/edge-limit'
import type { DeviceActions } from './device-panel'
import { NoteTab } from './note-tab'
import { QueueTab } from './queue-tab'
import { ChatTab } from './chat-tab'
import { WorkTab } from './work-tab'
import { QueueSentPeek } from './queue-sent-peek'
import { QueueAskPeek } from './queue-ask'
import { AppsTab } from './apps-tab'
import { KeyOsd } from './key-osd'
import { BatteryPeek, DonePeek, FocusDonePeek, GameSummaryPeek, PermissionPeek, QuestionPeek } from './peeks'
import { QuickMenu } from './quick-menu'
import { MeetingPeek } from './meeting-peek'
import { NoticesView, type NoticesRequest } from './notices-view'
import type { PermissionDecision } from './permission-actions'
import { NekoStyleContext, resolveMoodStyle } from '../lib/neko-style'
import { NekoSkinProvider } from './neko-skin-provider'
import { formatLimitUntil, moodFor, questionPeekHeight, type PermissionRequest, type QuestionAnswers } from '../lib/claude'
import { HANDOFF_TTL_MS, hideDesktopMirrors, isDesktopAppRequest, questionKeys, type HandedOff } from '../lib/claude-origin'
import type { ClaudeSessionOrigin } from '../lib/integration'
import { onHostMessage, send } from '../lib/bridge'
import { useClock } from '../hooks/use-clock'
import { useClaude } from '../hooks/use-claude'
import { useNow } from '../hooks/use-now'
import { useMedia } from '../hooks/use-media'
import { useDevice } from '../hooks/use-device'
import { useGameMode } from '../hooks/use-game'
import { useKeyOsd } from '../hooks/use-key-osd'
import { useFps, useGameSummary, useMiniSystem, useNotchSettings, usePlacement } from '../hooks/use-notch-settings'
import { useFocusTimer } from '../hooks/use-focus'
import { useQueue } from '../hooks/use-queue'
import { useChat } from '../hooks/use-chat'
import { useWork } from '../hooks/use-work'
import { useWorkNotices } from '../hooks/use-work-notices'
import { usePrinter } from '../hooks/use-printer'
import { PrinterPeek } from './printer-peek'
import { useAgenda } from '../hooks/use-agenda'
import { useApps } from '../hooks/use-apps'
import { useAccessories } from '../hooks/use-accessories'
import { useMeetingAlerts } from '../hooks/use-meeting-alerts'
import { useNotices } from '../hooks/use-notices'
import { useScreens } from '../hooks/use-screens'
import { useUsage } from '../hooks/use-usage'
import { useUsageAlerts } from '../hooks/use-usage-alerts'
import { useAgents } from '../hooks/use-agents'
import { useAgentNotices } from '../hooks/use-agent-notices'
import { useDock } from '../hooks/use-dock'
import { useDropGuard } from '../hooks/use-drop-guard'
import { useDockJump } from '../hooks/use-dock-jump'
import { useDockThumbs } from '../hooks/use-dock-thumbs'
import { useTray } from '../hooks/use-tray'
import { CapabilitiesContext, useCapabilities } from '../hooks/use-capabilities'
import { ModulesContext, useActiveModules } from '../hooks/use-modules'
import { ModuleOffCard } from './module-off-card'
import { can } from '../lib/capabilities'
import type { LauncherCommandId, LauncherContext } from '../lib/launcher'
import type { SettingsPage } from '../lib/settings-pages'
import { panelView, type PanelTarget } from '../lib/shell'
import { DOCK_H, DOCK_MENU_W, DOCK_QUESTION_MAX_H, DOCK_R, DOCK_WINDOW_MARGIN, PEEK_LEAVE_MS, PEEK_OPEN_MS, PEEK_SWITCH_MS, dockJumpFit, dockMenuHeight, dockPeekSize, type DockApp, type DockEdge, type DockWindowAction } from '../lib/dock'
import { GLOW_MARGIN, NEKO_SEAT, SHOULDER, boxOf, dockBounds, islandBounds, mergeRects, notchCenter, type DockBase, type Rect } from '../lib/bounds'
import { SELF_CARDS, resolveSurface, type SurfaceInput } from '../lib/surface'
import { trayMenuHeight } from '../lib/tray'
import { useDrives } from '../hooks/use-drives'
import { powerMenuHeight, type PowerItemId } from '../lib/power-menu'
import { useAppIcons } from '../lib/app-icons'
import { screenMenuLabel, screenMenuTitle } from '../lib/screens'
import { claudeUsage, describeLook, isNearLimit, nekoLook } from '../lib/neko'
import { nextToday } from '../lib/ical'
import { nextForSession } from '../lib/queue'
import { anyRunning } from '../lib/work'
import type { MediaAction } from '../lib/media'

// Modos do notch: escondido (exibição dinâmica) | fechado | pedido de permissão | pergunta do Claude | aviso de "terminou" |
// reunião daqui a pouco | item da fila mandado sozinho | foco acabou | bateria baixa de um acessório | uso da IA alto | resumo da partida | menu do botão direito |
// menu de um app do dock | menu do "^" do dock (apps em segundo plano) | prévia das janelas de um app do dock | painel aberto
type Mode = 'hidden' | 'closed' | 'permission' | 'question' | 'done' | 'meeting' | 'sent' | 'focus' | 'volume' | 'battery' | 'usage' | 'summary' | 'printer' | 'menu' | 'appMenu' | 'trayMenu' | 'powerMenu' | 'appPeek' | 'open'
// Abas do painel aberto: Agora (Claude, mídia, relógio) | Chat (conversa com o contexto do dia) | Trabalho (tickets, builds e containers) | Fila (prompts para depois) | Note (controles e sistema) | Apps (busca, fixados, janelas) | Agentes (subagentes; só com algum)
type Tab = 'now' | 'chat' | 'work' | 'queue' | 'device' | 'apps' | 'agents'
// Módulo que liga cada aba (Agora e Note não dependem de módulo)
const TAB_MODULE = { chat: 'chat', work: 'work', queue: 'queue', apps: 'apps', agents: 'agents' } as const
const TABS: { id: Tab; label: string }[] = [
  { id: 'now', label: 'Agora' },
  { id: 'chat', label: 'Chat' },
  { id: 'work', label: 'Trabalho' },
  { id: 'queue', label: 'Fila' },
  { id: 'device', label: 'Note' },
  { id: 'apps', label: 'Apps' },
  { id: 'agents', label: 'Agentes' },
]

// Tamanhos em px de CSS (o host converte para pixels físicos com a escala de DPI)
const QUESTION_MAX_H = 360 // teto do aviso de pergunta (a pergunta rola dentro dele)
const SIZES: Record<Mode, { w: number; h: number; r: number }> = {
  hidden: { w: 30, h: 22, r: 0 }, // mascote pendurado no topo (exibição dinâmica, nada acontecendo)
  closed: { w: 148, h: 34, r: 15 },
  permission: { w: 660, h: 62, r: 24 },
  question: { w: 680, h: 140, r: 26 }, // altura real: medida pelo próprio aviso (QuestionPeek)
  done: { w: 460, h: 54, r: 22 }, // com prompt na fila: DONE_NEXT_W
  meeting: { w: 600, h: 58, r: 22 },
  sent: { w: 520, h: 54, r: 22 },
  focus: { w: 400, h: 54, r: 22 },
  volume: { w: 300, h: 46, r: 22 }, // aviso das teclas de volume e mudo
  battery: { w: 470, h: 54, r: 22 },
  usage: { w: 520, h: 54, r: 22 },
  summary: { w: 540, h: 58, r: 22 },
  printer: { w: 500, h: 54, r: 22 },
  menu: { w: 522, h: 54, r: 22 }, // com "Voltar pro centro": MENU_MOVED_W
  appMenu: { w: 320, h: 240, r: 22 }, // menu do botão direito num app do dock (altura real: pelo conteúdo)
  trayMenu: { w: 320, h: 240, r: 22 }, // menu do "^" do dock (altura real: pelo conteúdo, trayMenuHeight)
  powerMenu: { w: 320, h: 300, r: 22 }, // menu do botão direito no ⊞ do dock (altura real: powerMenuHeight)
  appPeek: { w: 320, h: 150, r: 22 }, // prévia das janelas de um app do dock (tamanho real: dockPeekSize)
  open: { w: 760, h: 310, r: 30 },
}
const PEEK_SETTLE_MS = 700 // prévia sem aviso de fim da animação: depois disto vale como parada (miniaturas)
// Modos com botões na tela: passar o mouse não abre o painel por cima deles
const NO_AUTO_OPEN: readonly Mode[] = ['permission', 'question', 'menu', 'appMenu', 'trayMenu', 'powerMenu', 'appPeek', 'focus', 'volume', 'summary', 'printer', 'meeting']
const MENU_MOVED_W = 682
const MENU_BAR_W = 120 // item "Virar dock" / "Virar notch"
const MENU_SCREEN_W = 120 // item "Outra tela" (só com mais de uma tela)
const MENU_ICON_W = 38 // "Voltar pro centro" e "Virar dock/notch" só com ícone (com mais de uma tela)
const MENU_TASKMGR_W = 134 // item "Gerenciador" (só no Modo Dock); com mais de uma tela ou janela estreita vira só ícone (MENU_ICON_W)
const MENU_NARROW_VIEW = 850 // janela (px de CSS) mais estreita que isto = tamanho G (782): o menu rápido não cabe com todos os rótulos
const DONE_NEXT_W = 640
const CLOSED_MIN_W = 64
const DOCK_PEEK_OFF_MS = 1500 // depois que o mouse sai, o dock some e sobra só o Neko
const DOCK_WINDOW_W = 880 // largura útil da janela do host (900) sem as curvas
const CARD_ARM_MS = 350 // cartão que aparece sozinho (permissão, pergunta...): os botões só aceitam clique depois disso
const DRAG_THRESHOLD = 6 // px que o cursor anda com o botão apertado até virar arrasto (menos que isso é clique)
// Onde apertar não começa arrasto (controles do painel)
const NO_DRAG = 'button, a, input, select, textarea, [role="slider"], [role="switch"], [data-no-drag]'
const OPEN_DELAY_MS = 140
const HIDDEN_WAKE_MS = 320 // mascote pendurado: o mouse precisa parar um pouco em cima (passar rápido não abre)
const HIDDEN_TIGHT_MS = 450 // depois da animação, a área clicável encolhe para só o mascote
const CLOSE_DELAY_MS = 320
const BLUR_CLOSE_MS = 200 // painel aberto pelo teclado: tempo sem foco até fechar
const FOCUS_CHECK_MS = 1000 // painel aberto pelo teclado: se a janela não ganhou o foco até aqui, volta a seguir o mouse
const DONE_PEEK_MS = 7000
const DONE_NEXT_PEEK_MS = 20000 // com prompt na fila o aviso fica mais tempo
const FOCUS_PEEK_MS = 15000
const SUMMARY_PEEK_MS = 30000
const FOCUS_MORE_MIN = 5

const spring = {
  type: 'spring',
  stiffness: 420,
  damping: 36,
  mass: 0.9,
} as const

const view = () => ({ w: window.innerWidth, h: window.innerHeight })

// Modo Notch: avisa o host qual retângulo da janela é do notch (fora dele os cliques atravessam). Cálculo em lib/bounds.ts
function reportBounds(w: number, h: number, dx: number, floating: boolean, up: boolean, edge: number, tight = false) {
  send({ type: 'bounds', ...islandBounds(w, h, dx, floating, up, edge, tight, view()) })
}

// Modo Dock: base e cartão em retângulos separados (rects); x, y, w, h = o que contém os dois
function reportDockRects(rects: Rect[]) {
  send({ type: 'bounds', ...boxOf(rects), rects })
}

export function Notch() {
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Página aberta nos Ajustes; key muda a cada abertura para a página pedida valer mesmo com os Ajustes já abertos
  const [settingsPage, setSettingsPage] = useState<{ page: SettingsPage; key: number }>({ page: 'general', key: 0 })
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [noticesOpen, setNoticesOpen] = useState(false)
  const [noticesRequest, setNoticesRequest] = useState<NoticesRequest | null>(null) // Avisos abertos pelo selo ou menu de um app do dock: já na seção Windows, filtrada por esse app
  // Menu do botão direito num app do dock (chave do app) e dock à mostra na exibição dinâmica (mouse em cima do Neko sentado)
  const [appMenuKey, setAppMenuKey] = useState<string | null>(null)
  const [appMenuX, setAppMenuX] = useState<number | null>(null) // centro (px da janela) do ícone clicado: o menu abre embaixo dele
  const [trayMenuOpen, setTrayMenuOpen] = useState(false) // menu do "^" do dock; abre centrado no botão (appMenuX)
  const [powerMenuOpen, setPowerMenuOpen] = useState(false) // menu do botão direito no ⊞ do dock; abre centrado no botão (appMenuX)
  const [dockPeek, setDockPeek] = useState(false)
  // Prévia das janelas: app com o mouse parado em cima (chave e centro do ícone, px da janela); peekBlocked = app clicado, sem prévia até o mouse sair do ícone
  const [peek, setPeek] = useState<{ key: string; x: number } | null>(null)
  const peekTimer = useRef<number | undefined>(undefined)
  const peekBlocked = useRef<string | null>(null)
  const peekKey = useRef<string | null>(null)
  const dockApps = useRef<DockApp[]>([])
  const peekCard = useRef<string | null>(null) // cartão na tela (a prévia não abre por cima de outro)
  const [tab, setTab] = useState<Tab>('now')
  // Aba Apps: parte aberta (janelas ou bandeja), pedido de foco na busca (muda a cada pedido) e se veio do teclado
  const [appsPane, setAppsPane] = useState<'windows' | 'tray'>('windows')
  const [focusRequest, setFocusRequest] = useState(0)
  const [keyboardHint, setKeyboardHint] = useState(false)
  const [launcherWatch, setLauncherWatch] = useState(false) // busca da aba Apps com texto: o host lê os controles (energia, som) para os comandos do launcher
  const [noteRequest, setNoteRequest] = useState<{ view: 'background' | 'printer'; key: number } | undefined>(undefined) // pedido para a aba Note abrir o Segundo plano ou a Impressora (chave nova a cada pedido)
  const [donePeek, setDonePeek] = useState<string | null>(null)
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set())
  // Perguntas mandadas "Responder no app": o card lido do app com os mesmos rótulos não aparece de novo (10 min)
  const [handedOff, setHandedOff] = useState<HandedOff[]>([])
  const openTimer = useRef<number | undefined>(undefined)
  const closeTimer = useRef<number | undefined>(undefined)
  const peekOffTimer = useRef<number | undefined>(undefined)
  const doneTimer = useRef<number | undefined>(undefined)
  const lastSize = useRef(SIZES.closed)
  const [pillW, setPillW] = useState(SIZES.closed.w)
  // Arrasto: onde apertou e se já virou arrasto; depois de soltar, o clique que sobra é ignorado
  const drag = useRef<{ x: number; y: number; started: boolean } | null>(null)
  const swallowClick = useRef(false)
  // Modo Dock: uma ação levou a outro app (clique num app, menu do app, Bandeja, área de trabalho): parar o mouse no Neko
  // não reabre o painel até o mouse sair da área do notch (clicar no Neko abre sempre)
  const suppressHoverOpen = useRef(false)
  // Modo Dock com a barra do Windows escondida: janelas pedindo atenção (piscando); o dock aparece enquanto houver alguma
  const [attention, setAttention] = useState<ReadonlySet<string>>(new Set())
  // Área clicável do Modo Dock: retângulos do tamanho atual, os exatos do fim da animação e o último mandado
  const dockShape = useRef<{ rects: Rect[]; exact: Rect[]; sent: string }>({ rects: [], exact: [], sent: '' })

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
  const shown = useRef({ open: false, settings: false, calendar: false, notices: false, tab: 'now' as string, pane: 'windows' as string })
  const queueSize = useRef(0)

  const showDone = useCallback((sessionId: string) => {
    window.clearTimeout(doneTimer.current)
    send({ type: 'sound', kind: 'done' })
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
    setCalendarOpen(false)
    setSettingsOpen(true)
  }, [])

  const closePanel = useCallback(() => {
    setOpen(false)
    setMenu(false)
    setSettingsOpen(false)
    setCalendarOpen(false)
    setNoticesOpen(false)
    setAppMenuKey(null)
    setTrayMenuOpen(false)
    setPowerMenuOpen(false)
    window.clearTimeout(peekTimer.current)
    setPeek(null)
    setAppsPane('windows')
    setKeyboardHint(false)
    heldOpen.current = false
    window.clearTimeout(focusCheck.current)
  }, [])

  const { sessions, requests: allRequests, limit, tick } = useClaude(showDone)
  const { settings, save: saveSettings } = useNotchSettings()
  const usageState = useUsage(settings.usageAccounts)
  const usage = claudeUsage(usageState.sources)
  const requests = hideDesktopMirrors(allRequests, handedOff, tick).filter((r) => !answered.has(r.id))
  const doneSession = donePeek ? sessions.find((s) => s.id === donePeek && s.state === 'done') : undefined
  const capabilities = useCapabilities()
  const active = useActiveModules(settings.modules, capabilities) // módulo ligado e capacidade disponível
  const canDock = can(capabilities, 'dock') // "Virar dock" precisa do dock
  const canTaskbar = can(capabilities, 'taskbar') // atalhos do Windows (Gerenciador de Tarefas no menu rápido do dock)
  useDropGuard() // arquivo solto na janela nunca navega a interface
  const mood = moodFor(sessions, requests, tick, limit, isNearLimit(usage), settings.neko)
  // Estilo (fundo, borda e brilho) de cada lado; o brilho geral vem do Estilo e o ajuste por humor do Neko passa na frente
  const notchSurface = surfaceFor(settings.style, 'notch')
  const dockSurface = surfaceFor(settings.style, 'dock')
  const solid = isSolid(capabilities) // sem transparência: variante sólida
  // moodStyle.glow: brilho do modo escolhido (vai para o DockStack); a caixa do Modo Notch usa notchGlow
  const moodStyle = resolveMoodStyle(mood, settings.neko, (settings.layout === 'dock' ? dockSurface : notchSurface).glow.on)
  const notchGlow = resolveMoodStyle(mood, settings.neko, notchSurface.glow.on).glow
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
  const printer = usePrinter(active.printer, game) // impressora 3D: estado e avisos (esquentando sem imprimir, impressão pronta)
  const agentGroups = useAgents()
  useAgentNotices(agentGroups, sessions)
  const { alert: usageAlert, dismiss: dismissUsage } = useUsageAlerts(usageState.sources, settings.usageAlerts, game)
  const { alert: meetingAlert, dismiss: dismissMeeting } = useMeetingAlerts(agendaBetween, settings.meetingAlerts && active.agenda, game)
  const { notices, unread } = useNotices()
  const miniSystem = useMiniSystem()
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
    variant: settings.variant,
    floating,
    dragging,
    game,
    focusRunning: Boolean(focus),
    claudeActive: sessions.some((s) => s.state === 'working' || s.state === 'waiting'),
    dockPeek,
    attention: docked && attention.size > 0,
    open,
    menu,
    appMenu: appMenuKey !== null,
    trayMenu: trayMenuOpen,
    powerMenu: powerMenuOpen,
    appPeek: docked && peek !== null,
    request: requests.length ? (asking ? 'question' : 'permission') : 'none',
    done: doneSession ? (nextPrompt ? 'next' : 'plain') : 'none',
    meeting: Boolean(meetingAlert),
    sent: Boolean(queueSent),
    focusDone: Boolean(focusDone),
    keyOsd: Boolean(keyOsd),
    battery: Boolean(batteryAlert),
    usage: Boolean(usageAlert),
    summary: Boolean(summary),
    printer: Boolean(printer.alert),
  }
  // O host só observa as janelas com o dock à mostra (no Dock · Neko, só com o mouse em cima, um aviso ou um cartão)
  // ou, no Modo Notch, com o painel aberto na aba Apps (prévia das janelas dos fixados)
  const dockVisible = docked && resolveSurface(surfaceInput).dockVisible
  const dock = useDock(docked ? dockVisible : canDock && active.apps && open && tab === 'apps' && !settingsOpen && !noticesOpen)
  const dockThumbs = useDockThumbs()
  // Blocos com miniatura ao vivo na prévia: ajuste ligado, host com a capacidade e fora do Modo Jogo (nele, sempre a lista)
  const thumbsOn = docked && settings.dock.thumbnails && can(capabilities, 'dockThumbs') && !game
  const appMenuApp = appMenuKey ? dock.apps.find((a) => a.key === appMenuKey) : undefined
  // Recentes (jump list) do app do menu: só com a capacidade dockJump e o menu à mostra; a seção entra quando a lista chega e cabe na janela
  const jumpList = useDockJump(appMenuApp && can(capabilities, 'dockJump') ? appMenuApp.key : null)
  const jumpRows = appMenuApp ? dockJumpFit(appMenuApp, jumpList.length, view()) : 0
  // Bandeja: o menu do "^" pede a lista completa; só o dock à mostra (com a opção ligada e fora do Modo Jogo) pede só os ícones promovidos
  const showTrayIcons = docked && settings.dock.tray && can(capabilities, 'tray') && !game
  const tray = useTray(trayMenuOpen ? 'full' : showTrayIcons && dockVisible ? 'promoted' : 'off')
  const drives = useDrives() // unidades removíveis: contam na altura do menu do "^"
  // Prévia: só com o app ainda tendo janelas (fechou a última pelo ×: o cartão some)
  const peekApp = peek ? dock.apps.find((a) => a.key === peek.key) : undefined
  const surface = resolveSurface({ ...surfaceInput, appMenu: Boolean(appMenuApp), appPeek: docked && Boolean(peekApp && peekApp.windows.length) })
  const card = surface.card
  // O que os temporizadores da prévia leem (sempre o estado de agora)
  useEffect(() => {
    dockApps.current = dock.apps
    peekCard.current = card
    peekKey.current = peek ? peek.key : null
  })
  // Outro cartão tomou a vez (menu, painel, aviso) ou o app ficou sem janelas: a prévia pendente não volta sozinha depois
  const peekGone = peek !== null && (Boolean(card && card !== 'appPeek') || !peekApp || peekApp.windows.length === 0)
  if (peekGone) setPeek(null)
  // Modo Dock: avisos de baixa prioridade viram um trecho ao lado do Neko (o dock continua na tela)
  const dockNotice: DockNoticeData | null =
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
  // Modo Notch: a caixa única mostra o cartão ou, sem cartão, o Neko pendurado (hidden) ou a faixa (closed)
  const mode: Mode = card ? (card === 'panel' ? 'open' : card) : surface.rest === 'neko' ? 'hidden' : 'closed'
  const closedW = Math.min(Math.max(CLOSED_MIN_W, pillW), docked ? Math.min(DOCK_WINDOW_W, window.innerWidth - DOCK_WINDOW_MARGIN) : Infinity)
  // Aba Agentes só existe com algum subagente; se sumiram com ela aberta, volta para Agora
  const hasAgents = agentGroups.some((g) => g.agents.length > 0)
  // Trabalho: estado do host (a aba só aparece com a config da máquina); o host consulta o que está velho quando a aba aparece
  const work = useWork(open && tab === 'work' && !settingsOpen && !noticesOpen, active.work)
  useWorkNotices(work.state.items, active.work)
  // Ponto fixo no rótulo da aba (sem animação): vermelho sem login, âmbar com build rodando
  const workDot = work.state.error?.code === 'login' ? { color: 'bg-red-400', label: 'sem login no trabalho' } : anyRunning(work.state) ? { color: 'bg-amber-300', label: 'build rodando' } : null
  const tabs = TABS.filter((t) => (t.id !== 'agents' || hasAgents) && (t.id !== 'work' || work.state.configured) && (t.id === 'now' || t.id === 'device' || active[TAB_MODULE[t.id]]))
  const activeTab: Tab = tabs.some((t) => t.id === tab) ? tab : 'now'
  // Chat: estado do host e resposta ao vivo; pede o estado quando a aba aparece (ponto na aba se a resposta chegou escondida)
  const chat = useChat(open && activeTab === 'chat' && !settingsOpen && !noticesOpen, active.chat)
  // Altura do aviso de pergunta: a medida pelo próprio aviso (estimativa até medir), com teto
  const [questionMeasured, setQuestionMeasured] = useState(0)
  const questionH = asking ? Math.min(docked ? DOCK_QUESTION_MAX_H : QUESTION_MAX_H, questionMeasured || questionPeekHeight(asking)) : 0
  const taskmgrItem = docked && canTaskbar
  const taskmgrCompact = screens.multiple || window.innerWidth < MENU_NARROW_VIEW // janela estreita (G): só o ícone
  const menuW = screens.multiple
    ? SIZES.menu.w + MENU_SCREEN_W + (placement.moved ? MENU_ICON_W : 0) + (canLayout ? MENU_ICON_W : 0) + (taskmgrItem ? MENU_ICON_W : 0)
    : (placement.moved ? MENU_MOVED_W : SIZES.menu.w) + (canLayout ? MENU_BAR_W : 0) + (taskmgrItem ? (taskmgrCompact ? MENU_ICON_W : MENU_TASKMGR_W) : 0)
  // Prévia: o tamanho vem da janela de agora (P, M ou G mudam o zoom e, com ele, a largura e a altura em px de CSS)
  const peekSize = peekApp ? dockPeekSize(peekApp, thumbsOn, view()) : null
  const peekW = peekSize ? peekSize.w : 0
  const peekH = peekSize ? peekSize.h : 0
  // Prévia parada: o cartão terminou de animar na forma de agora (app, centro, tamanho, janela). Só então as miniaturas são medidas.
  // Mudou a forma: volta a "não parou" no mesmo quadro (as miniaturas saem antes de o cartão se mexer)
  const peekShape = peek ? `${peek.key}|${peek.x}|${peekW}x${peekH}|${window.innerWidth}x${window.innerHeight}` : ''
  const peekShapeNow = useRef(peekShape)
  const [peekShapeSeen, setPeekShapeSeen] = useState(peekShape)
  const [peekSettledFor, setPeekSettledFor] = useState('')
  if (peekShapeSeen !== peekShape) {
    setPeekShapeSeen(peekShape)
    setPeekSettledFor('')
  }
  const markPeekSettled = useCallback(() => setPeekSettledFor(peekShapeNow.current), [])
  const peekSettled = card === 'appPeek' && peekShape !== '' && peekSettledFor === peekShape
  useEffect(() => {
    peekShapeNow.current = peekShape
  })
  useEffect(() => {
    if (!peekShape) return
    const timer = window.setTimeout(markPeekSettled, PEEK_SETTLE_MS) // o aviso de fim da animação costuma chegar antes
    return () => window.clearTimeout(timer)
  }, [peekShape, markPeekSettled])
  // Prévia deixou de estar parada (outro app, outro cartão, fechou): nenhuma miniatura fica na tela
  const reportThumbs = dockThumbs.report
  useEffect(() => {
    if (!peekSettled) reportThumbs([])
  }, [peekSettled, reportThumbs])
  const size = useMemo(() => {
    if (mode === 'closed') return docked ? { w: closedW, h: DOCK_H, r: DOCK_R } : { ...SIZES.closed, w: closedW }
    if (mode === 'hidden' && docked) return { ...NEKO_SEAT, r: 0 }
    if (mode === 'appMenu' && appMenuApp) return { ...SIZES.appMenu, w: DOCK_MENU_W, h: dockMenuHeight(appMenuApp, jumpRows) }
    if (mode === 'trayMenu') return { ...SIZES.trayMenu, w: DOCK_MENU_W, h: trayMenuHeight(tray.items ? tray.items.length : null, drives.items.length) }
    if (mode === 'powerMenu') return { ...SIZES.powerMenu, w: DOCK_MENU_W, h: powerMenuHeight(capabilities.platform) }
    if (mode === 'appPeek' && peekW) return { ...SIZES.appPeek, w: peekW, h: peekH }
    if (mode === 'question') return { ...SIZES.question, h: questionH }
    if (mode === 'menu') return { ...SIZES.menu, w: menuW }
    if (mode === 'done' && nextPrompt) return { ...SIZES.done, w: DONE_NEXT_W }
    return SIZES[mode]
  }, [mode, closedW, questionH, menuW, nextPrompt, docked, appMenuApp, jumpRows, tray.items, drives.items.length, peekW, peekH, capabilities.platform])
  // Menu ou prévia de um app (ou menu do "^"): abre centrado no ícone (não no meio do dock), para o mouse ficar em cima dele
  const anchorX = mode === 'appPeek' ? (peek ? peek.x : null) : mode === 'appMenu' || mode === 'trayMenu' || mode === 'powerMenu' ? appMenuX : null
  const placeDx = anchorX !== null ? anchorX - window.innerWidth / 2 : dx
  const center = notchCenter(placeDx, size.w, view())

  useEffect(() => {
    send({ type: 'ready' })
    reportBounds(SIZES.closed.w, SIZES.closed.h, 0, false, false, GLOW_MARGIN)
  }, [])

  // Pedido ou pergunta nova do Claude: som (o host só toca com "som" ligado e fora do Modo Jogo)
  const askId = requests[0]?.id
  useEffect(() => {
    if (askId && askId !== lastAsk.current) send({ type: 'sound', kind: 'attention' })
    lastAsk.current = askId
  }, [askId])

  // Resumo da partida some sozinho depois de um tempo
  useEffect(() => {
    if (!summary) return
    const timer = window.setTimeout(clearSummary, SUMMARY_PEEK_MS)
    return () => window.clearTimeout(timer)
  }, [summary, clearSummary])

  // Área clicável: cresce antes da animação; encolhe no fim (onAnimationComplete)
  // Também é refeita quando o notch muda de lugar ou de tamanho (P/M/G: o host trocou o zoom)
  useEffect(() => {
    if (docked) return // Modo Dock: retângulos separados (efeito abaixo)
    const prev = lastSize.current
    reportBounds(Math.max(prev.w, size.w), Math.max(prev.h, size.h), placeDx, floating, up, gap)
    lastSize.current = size
    // Mascote pendurado: só ele recebe o mouse (o resto do topo fica livre para clicar no que estiver embaixo)
    if (mode !== 'hidden') return
    const timer = window.setTimeout(() => reportBounds(size.w, size.h, placeDx, floating, up, gap, true), HIDDEN_TIGHT_MS)
    return () => window.clearTimeout(timer)
  }, [size, placeDx, floating, up, gap, settings.size, mode, docked])

  // Modo Dock: base (dock ou Neko sentado) e cartão em retângulos separados; ao lado de um menu estreito o clique atravessa.
  // Cresce antes da animação (união do tamanho anterior com o novo, peça por peça) e fica exata no fim
  // (fim da animação do DockStack ou HIDDEN_TIGHT_MS; Neko sentado sozinho: só ele recebe o mouse)
  const dockBaseKind: 'dock' | 'neko' = surface.rest === 'dock' ? 'dock' : 'neko'
  const dockCard: DockStackCard | null = docked && card ? { kind: card, w: size.w, h: size.h, r: size.r, cx: card === 'appPeek' ? (peek ? peek.x : null) : (card === 'appMenu' || card === 'trayMenu' || card === 'powerMenu') && appMenuX !== null ? appMenuX : null } : null
  const cardW = dockCard ? dockCard.w : 0
  const cardH = dockCard ? dockCard.h : 0
  const cardCx = dockCard ? dockCard.cx : null
  const hasCard = dockCard !== null
  const sendDockRects = useCallback((rects: Rect[]) => {
    const key = JSON.stringify(rects)
    if (!rects.length || key === dockShape.current.sent) return
    dockShape.current.sent = key
    reportDockRects(rects)
  }, [])
  const settleDock = useCallback(() => sendDockRects(dockShape.current.exact), [sendDockRects])
  useEffect(() => {
    if (!docked) {
      dockShape.current = { rects: [], exact: [], sent: '' }
      return
    }
    const base: DockBase = dockBaseKind === 'dock' ? { kind: 'dock', w: closedW } : { kind: 'neko' }
    const c = hasCard ? { w: cardW, h: cardH, cx: cardCx } : null
    const next = dockBounds({ base, card: c, dx, tight: false, view: view(), edge: dockEdge }).rects
    dockShape.current.exact = dockBounds({ base, card: c, dx, tight: base.kind === 'neko' && !c, view: view(), edge: dockEdge }).rects
    dockShape.current.sent = '' // muda de tamanho (P/M/G) também refaz: o host aplica o zoom novo
    sendDockRects(mergeRects(dockShape.current.rects, next))
    dockShape.current.rects = next
    const timer = window.setTimeout(settleDock, HIDDEN_TIGHT_MS)
    return () => window.clearTimeout(timer)
  }, [docked, dockEdge, dockBaseKind, closedW, hasCard, cardW, cardH, cardCx, dx, settings.size, sendDockRects, settleDock])

  // Arrastar: passou do limite com o botão apertado -> host segue o cursor até soltar
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const d = drag.current
      if (!d || d.started || Math.hypot(event.screenX - d.x, event.screenY - d.y) < DRAG_THRESHOLD) return
      d.started = true
      window.clearTimeout(openTimer.current)
      window.clearTimeout(closeTimer.current)
      closePanel()
      send({ type: 'dragStart' })
    }
    const onUp = () => {
      if (drag.current?.started) {
        send({ type: 'dragEnd' })
        swallowClick.current = true
        window.setTimeout(() => (swallowClick.current = false), 0)
      }
      drag.current = null
    }
    const onClick = (event: MouseEvent) => {
      if (!swallowClick.current) return
      event.stopPropagation()
      event.preventDefault()
    }
    const stopHost = onHostMessage((message) => {
      // Host soltou (botão levantado fora da janela, onde o pointerup não chega)
      if (message.type === 'placement' && !message.dragging) drag.current = null
    })
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('click', onClick, true)
    return () => {
      stopHost()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('click', onClick, true)
    }
  }, [closePanel])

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
        if (message.type !== 'pointer' || message.inside || typing.current || heldOpen.current) return
        window.clearTimeout(openTimer.current)
        window.clearTimeout(closeTimer.current)
        closeTimer.current = window.setTimeout(closePanel, CLOSE_DELAY_MS)
        window.clearTimeout(peekOffTimer.current)
        peekOffTimer.current = window.setTimeout(() => setDockPeek(false), DOCK_PEEK_OFF_MS)
      }),
    [closePanel],
  )

  // Trocou de modo (Notch <-> Dock) com o painel ou um menu aberto: fecha na hora (a primeira posição que chega não conta)
  useEffect(() => {
    let last: string | undefined
    return onHostMessage((message) => {
      if (message.type !== 'placement') return
      const layout = message.layout === 'dock' ? 'dock' : 'notch'
      if (last !== undefined && layout !== last) closePanel()
      last = layout
    })
  }, [closePanel])

  // App pedindo atenção (só no Modo Dock com a barra escondida: o host apaga o piscar para a barra do Windows não subir)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'dockAttention') return
        setAttention((prev) => {
          if (prev.has(message.window) === message.on) return prev
          const next = new Set(prev)
          if (message.on) next.add(message.window)
          else next.delete(message.window)
          return next
        })
      }),
    [],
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

  // Esc recolhe o notch (e fecha o menu)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      closePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closePanel])

  const openPanel = useCallback(() => {
    window.clearTimeout(closeTimer.current)
    setDonePeek(null)
    setMenu(false)
    setAppMenuKey(null)
    setTrayMenuOpen(false)
    setPowerMenuOpen(false)
    window.clearTimeout(peekTimer.current)
    setPeek(null)
    setOpen(true)
  }, [])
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
        const current = !v.open || v.settings || v.calendar ? null : v.notices ? 'notices' : v.tab === 'apps' ? (v.pane === 'tray' ? 'tray' : 'apps') : v.tab === 'device' ? 'device' : null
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
      setNoticesOpen(view.notices)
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
    shown.current = { open, settings: settingsOpen, calendar: calendarOpen, notices: noticesOpen, tab, pane: appsPane }
  })
  // Painel aberto pelo teclado: a janela perdeu o foco (clicou em outro app, Alt+Tab) e não voltou em 200 ms: fecha
  useEffect(() => {
    let timer: number | undefined
    const onBlur = () => {
      if (!heldOpen.current) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (heldOpen.current && !document.hasFocus()) closePanel()
      }, BLUR_CLOSE_MS)
    }
    const onFocus = () => window.clearTimeout(timer)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
    }
  }, [closePanel])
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
    if (dragging || drag.current?.started || !canOpenPanel) return
    if (docked) {
      // Modo dock: nos ícones passar o mouse não abre o painel (quem abre é a zona do Neko, dentro do DockBar).
      // Exibição dinâmica: parar o mouse no Neko sentado mostra o dock, não o painel
      if (mode === 'hidden') openTimer.current = window.setTimeout(() => setDockPeek(true), HIDDEN_WAKE_MS)
      if (mode === 'hidden' || mode === 'closed') return
    }
    // Abrir por clique: passar o mouse só acorda o Neko pendurado (exibição dinâmica)
    if (settings.openPanel === 'click' && mode !== 'hidden') return
    openTimer.current = window.setTimeout(openPanel, mode === 'hidden' ? HIDDEN_WAKE_MS : OPEN_DELAY_MS)
  }
  const handleLeave = () => {
    pointerIn.current = false
    suppressHoverOpen.current = false
    peekBlocked.current = null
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
    if (dragging || drag.current?.started) return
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
  // Prévia das janelas: o mouse entrou (key) ou saiu (null) do ícone de um app. Abre depois de PEEK_OPEN_MS parado; com a prévia aberta
  // troca de app em PEEK_SWITCH_MS; ao sair, fecha em PEEK_LEAVE_MS (entrar no cartão ou em outro app cancela)
  const onAppHover = useCallback((key: string | null, x: number) => {
    window.clearTimeout(peekTimer.current)
    const app = key ? dockApps.current.find((a) => a.key === key) : undefined
    if (!key || !app || !app.windows.length || peekBlocked.current === key) {
      if (key === null) peekBlocked.current = null
      peekTimer.current = window.setTimeout(() => setPeek(null), PEEK_LEAVE_MS)
      return
    }
    if (peekKey.current === key) {
      setPeek((p) => (p && p.x !== x ? { key, x } : p))
      return
    }
    const wait = peekKey.current ? PEEK_SWITCH_MS : PEEK_OPEN_MS
    peekTimer.current = window.setTimeout(() => {
      // outro cartão na tela (menu, painel, aviso): a prévia não abre por cima
      if (peekCard.current && peekCard.current !== 'appPeek') return
      setPeek({ key, x })
    }, wait)
  }, [])
  // O mouse está no cartão da prévia: não fecha; saiu dele (para fora do dock, o handleLeave fecha; para um ícone, o onAppHover cancela)
  const peekEnter = useCallback(() => window.clearTimeout(peekTimer.current), [])
  const peekLeave = useCallback(() => {
    window.clearTimeout(peekTimer.current)
    peekTimer.current = window.setTimeout(() => setPeek(null), PEEK_LEAVE_MS)
  }, [])
  useEffect(() => () => window.clearTimeout(peekTimer.current), [])
  const dockActions = useMemo<typeof dock.actions>(
    () => ({
      ...dock.actions,
      click: (key: string) => {
        peekBlocked.current = key
        leaveForApp()
        dock.actions.click(key)
      },
      launch: (key: string) => {
        peekBlocked.current = key
        leaveForApp()
        dock.actions.launch(key)
      },
      jumpOpen: (key: string, id: string) => {
        peekBlocked.current = key
        leaveForApp()
        dock.actions.jumpOpen(key, id)
      },
      window: (id: string, action: DockWindowAction) => {
        leaveForApp()
        dock.actions.window(id, action)
      },
    }),
    [dock.actions, leaveForApp],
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
    if (dockNotice.kind === 'done') {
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
    items: { ...settings.closed, media: settings.closed.media && active.media, queue: settings.closed.queue && active.queue, usage: settings.closed.usage && active.usage, agents: settings.closed.agents && active.agents },
    limit,
    limitLabel,
    playing,
    images,
    system: miniSystem,
    fps,
    queueCount: queue.length,
    usage: usageState.sources,
    agents: agentGroups,
    focus,
    docked,
    onOpen: (target) => openPart(target),
  }

  const decide = useCallback((request: PermissionRequest, decision: PermissionDecision) => {
    send({ type: 'permission', id: request.id, decision })
    // "Responder no app" (pergunta de um hook do Claude Desktop): traz o app e lembra a pergunta, para o card lido pela UIA não duplicar
    if (decision === 'terminal' && request.origin === 'desktop' && !isDesktopAppRequest(request.id)) {
      send({ type: 'focus', project: request.project, origin: 'desktop' })
      const keys = questionKeys(request.questions)
      if (keys.length) setHandedOff((prev) => [...prev.filter((h) => Date.now() - h.at < HANDOFF_TTL_MS), { keys, at: Date.now() }])
    }
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])
  const answer = useCallback((request: PermissionRequest, answers: QuestionAnswers) => {
    send({ type: 'permission', id: request.id, decision: 'responder', answers })
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])

  const focusSession = useCallback((project: string, origin: ClaudeSessionOrigin) => send({ type: 'focus', project, origin }), [])
  const mediaAction = useCallback((id: string, action: MediaAction) => send({ type: 'media', id, action }), [])
  const focusMedia = useCallback((id: string) => send({ type: 'mediaFocus', id }), [])
  const deviceActions = useMemo<DeviceActions>(
    () => ({
      brightness: (value) => send({ type: 'brightness', value }),
      volume: (value) => send({ type: 'volume', value }),
      mute: (on) => {
        patch({ muted: on })
        send({ type: 'mute', on })
      },
      radio: (kind, on) => {
        send({ type: 'radio', kind, on })
      },
      gameMode: (on) => send({ type: 'gameMode', on }),
      avell: (mode) => send({ type: 'avell', mode }),
      powerMode: (mode) => {
        patch({ powerMode: mode })
        send({ type: 'powerMode', mode })
      },
      launch: (target) => send({ type: 'launch', target }),
      keyboardLayout: (id) => {
        patch((c) => ({ keyboard: c.keyboard ? { ...c.keyboard, current: id } : null }))
        send({ type: 'kbLayout', id })
      },
    }),
    [patch],
  )

  // Launcher da aba Apps (> comando): o que decide quais comandos existem agora e o que cada um faz.
  // Só usa o que já existe (botões da aba Note, menu rápido, partes do notch): nenhuma mensagem nova ao host
  const launcherContext = useMemo<LauncherContext>(
    () => ({ caps: capabilities, modules: active, game, layout: docked ? 'dock' : 'notch', powerAvailable: controls?.powerMode != null, muted: Boolean(controls?.muted) }),
    [capabilities, active, game, docked, controls?.powerMode, controls?.muted],
  )
  const runLauncherCommand = (id: LauncherCommandId) => {
    // Abrem outra parte do notch: o openPart troca a aba e o painel continua aberto
    switch (id) {
      case 'printer.open':
        return openPart('printer')
      case 'queue.open':
        return openPart('queue')
      case 'agents.open':
        return openPart('agents')
      case 'calendar.open':
        return openPart('calendar')
      case 'notices.open':
        return openPart('notices')
      case 'settings.open':
        return openPart({ settings: 'general' })
    }
    // O resto age e fecha o painel (o painel aberto pelo teclado devolve o foco ao app de antes)
    closePanel()
    switch (id) {
      case 'game.toggle':
        return send({ type: 'gameMode', on: !game })
      case 'layout.dock':
      case 'layout.notch':
        return saveSettings({ ...settings, layout: docked ? 'notch' : 'dock' }) // o host muda a janela de lugar (igual ao "Virar dock/notch" do menu)
      case 'notch.reopen':
        return send({ type: 'maintenance', action: 'restart' })
      case 'power.efficiency':
        return deviceActions.powerMode('efficiency')
      case 'power.balanced':
        return deviceActions.powerMode('balanced')
      case 'power.performance':
        return deviceActions.powerMode('performance')
      case 'avell.office':
        return deviceActions.avell('Office')
      case 'avell.balance':
        return deviceActions.avell('Balance')
      case 'avell.turbo':
        return deviceActions.avell('Turbo')
      case 'windows.lock':
        return deviceActions.launch('lock')
      case 'windows.taskmgr':
        return deviceActions.launch('taskmgr')
      case 'windows.snip':
        return deviceActions.launch('snip')
      case 'windows.settings':
        return deviceActions.launch('settings')
      case 'sound.mute':
        return deviceActions.mute(!controls?.muted)
    }
  }

  // Conteúdo do cartão (o mesmo nos dois modos: na caixa do Modo Notch ou em cima do dock)
  const cardContent = card && (
    <>
      {card === 'appMenu' && appMenuApp && (
        <DockAppMenu
          app={appMenuApp}
          icons={appIcons}
          actions={dockActions}
          onDone={() => setAppMenuKey(null)}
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
          onPointerEnter={peekEnter}
          onPointerLeave={peekLeave}
        />
      )}
      {card === 'trayMenu' && <TrayMenu items={tray.items} icons={appIcons} actions={trayActions} closing={tray.closing} onNote={() => openPart('device')} onDone={() => setTrayMenuOpen(false)} />}
      {card === 'powerMenu' && (
        <PowerMenu
          platform={capabilities.platform}
          onRun={(id: PowerItemId) => {
            setPowerMenuOpen(false)
            deviceActions.launch(id)
          }}
          onClose={() => setPowerMenuOpen(false)}
        />
      )}
      {card === 'permission' &&
        (requests[0].queue ? (
          <QueueAskPeek request={requests[0]} onAnswer={(yes) => decide(requests[0], yes ? 'permitir' : 'negar')} onOpen={openNow} />
        ) : (
          <PermissionPeek request={requests[0]} onDecide={(d) => decide(requests[0], d)} onOpen={openNow} />
        ))}
      {card === 'question' && (
        <QuestionPeek key={requests[0].id} request={requests[0]} onAnswer={(a) => answer(requests[0], a)} onTerminal={() => decide(requests[0], 'terminal')} onHeight={setQuestionMeasured} />
      )}
      {card === 'menu' && (
        <QuickMenu
          game={game}
          focusRunning={Boolean(focus)}
          focusMinutes={settings.focusMinutes}
          onFocus={() => {
            setMenu(false)
            if (focus) stopFocus()
            else startFocus(settings.focusMinutes)
          }}
          onGame={() => {
            setMenu(false)
            send({ type: 'gameMode', on: !game })
          }}
          onNote={() => {
            setTab('device')
            openPanel()
          }}
          onSettings={() => {
            openSettings()
            openPanel()
          }}
          onCenter={
            placement.moved
              ? () => {
                  setMenu(false)
                  send({ type: 'resetPlace' })
                }
              : undefined
          }
          docked={docked}
          onLayout={
            canLayout
              ? () => {
                  // Troca o modo: o host muda a janela de lugar e aplica a barra do Windows que o modo novo lembra
                  setMenu(false)
                  saveSettings({ ...settings, layout: docked ? 'notch' : 'dock' })
                }
              : undefined
          }
          taskmgrCompact={taskmgrCompact}
          onTaskmgr={
            taskmgrItem
              ? () => {
                  setMenu(false)
                  send({ type: 'launch', target: 'taskmgr' })
                }
              : undefined
          }
          screen={
            screens.multiple
              ? {
                  label: screenMenuLabel(screens),
                  title: screenMenuTitle(screens),
                  onClick: () => {
                    setMenu(false)
                    screens.moveNext()
                  },
                }
              : undefined
          }
          onQuit={() => send({ type: 'quit' })}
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
      {card === 'meeting' && meetingAlert && <MeetingPeek alert={meetingAlert} onJoin={agendaActions.joinCall} onClose={dismissMeeting} />}
      {card === 'battery' && batteryAlert && <BatteryPeek device={batteryAlert} onClose={dismissBattery} />}
      {card === 'usage' && usageAlert && <UsagePeek alert={usageAlert} onClose={dismissUsage} />}
      {card === 'summary' && summary && <GameSummaryPeek summary={summary} onClose={clearSummary} />}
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
      {card === 'panel' && (
        <div className="relative flex h-full flex-col px-5 pt-3 pb-4">
          {keyOsd && <KeyOsd info={keyOsd} overlay />}
          <header className="mb-3 flex items-center justify-between">
            <nav className="flex gap-1 rounded-full bg-white/[0.05] p-0.5">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id)
                    setSettingsOpen(false)
                    setCalendarOpen(false)
                    setNoticesOpen(false)
                  }}
                  className={`h-6 rounded-full px-3 text-[12px] font-semibold transition ${
                    activeTab === t.id && !settingsOpen && !noticesOpen ? 'bg-white/[0.14] text-white' : 'text-white/45 hover:text-white/80'
                  }`}
                >
                  {t.id === 'work' && tabs.length > 6 ? 'Trab.' : t.label /* com as 7 abas o rótulo inteiro não cabe ao lado do chip de uso */}
                  {t.id === 'queue' && queue.length > 0 && <span className="ml-1 text-white/40 tabular-nums">{queue.length}</span>}
                  {t.id === 'work' && workDot && <span aria-label={workDot.label} className={`ml-1 inline-block size-[6px] -translate-y-px rounded-full ${workDot.color}`} />}
                  {t.id === 'chat' && chat.unread && <span aria-label="resposta nova" className="ml-1 inline-block size-[6px] -translate-y-px rounded-full bg-sky-300" />}
                </button>
              ))}
            </nav>
            <span className="flex-1" />
            {active.usage && settings.closed.usage && (
              <UsageChip variant="header" sources={usageState.sources} onClick={() => openSettings('usage')} />
            )}
            <button
              type="button"
              title="Avisos"
              onClick={() => {
                setSettingsOpen(false)
                setNoticesRequest(null)
                setNoticesOpen((v) => !v)
              }}
              className={`relative mr-1 grid size-7 place-items-center rounded-full transition hover:bg-white/10 hover:text-white ${noticesOpen ? 'bg-white/[0.14] text-white' : 'text-white/50'}`}
            >
              <Bell size={14.5} />
              {unread > 0 && <span className="absolute top-1 right-1.5 size-[7px] rounded-full bg-amber-300 ring-2 ring-[color:var(--bg-mid,#0d0d12)]" />}
            </button>
            <button
              type="button"
              title="Ajustes (salvos na hora)"
              aria-label="Ajustes"
              aria-pressed={settingsOpen}
              onClick={() => {
                if (settingsOpen) setSettingsOpen(false)
                else openSettings()
              }}
              className={`grid size-7 place-items-center rounded-full transition hover:bg-white/10 hover:text-white ${settingsOpen ? 'bg-white/[0.14] text-white' : 'text-white/50'}`}
            >
              <Settings size={15} />
            </button>
          </header>
          {noticesOpen ? (
            <NoticesView key={noticesRequest?.key ?? 0} notices={notices} now={clock} onJoinCall={agendaActions.joinCall} onBack={() => setNoticesOpen(false)} windows={can(capabilities, 'notifList')} request={noticesRequest} onClosePanel={closePanel} />
          ) : settingsOpen ? (
            <SettingsView key={settingsPage.key} settings={settings} onChange={saveSettings} initialPage={settingsPage.page} usage={usageState} onTyping={setTyping} />
          ) : activeTab === 'chat' ? (
            <ChatTab agenda={agenda} between={agendaBetween} agendaOn={active.agenda} notices={notices} sessions={sessions} usage={active.usage ? claudeUsage(usageState.sources) : null} now={clock} onTyping={setTyping} chat={chat} />
          ) : activeTab === 'work' ? (
            <WorkTab work={work} />
          ) : activeTab === 'queue' ? (
            <QueueTab items={queue} targets={queueTargetList} actions={queueActions} project={latest.project} origin={latest.origin} autoSend={settings.autoQueue} onTyping={setTyping} />
          ) : activeTab === 'apps' ? (
            <AppsTab state={appsState} onTyping={setTyping} onDone={closePanel} pane={appsPane} onPane={setAppsPane} onNote={() => openPart('device')} focusRequest={focusRequest} keyboardHint={keyboardHint} dockApps={dock.apps} onDockWindow={dock.actions.window} launcher={launcherContext} onCommand={runLauncherCommand} onNeedDevice={setLauncherWatch} />
          ) : activeTab === 'agents' ? (
            <AgentsTab groups={agentGroups} sessions={sessions} now={now} onFocus={focusSession} />
          ) : activeTab === 'device' ? (
            <NoteTab controls={controls} system={system} actions={deviceActions} images={images} accessories={accessories} onTyping={setTyping} request={noteRequest} printer={printer} />
          ) : calendarOpen ? (
            <CalendarView agenda={agenda} between={agendaBetween} actions={agendaActions} onBack={() => setCalendarOpen(false)} onTyping={setTyping} />
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-[1.5fr_1fr] grid-rows-[minmax(0,1fr)] gap-3">
              {active.claude ? (
                <ClaudeCard sessions={sessions} requests={requests} now={now} onDecide={decide} onAnswer={answer} onFocus={focusSession} limit={limit} agents={agentGroups} onAgents={() => setTab('agents')} onOpenSettings={openSettings} />
              ) : (
                <ModuleOffCard module="claude" onOpenSettings={() => openSettings('modules')} />
              )}
              <div className="flex min-h-0 min-w-0 flex-col gap-3">
                <div className="grid min-h-0 flex-1">
                  {active.media ? (
                    <MediaCard sessions={media} images={images} now={now} onAction={mediaAction} onFocus={focusMedia} />
                  ) : (
                    <ModuleOffCard module="media" onOpenSettings={() => openSettings('modules')} />
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <ClockCard now={clock} next={active.agenda ? nextEvent : null} onOpen={() => (active.agenda ? setCalendarOpen(true) : openSettings('modules'))} />
                  <MascotCard mood={mood} look={look} hint={nekoHint} shortHint={describeLook(look, usage, true)} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
  // Base do Modo Dock: Neko sentado ou o dock
  const baseContent =
    dockBaseKind === 'neko' ? (
      dockEdge === 'top' ? <HangingMascot mood={mood} /> : <SittingMascot mood={mood} />
    ) : (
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
        onAppHover={onAppHover}
        onAppMenu={(key, x) => {
          window.clearTimeout(closeTimer.current)
          window.clearTimeout(peekTimer.current)
          setPeek(null)
          setMenu(false)
          setAppMenuX(x)
          setAppMenuKey(key)
          setPowerMenuOpen(false)
        }}
        trayOpen={trayMenuOpen}
        trayIcons={showTrayIcons ? (tray.promoted ?? []) : []}
        trayActions={trayActions}
        unread={unread}
        onPowerMenu={(x) => {
          window.clearTimeout(closeTimer.current)
          window.clearTimeout(peekTimer.current)
          setPeek(null)
          setMenu(false)
          setAppMenuKey(null)
          setTrayMenuOpen(false)
          setAppMenuX(x)
          setPowerMenuOpen(true)
        }}
        onTrayMenu={(x) => {
          window.clearTimeout(closeTimer.current)
          window.clearTimeout(peekTimer.current)
          setPeek(null)
          setMenu(false)
          setAppMenuKey(null)
          setAppMenuX(x)
          setPowerMenuOpen(false)
          setTrayMenuOpen(true)
        }}
      />
    )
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
    setAppMenuKey(null)
    setTrayMenuOpen(false)
    setPowerMenuOpen(false)
    window.clearTimeout(peekTimer.current)
    setPeek(null)
    setMenu((m) => !m)
  }

  return (
    <CapabilitiesContext.Provider value={capabilities}>
    <ModulesContext.Provider value={active}>
    <NekoStyleContext.Provider value={settings.neko}>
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
        style={{ paddingInline: SHOULDER, ...(up ? { bottom: gap } : { top: floating ? gap : 0 }) }}
        initial={false}
        animate={{ left: center }}
        transition={dragging ? { duration: 0 } : spring}
        onPointerDown={(event) => {
          if (event.button !== 0 || docked || (event.target as Element).closest(NO_DRAG)) return // o dock não arrasta
          drag.current = { x: event.screenX, y: event.screenY, started: false }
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
          data-floating={floating}
          data-glow={notchGlow}
          data-solid={solid}
          style={styleVars(notchSurface, moodStyle.color, 'box') as CSSProperties}
          initial={false}
          animate={{
            width: size.w,
            height: size.h,
            borderBottomLeftRadius: size.r,
            borderBottomRightRadius: size.r,
            borderTopLeftRadius: floating ? size.r : 0,
            borderTopRightRadius: floating ? size.r : 0,
          }}
          transition={spring}
          onAnimationComplete={() => reportBounds(lastSize.current.w, lastSize.current.h, placeDx, floating, up, gap, mode === 'hidden')}
        >
          <SurfaceLayers kind="box" limit={mode === 'closed' ? edge : null} inset={size.r} />

          <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: 'inherit' }}>
            <AnimatePresence initial={false} mode="popLayout">
              {/* Só opacidade e escala (a GPU compõe sem redesenhar; blur animado engasgava em GPU integrada).
                  Painel aberto já nasce no tamanho final, centrado: o layout dele não é refeito a cada quadro da expansão */}
              <motion.div
                key={mode}
                className={mode === 'open' ? 'absolute left-1/2' : 'absolute inset-0'}
                style={{ ...(mode === 'open' ? { width: size.w, height: size.h, marginLeft: -size.w / 2, ...(up ? { bottom: 0 } : { top: 0 }) } : null), pointerEvents: armed ? undefined : 'none' }}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{
                  duration: mode === 'closed' ? 0.16 : 0.22,
                  ease: 'easeOut',
                }}
              >
                {mode === 'hidden' && <HangingMascot mood={mood} />}
                {mode === 'closed' && <ClosedPill {...chips} mood={mood} look={look} nekoHint={nekoHint} game={game} onWidth={setPillW} clickable={settings.openPanel === 'click'} />}
                {cardContent}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </motion.div>
    )}
    </NekoSkinProvider>
    </NekoStyleContext.Provider>
    </ModulesContext.Provider>
    </CapabilitiesContext.Provider>
  )
}
