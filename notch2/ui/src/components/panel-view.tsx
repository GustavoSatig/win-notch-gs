import { useState, type ComponentProps, type Dispatch, type JSXElementConstructor, type SetStateAction, type WheelEvent } from 'react'
import { Bell, BellOff, Pencil, Settings } from 'lucide-react'
import { useQuietState } from '../hooks/use-quiet'
import { motion } from 'motion/react'
import { ScreenViewStop } from './screen-view-stop'
import { DesktopSwitcher } from './desktop-switcher'
import { PanelPower } from './panel-power'
import { ClaudeCard } from './claude-card'
import { TodayCard } from './today-card'
import { MediaCard } from './media-card'
import { SettingsView } from './settings-view'
import type { AgentsTab } from './agents-tab'
import { AgentsView } from './agents-view'
import { MediaView } from './media-view'
import { NotesView } from './notes-view'
import { TasksView } from './tasks-view'
import { PanelTabsBar } from './panel-tabs-bar'
import { UsageChip } from './usage-chip'
import { CalendarView } from './calendar-view'
import { NoteTab } from './note-tab'
import { EditHint } from './control-edit'
import { QueueTab } from './queue-tab'
import { ChatTab } from './chat-tab'
import { WorkTab } from './work-tab'
import { AppsTab } from './apps-tab'
import { KeyOsd } from './key-osd'
import { NoticesView, type NoticesRequest } from './notices-view'
import { wantNewsList } from '../hooks/use-whats-new'
import { ModuleOffCard } from './module-off-card'
import { WindowsView } from './windows-view'
import type { useWindowThumbs, useWindowsView } from '../hooks/use-windows-view'
import { can, type Capabilities } from '../lib/capabilities'
import { inPanelHeader } from '../lib/wheel-volume'
import type { ActiveModules } from '../lib/modules'
import type { CalendarEvent } from '../lib/ical'
import { claudeUsage } from '../lib/neko'
import { compactLayout, DEFAULT_CONTROL_LAYOUT, type ControlLayout } from '../lib/control-layout'
import { useRemote } from '../hooks/use-remote'
import type { NotesActions } from '../hooks/use-notes'
import type { NotesSnapshot } from '../lib/notes-store'
import type { TasksActions } from '../hooks/use-tasks'
import { listCount } from '../lib/habits'
import { dayKey, nextTaskLabel } from '../lib/tasks'
import type { TasksSnapshot } from '../lib/tasks-store'
import { agentsSummary } from '../lib/today'
import type { SettingsPage } from '../lib/settings-pages'
import type { DockApp, DockWindowAction } from '../lib/dock'
import type { PanelTarget } from '../lib/shell'
import type { Tab } from '../lib/panel-tabs'
import type { PanelPane } from '../lib/panel-size'
import { paneIn } from '../lib/motion'
import { useMotionLevel } from '../hooks/use-motion-level'

// Tipo de uma prop de outro componente (o painel só repassa)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Props<C extends JSXElementConstructor<any>, K extends keyof ComponentProps<C>> = ComponentProps<C>[K]

// Painel aberto (card === 'panel'): abas, avisos, ajustes, calendário e a aba Agora.
// Só mostra: o estado e as ações vêm do Notch (nada daqui muda como o notch abre, fecha ou se posiciona)
export interface PanelViewProps {
  keyOsd: Props<typeof KeyOsd, 'info'> | null
  /** roda do mouse no volume: só é chamado com o mouse no topo do painel (o cabeçalho); ausente = desligado ou painel do dock */
  onWheelVolume?: (event: WheelEvent) => void
  // abas e partes abertas
  tabs: { id: Tab; label: string }[]
  activeTab: Tab
  /** tela que o painel mostra (a mesma que decide a altura: currentPane) */
  pane: PanelPane
  setTab: (tab: Tab) => void
  settingsOpen: boolean
  setSettingsOpen: Dispatch<SetStateAction<boolean>>
  calendarOpen: boolean
  setCalendarOpen: Dispatch<SetStateAction<boolean>>
  /** tela dos Agentes dentro da aba Agora (a linha "N agentes" do cartão do Claude abre) */
  agentsOpen: boolean
  setAgentsOpen: Dispatch<SetStateAction<boolean>>
  /** tela Música dentro da aba Agora (o cantinho da capa abre) */
  mediaOpen: boolean
  setMediaOpen: Dispatch<SetStateAction<boolean>>
  /** tela Notas dentro da aba Agora (o ícone do cartão "Hoje" abre; só com a capacidade `notes`) */
  notesOpen: boolean
  setNotesOpen: Dispatch<SetStateAction<boolean>>
  /** as notas rápidas (a lista na memória) e as ações do store */
  notes: NotesSnapshot
  notesActions: NotesActions
  /** tela Hoje (tarefas) dentro da aba Agora (o ícone do cartão "Hoje" e a linha da próxima tarefa abrem; só com a capacidade `tasks`) */
  tasksOpen: boolean
  setTasksOpen: Dispatch<SetStateAction<boolean>>
  /** a lista de hoje (na memória) e as ações do store */
  tasks: TasksSnapshot
  tasksActions: TasksActions
  noticesOpen: boolean
  setNoticesOpen: Dispatch<SetStateAction<boolean>>
  noticesRequest: NoticesRequest | null
  setNoticesRequest: (request: NoticesRequest | null) => void
  /** visão de tarefas do notch (Win+Tab) por cima das abas */
  windowsOpen: boolean
  setWindowsOpen: Dispatch<SetStateAction<boolean>>
  windowsView: ReturnType<typeof useWindowsView>
  windowThumbs: ReturnType<typeof useWindowThumbs>
  /** aberta pelo botão do dock: sem a visão do host, a do Windows toma o lugar */
  settingsPage: { page: SettingsPage; key: number }
  /** a página dos Ajustes que a tela mostra agora (o notch guarda para reabrir nela) */
  onSettingsPage: (page: SettingsPage) => void
  openSettings: (page?: SettingsPage) => void
  openPart: (target: PanelTarget) => void
  closePanel: () => void
  setTyping: (on: boolean) => void
  // pontos nos rótulos das abas
  workDot: { color: string; label: string } | null
  unread: number
  // dados
  capabilities: Capabilities
  active: ActiveModules
  settings: Props<typeof SettingsView, 'settings'>
  saveSettings: Props<typeof SettingsView, 'onChange'>
  usageState: Props<typeof SettingsView, 'usage'>
  usage: ReturnType<typeof claudeUsage>
  clock: Props<typeof ChatTab, 'now'>
  now: number
  agenda: Props<typeof ChatTab, 'agenda'>
  agendaBetween: Props<typeof ChatTab, 'between'>
  agendaActions: Props<typeof CalendarView, 'actions'>
  notices: Props<typeof ChatTab, 'notices'>
  sessions: Props<typeof ChatTab, 'sessions'>
  requests: Props<typeof ClaudeCard, 'requests'>
  limit: Props<typeof ClaudeCard, 'limit'>
  chat: Props<typeof ChatTab, 'chat'>
  work: Props<typeof WorkTab, 'work'>
  queue: Props<typeof QueueTab, 'items'>
  queueTargets: Props<typeof QueueTab, 'targets'>
  queueActions: Props<typeof QueueTab, 'actions'>
  queueProject: string
  queueOrigin: Props<typeof QueueTab, 'origin'>
  appsState: Props<typeof AppsTab, 'state'>
  appsPane: 'windows' | 'tray'
  setAppsPane: (pane: 'windows' | 'tray') => void
  focusRequest: number
  keyboardHint: boolean
  dockApps: DockApp[]
  /** Modo Dock: a aba Apps só tem a busca e a Bandeja */
  docked: boolean
  onDockWindow: (id: string, action: DockWindowAction) => void
  launcher: Props<typeof AppsTab, 'launcher'>
  onCommand: Props<typeof AppsTab, 'onCommand'>
  onNeedDevice: (on: boolean) => void
  agentGroups: Props<typeof AgentsTab, 'groups'>
  onFocusSession: Props<typeof AgentsTab, 'onFocus'>
  controls: Props<typeof NoteTab, 'controls'>
  system: Props<typeof NoteTab, 'system'>
  deviceActions: Props<typeof NoteTab, 'actions'>
  images: Props<typeof NoteTab, 'images'>
  accessories: Props<typeof NoteTab, 'accessories'>
  noteRequest: Props<typeof NoteTab, 'request'>
  /** altura que a aba Controle pede (px; null = cheia): o notch usa quando o painel abre para baixo */
  onContentHeight?: Props<typeof NoteTab, 'onContentHeight'>
  printer: Props<typeof NoteTab, 'printer'>
  media: Props<typeof MediaCard, 'sessions'>
  onMediaAction: Props<typeof MediaCard, 'onAction'>
  onFocusMedia: Props<typeof MediaCard, 'onFocus'>
  onDecide: Props<typeof ClaudeCard, 'onDecide'>
  onAnswer: Props<typeof ClaudeCard, 'onAnswer'>
  onOpen: Props<typeof ClaudeCard, 'onOpen'>
  onAlways: Props<typeof ClaudeCard, 'onAlways'>
  /** próximo evento de hoje (cartão "Hoje" da Agora) */
  nextEvent: CalendarEvent | null
}

export function PanelView(p: PanelViewProps) {
  const { keyOsd, onWheelVolume, tabs, activeTab, pane, setTab, settingsOpen, setSettingsOpen, setCalendarOpen, setAgentsOpen, setMediaOpen, setNotesOpen, notes, notesActions, setTasksOpen, tasks, tasksActions, noticesOpen, setNoticesOpen, noticesRequest, setNoticesRequest, windowsOpen, setWindowsOpen, windowsView, windowThumbs, settingsPage, openSettings, openPart, closePanel, setTyping } = p
  const { workDot, unread, capabilities, active, settings, saveSettings, usageState, clock, now, agenda, agendaActions, notices, sessions, requests, limit, chat, work, queue, appsState, appsPane, setAppsPane, focusRequest, keyboardHint, dockApps, onDockWindow, agentGroups, controls, system, deviceActions, images, accessories, noteRequest, printer, media, nextEvent } = p
  const { agendaBetween, queueTargets, queueActions, queueProject, queueOrigin, launcher, onCommand, onNeedDevice, onFocusSession, onMediaAction, onFocusMedia, onDecide, onAnswer, onOpen, onAlways } = p
  // Modo de edição da aba Controle (lápis do cabeçalho): só no PC e só com a aba Controle à vista; trocar de aba ou abrir Ajustes, Avisos ou Janelas sai dele
  const remote = useRemote()
  const silent = useQuietState().reasons.length > 0 // o sino vira BellOff com qualquer motivo de silêncio (jogo, chamada, manual, foco)
  const [controlEditing, setControlEditing] = useState(false)
  const onControlTab = activeTab === 'device' && !settingsOpen && !noticesOpen && !windowsOpen
  if (controlEditing && (!onControlTab || remote)) setControlEditing(false)
  const saveControl = (next: ControlLayout) => saveSettings({ ...settings, control: compactLayout(next) })
  // Movimento da troca de tela: só a entrada (animar a saída deixaria duas telas montadas e as vigias dos hosts ligariam e desligariam fora de ordem).
  // O lado vem do índice da aba nova contra o da antiga; telas que não são abas (Avisos, Ajustes, Agenda...) só mudam a opacidade
  const level = useMotionLevel()
  const [seen, setSeen] = useState<{ pane: PanelPane; dir: -1 | 0 | 1 | null }>({ pane, dir: null })
  if (seen.pane !== pane) {
    const from = tabs.findIndex((t) => t.id === seen.pane)
    const to = tabs.findIndex((t) => t.id === pane)
    setSeen({ pane, dir: from >= 0 && to >= 0 ? (to > from ? 1 : -1) : 0 })
  }
  const paneMotion = seen.dir === null ? { initial: false as const, animate: { opacity: 1 } } : paneIn[level](seen.dir)
  const renderPane = () => {
    switch (pane) {
      case 'windows':
        return <WindowsView view={windowsView} thumbs={windowThumbs} onDone={closePanel} onBack={() => setWindowsOpen(false)} onTyping={setTyping} focusRequest={focusRequest} />
      case 'notices':
        return <NoticesView key={noticesRequest?.key ?? 0} notices={notices} now={clock} onJoinCall={agendaActions.joinCall} onOpenNews={() => { wantNewsList(); openPart({ settings: 'about' }) }} onBack={() => setNoticesOpen(false)} windows={can(capabilities, 'notifList')} request={noticesRequest} onClosePanel={closePanel} />
      case 'settings':
        return <SettingsView key={settingsPage.key} settings={settings} onChange={saveSettings} initialPage={settingsPage.page} onPage={p.onSettingsPage} usage={usageState} onTyping={setTyping} />
      case 'chat':
        return <ChatTab agenda={agenda} between={agendaBetween} agendaOn={active.agenda} notices={notices} sessions={sessions} usage={active.usage ? claudeUsage(usageState.sources) : null} now={clock} onTyping={setTyping} chat={chat} />
      case 'work':
        return <WorkTab work={work} />
      case 'queue':
        return <QueueTab items={queue} targets={queueTargets} actions={queueActions} project={queueProject} origin={queueOrigin} autoSend={settings.autoQueue} onTyping={setTyping} />
      case 'apps':
        return <AppsTab state={appsState} onTyping={setTyping} onDone={closePanel} docked={p.docked} pane={appsPane} onPane={setAppsPane} onNote={() => openPart('device')} focusRequest={focusRequest} keyboardHint={keyboardHint} dockApps={dockApps} onDockWindow={onDockWindow} launcher={launcher} onCommand={onCommand} onNeedDevice={onNeedDevice} quickNote={can(capabilities, 'notes') ? notesActions.quickSave : undefined} quickTask={can(capabilities, 'tasks') ? tasksActions.quickAdd : undefined} quickHabit={can(capabilities, 'tasks') ? tasksActions.quickAddHabit : undefined} />
      case 'device':
        return <NoteTab controls={controls} system={system} actions={deviceActions} images={images} accessories={accessories} onTyping={setTyping} request={noteRequest} printer={printer} onContentHeight={p.onContentHeight} layout={settings.control} editing={controlEditing} onExitEditing={() => setControlEditing(false)} onLayoutChange={saveControl} buttonApps={settings.buttonApps} onButtonAppsChange={(buttonApps) => saveSettings({ ...settings, buttonApps })} />
      case 'calendar':
        return <CalendarView agenda={agenda} between={agendaBetween} actions={agendaActions} onBack={() => setCalendarOpen(false)} onTyping={setTyping} />
      case 'agents':
        return <AgentsView groups={agentGroups} requests={requests} sessions={sessions} now={now} onFocus={onFocusSession} onBack={() => setAgentsOpen(false)} />
      case 'media':
        return <MediaView sessions={media} images={images} now={now} onAction={onMediaAction} onFocus={onFocusMedia} onBack={() => setMediaOpen(false)} />
      case 'notes':
        return <NotesView notes={notes} actions={notesActions} now={now} onBack={() => setNotesOpen(false)} onTyping={setTyping} />
      case 'tasks':
        return <TasksView tasks={tasks} actions={tasksActions} now={now} focus={{ minutes: settings.focusMinutes, breakMinutes: settings.focusBreak }} onBack={() => setTasksOpen(false)} onTyping={setTyping} />
      default:
        return (
          <div data-pane="now" className="grid min-h-0 flex-1 grid-cols-[1.5fr_1fr] grid-rows-[minmax(0,1fr)] gap-3">
            {active.claude ? (
              <ClaudeCard sessions={sessions} requests={requests} now={now} onDecide={onDecide} onAnswer={onAnswer} onOpen={onOpen} onAlways={onAlways} onTyping={setTyping} onFocus={onFocusSession} limit={limit} agents={agentGroups} onAgents={active.agents ? () => setAgentsOpen(true) : undefined} onOpenSettings={openSettings} />
            ) : (
              <ModuleOffCard module="claude" onOpenSettings={() => openSettings('modules')} />
            )}
            <div className="flex min-h-0 min-w-0 flex-col gap-3">
              <div className="grid min-h-0 flex-1">
                {active.media ? (
                  <MediaCard sessions={media} images={images} now={now} onAction={onMediaAction} onFocus={onFocusMedia} onExpand={() => setMediaOpen(true)} />
                ) : (
                  <ModuleOffCard module="media" onOpenSettings={() => openSettings('modules')} />
                )}
              </div>
              <TodayCard
                now={clock}
                next={active.agenda ? nextEvent : null}
                agendaOn={active.agenda}
                usage={active.usage ? usageState.sources : null}
                agents={active.agents ? agentsSummary(agentGroups) : null}
                onAgenda={() => (active.agenda ? setCalendarOpen(true) : openSettings('modules'))}
                onUsage={() => openSettings('usage')}
                onAgents={active.agents ? () => setAgentsOpen(true) : undefined}
                notes={can(capabilities, 'notes') ? { count: notes.count, onOpen: () => setNotesOpen(true) } : undefined}
                tasks={can(capabilities, 'tasks') && tasks.loaded ? { ...listCount(tasks.tasks, tasks.habits, dayKey(now)), next: nextTaskLabel(tasks.tasks, dayKey(now), now), onOpen: () => setTasksOpen(true) } : undefined}
              />
            </div>
          </div>
        )
    }
  }
  return (
    <div
      data-part="panel-root"
      className="relative flex h-full flex-col px-5 pt-3 pb-4"
      onWheel={onWheelVolume && ((event) => {
        if (inPanelHeader(event.clientY, event.currentTarget.getBoundingClientRect().top)) onWheelVolume(event)
      })}
    >
      {keyOsd && <KeyOsd info={keyOsd} overlay />}
      <header className="mb-3 flex items-center justify-between">
        <PanelTabsBar
          tabs={tabs}
          activeTab={activeTab}
          covered={settingsOpen || noticesOpen || windowsOpen}
          onPick={(id) => {
            setTab(id)
            setSettingsOpen(false)
            setCalendarOpen(false)
            setAgentsOpen(false)
            setMediaOpen(false)
            setNotesOpen(false)
            setTasksOpen(false)
            setNoticesOpen(false)
            setWindowsOpen(false)
          }}
          queueCount={queue.length}
          workDot={workDot}
          chatUnread={Boolean(chat.unread)}
        />
        <span className="flex-1" />
        {!remote && <DesktopSwitcher />}
        <ScreenViewStop />
        {controlEditing ? (
          <EditHint layout={settings.control} onReset={() => saveControl(DEFAULT_CONTROL_LAYOUT)} />
        ) : (
          active.usage && settings.closed.usage && <UsageChip variant="header" sources={usageState.sources} onClick={() => openSettings('usage')} />
        )}
        {onControlTab && !remote && (
          <button
            type="button"
            data-part="control-edit"
            title={controlEditing ? 'Concluir' : 'Editar a aba Controle'}
            aria-label={controlEditing ? 'Concluir a edição da aba Controle' : 'Editar a aba Controle'}
            aria-pressed={controlEditing}
            onClick={() => setControlEditing((v) => !v)}
            className={`mr-1 grid size-7 place-items-center rounded-full transition hover:bg-white/10 hover:text-white ${controlEditing ? 'bg-white/[0.14] text-white' : 'text-white/50'}`}
          >
            <Pencil size={14} />
          </button>
        )}
        <button
          type="button"
          title={silent ? 'Avisos (em silêncio)' : 'Avisos'}
          onClick={() => {
            setSettingsOpen(false)
            setWindowsOpen(false)
            setNoticesRequest(null)
            setNoticesOpen((v) => !v)
          }}
          className={`relative mr-1 grid size-7 place-items-center rounded-full transition hover:bg-white/10 hover:text-white ${noticesOpen ? 'bg-white/[0.14] text-white' : 'text-white/50'}`}
        >
          {silent ? <BellOff size={14.5} /> : <Bell size={14.5} />}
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
        <PanelPower capabilities={capabilities} onPicked={closePanel} />
      </header>
      <motion.div key={pane} data-panel-pane={pane} className="flex min-h-0 flex-1 flex-col" {...paneMotion}>
        {renderPane()}
      </motion.div>
    </div>
  )
}
