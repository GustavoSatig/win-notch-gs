import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppWindow, CornerDownLeft, Pin, PinOff, Search, X } from 'lucide-react'
import { activeElementAny } from '../lib/surface-docs'
import { useKeyboardSender } from '../hooks/use-surface-window'
import { WindowsMenu } from './windows-menu'
import { TrayGrid } from './tray-grid'
import { DockPeek } from './dock-peek'
import { appsBody, searchApps, type StartApp } from '../lib/apps'
import { calculate } from '../lib/calc'
import { copyText, parseLauncherQuery, searchCommands, suggestCommands, type CommandResult, type LauncherCommandId, type LauncherContext } from '../lib/launcher'
import { CalcRow, CommandRow, FocusRow, HabitRow, LauncherSection, NoteRow, ReminderRow, TaskRow } from './launcher-results'
import { failureText, newNoteId, noteArgs, noteRowText } from '../lib/notes'
import type { NotesActions } from '../hooks/use-notes'
import { habitArgs, habitFailureText, habitRowText } from '../lib/habits'
import { newTaskId, taskArgs, taskFailureText, taskRowText } from '../lib/tasks'
import type { TasksActions } from '../hooks/use-tasks'
import { parseReminder, parseTimer, reminderArgs, REMINDERS_MAX, timerArgs } from '../lib/reminders'
import { BREAK_RANGE, FOCUS_RANGE, focusArgs, parseFocus } from '../lib/focus-cycle'
import { startFocus, stopFocus } from '../lib/focus-store'
import { clockNow, createFromText } from '../lib/reminders-store'
import { FileRow, FileStatus, FilesSuggestRow } from './file-results'
import { useFileSearch } from '../hooks/use-file-search'
import { FILE_SEARCH_MIN_CHARS, fileSearchChars, opensAsReveal, type FileItem } from '../lib/file-search'
import { DOCK_MENU_W, PEEK_LEAVE_MS, PEEK_OPEN_MS, PEEK_SWITCH_MS, appsPeekPlace, dockIndicator, peekListFit, type DockApp, type DockThumbSlot, type DockWindowAction } from '../lib/dock'
import type { AppsState } from '../hooks/use-apps'
import { useTray } from '../hooks/use-tray'
import { useCan } from '../hooks/use-capabilities'
import { useRemote } from '../hooks/use-remote'
import { NO_USAGE, loadHistory, recordLaunch, saveHistory, toUsage, type LaunchEntry } from '../lib/launch-history'

interface AppsTabProps {
  state: AppsState
  /** digitando: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
  /** abriu um app ou trouxe uma janela: fecha o painel */
  onDone: () => void
  /** Modo Dock: o dock já mostra fixados e janelas, então a aba só tem a busca e a Bandeja (`pane` e `onPane` não valem) */
  docked?: boolean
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
  /** o que decide quais comandos (">") existem agora: capacidades, módulos, Modo Jogo, modo do notch, energia, som */
  launcher: LauncherContext
  /** executou um comando do launcher (o notch faz o que já fazia pelos botões e decide se fecha o painel) */
  onCommand: (id: LauncherCommandId) => void
  /** a busca tem texto: o notch lê os controles (modo de energia, mudo) para os comandos valerem; sem texto, não lê */
  onNeedDevice: (on: boolean) => void
  /** "> nota texto" + Enter: grava a nota (lib/notes-store.ts); ausente = sem a capacidade `notes`, e a linha não existe */
  quickNote?: NotesActions['quickSave']
  /** "> tarefa texto" + Enter: põe a tarefa na lista de hoje (lib/tasks-store.ts); ausente = sem a capacidade `tasks`, e a linha não existe */
  quickTask?: TasksActions['quickAdd']
  /** "> habito texto" + Enter: põe o hábito (todo dia) na lista de hoje; ausente = sem a capacidade `tasks`, e a linha não existe */
  quickHabit?: TasksActions['quickAddHabit']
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

/** Uma linha da lista da busca: app, conta ("="), comando do notch (">"), arquivo ("/") ou a sugestão "Procurar nos arquivos" (última linha da busca sem prefixo) */
type Row = { kind: 'app'; app: StartApp } | { kind: 'calc' } | { kind: 'command'; command: CommandResult } | { kind: 'file'; file: FileItem } | { kind: 'files-suggest' } | { kind: 'reminder' } | { kind: 'focus' } | { kind: 'note' } | { kind: 'task' } | { kind: 'habit' }

const COPIED_MS = 1000 // quanto tempo o "Copiado" fica na linha da conta

// Copia um texto e deixa o resultado ("ok" ou "fail") à mostra por 1 s
function useCopyFlash() {
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = useCallback(async (text: string) => {
    const ok = await copyText(text)
    window.clearTimeout(timer.current)
    setCopied(ok ? 'ok' : 'fail')
    timer.current = window.setTimeout(() => setCopied(null), COPIED_MS)
  }, [])
  const resetCopied = useCallback(() => setCopied(null), [])
  return { copied, copy, resetCopied }
}

// Aba Apps: busca (launcher) nos apps do Menu Iniciar (Enter abre), "= conta" e "> comando do notch", mais fixados e janelas abertas
// (clique traz para frente). Parar o mouse num fixado com janelas abre a prévia delas (a mesma do dock) ao lado da coluna
export function AppsTab({ state, onTyping, onDone, docked = false, pane = 'windows', onPane, onNote, focusRequest, keyboardHint, dockApps, onDockWindow, launcher, onCommand, onNeedDevice, quickNote, quickTask, quickHabit }: AppsTabProps) {
  const { apps, pinned, windows, icons, actions } = state
  const canDock = useCan('dock') // sem o dock não há janelas por app: sem prévia
  const canTaskbar = useCan('taskbar') // o menu Windows usa os atalhos da barra do Windows
  const canTray = useCan('tray') // sem a bandeja a aba Bandeja não existe
  const canFiles = useCan('fileSearch') // sem o índice do Windows (Linux) a "/" é texto comum da busca de apps
  const paneShown = canTray ? pane : 'windows'
  const remote = useRemote() // celular: o histórico de aberturas é do PC (nem lê nem grava; a busca fica só pelo texto)
  const [history, setHistory] = useState<LaunchEntry[]>(() => (remote ? [] : loadHistory()))
  const usage = useMemo(() => (remote ? NO_USAGE : toUsage(history)), [remote, history])
  const [query, setQuery] = useState('')
  const [typedAt, setTypedAt] = useState(clockNow) // a hora da última tecla: a linha do lembrete conta a partir dela (o render não lê o relógio)
  const [reminderNote, setReminderNote] = useState<string | null>(null)
  // "> nota texto": o id nasce na primeira tentativa e só muda depois de guardar (ou com o texto apagado), para repetir o Enter não duplicar a nota
  const [noteId, setNoteId] = useState<string | null>(null)
  const [noteSaving, setNoteSaving] = useState(false)
  const [noteProblem, setNoteProblem] = useState<string | null>(null)
  const [cancelNote, setCancelNote] = useState<(() => void) | null>(null) // sair da aba com a gravação no ar: o resultado dela não fecha o painel de novo
  useEffect(() => () => cancelNote?.(), [cancelNote])
  // "> tarefa texto": o mesmo molde da nota (o id só muda depois de guardar, para repetir o Enter não duplicar a tarefa)
  const [taskId, setTaskId] = useState<string | null>(null)
  const [taskSaving, setTaskSaving] = useState(false)
  const [taskProblem, setTaskProblem] = useState<string | null>(null)
  const [cancelTask, setCancelTask] = useState<(() => void) | null>(null)
  useEffect(() => () => cancelTask?.(), [cancelTask])
  // "> habito texto": o mesmo molde da tarefa
  const [habitId, setHabitId] = useState<string | null>(null)
  const [habitSaving, setHabitSaving] = useState(false)
  const [habitProblem, setHabitProblem] = useState<string | null>(null)
  const [cancelHabit, setCancelHabit] = useState<(() => void) | null>(null)
  useEffect(() => () => cancelHabit?.(), [cancelHabit])
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const followActive = useRef(false) // a escolha mudou pelas setas: a lista rola até a linha (pelo mouse, não)
  const keyboardOn = useRef(false)
  const sendKeyboard = useKeyboardSender()
  const offTimer = useRef<number | undefined>(undefined)
  const { copied, copy, resetCopied } = useCopyFlash()

  // Prefixo: sem = apps (e até 3 comandos depois), "=" = conta, ">" = todos os comandos, "/" = arquivos. O texto digitado fica aqui: só o comando escolhido sai (e, depois da "/", a busca de arquivos)
  const parsed = useMemo(() => parseLauncherQuery(query, { files: canFiles }), [query, canFiles])
  const results = useMemo(() => (parsed.kind === 'apps' ? searchApps(apps, query, usage) : []), [apps, query, usage, parsed.kind])
  const calc = useMemo(() => (parsed.kind === 'calc' ? calculate(parsed.text) : null), [parsed])
  // "> lembrar 15m revisar o PR": a linha do lembrete toma o lugar da lista de comandos (no celular não: o lembrete é do PC)
  const reminderText = useMemo(() => (!remote && parsed.kind === 'commands' ? reminderArgs(parsed.text) : null), [remote, parsed])
  // "> timer 10m macarrão" usa a mesma linha: um timer é um lembrete com contagem
  const timerText = useMemo(() => (!remote && parsed.kind === 'commands' ? timerArgs(parsed.text) : null), [remote, parsed])
  const reminder = useMemo(() => (reminderText !== null ? parseReminder(reminderText, typedAt) : timerText !== null ? parseTimer(timerText, typedAt) : null), [reminderText, timerText, typedAt])
  // "> foco", "> foco 50/10" e "> foco parar"
  const focus = useMemo(() => {
    const text = !remote && parsed.kind === 'commands' ? focusArgs(parsed.text) : null
    return text === null ? null : parseFocus(text, launcher.focus ?? { minutes: FOCUS_RANGE.standard, breakMinutes: BREAK_RANGE.standard }, launcher.focus?.running === true)
  }, [remote, parsed, launcher.focus])
  // "> nota comprar pão": a linha da nota toma o lugar da lista de comandos (no celular não: as notas são do PC)
  const noteText = useMemo(() => (quickNote && !remote && parsed.kind === 'commands' ? noteArgs(parsed.text) : null), [quickNote, remote, parsed])
  const note = useMemo(() => (noteText === null ? null : noteRowText(noteText)), [noteText])
  // "> tarefa comprar pão" (ou "> hoje comprar pão"): sem texto depois, os comandos continuam na lista (inclusive o Gerenciador de tarefas)
  const taskText = useMemo(() => (quickTask && !remote && parsed.kind === 'commands' ? taskArgs(parsed.text) : null), [quickTask, remote, parsed])
  const task = useMemo(() => (taskText === null ? null : taskRowText(taskText, typedAt)), [taskText, typedAt]) // a hora que já passou conta a partir da última tecla
  // "> habito beber água" (ou "> hábito"): sem texto depois, os comandos continuam na lista
  const habitText = useMemo(() => (quickHabit && !remote && parsed.kind === 'commands' ? habitArgs(parsed.text) : null), [quickHabit, remote, parsed])
  const habit = useMemo(() => (habitText === null ? null : habitRowText(habitText)), [habitText])
  const typedRow = reminder !== null || focus !== null || note !== null || task !== null || habit !== null // o que foi digitado já é a linha: sem a lista de comandos
  const commands = useMemo(
    () => (typedRow ? [] : parsed.kind === 'commands' ? searchCommands(launcher, parsed.text) : parsed.kind === 'apps' ? suggestCommands(launcher, parsed.text) : []),
    [launcher, parsed, typedRow],
  )
  const files = useFileSearch(parsed.kind === 'files', parsed.text)
  // Sem prefixo e com 2+ letras, a última linha oferece procurar nos arquivos (Enter troca o campo para "/texto"; o texto só vai ao host depois disso)
  const suggestFiles = canFiles && parsed.kind === 'apps' && fileSearchChars(parsed.text) >= FILE_SEARCH_MIN_CHARS
  const emptyText =
    parsed.kind === 'commands' ? (commands.length === 0 && !typedRow ? 'Nenhum comando com esse nome.' : null) : parsed.kind === 'apps' && apps.length === 0 ? 'Lendo a lista de apps…' : parsed.kind === 'apps' && results.length === 0 && commands.length === 0 ? 'Nenhum app com esse nome.' : null
  // A lista inteira, na ordem da tela: setas e Enter andam por ela toda
  const rows = useMemo<Row[]>(
    () => [
      ...results.map((app): Row => ({ kind: 'app', app })),
      ...(calc ? [{ kind: 'calc' } as const] : []),
      ...(reminder ? [{ kind: 'reminder' } as const] : []),
      ...(focus ? [{ kind: 'focus' } as const] : []),
      ...(note ? [{ kind: 'note' } as const] : []),
      ...(task ? [{ kind: 'task' } as const] : []),
      ...(habit ? [{ kind: 'habit' } as const] : []),
      ...commands.map((command): Row => ({ kind: 'command', command })),
      ...(suggestFiles ? [{ kind: 'files-suggest' } as const] : []),
      ...(parsed.kind === 'files' ? files.items.map((file): Row => ({ kind: 'file', file })) : []),
    ],
    [results, calc, reminder, focus, note, task, habit, commands, suggestFiles, parsed.kind, files.items],
  )
  const activeIndex = Math.min(active, rows.length - 1) // a lista pode encolher quando os controles chegam
  const pinnedIds = useMemo(() => new Set(pinned.map((p) => p.id)), [pinned])
  const searching = query.trim().length > 0
  const body = appsBody({ docked, searching, canTray })
  // Os comandos de energia e som dependem dos controles do host: ele só os lê com a aba Note... ou com algo digitado aqui
  useEffect(() => {
    onNeedDevice(searching)
    return () => onNeedDevice(false)
  }, [onNeedDevice, searching])
  // Setas: a linha escolhida (com o título da parte, se for a primeira) fica à vista; a lista é curta e os comandos vêm depois dos apps
  useEffect(() => {
    if (!followActive.current) return
    followActive.current = false
    listRef.current?.querySelector(`[data-row="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])
  // O host só lê a bandeja enquanto a lista está à mostra (no Dock, a Bandeja sem busca; no Notch, a parte Bandeja sem busca)
  const tray = useTray(body === 'dockTray' || (body === 'notch' && paneShown === 'tray') ? 'full' : 'off')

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

  // Lê as janelas só com a aba aberta (no Dock a aba não mostra janelas: o host não lê à toa)
  useEffect(() => {
    if (docked) return
    actions.watch(true)
    return () => actions.watch(false)
  }, [actions, docked])

  // Ícones do que está na tela (no Dock sem busca só há a Bandeja, que pede os próprios ícones)
  useEffect(() => {
    actions.icons(searching ? results.map((r) => r.icon) : docked ? [] : [...pinned.map((p) => p.icon), ...windows.map((w) => w.icon), ...dockApps.filter((a) => a.pinId).map((a) => a.icon)])
  }, [actions, searching, docked, results, pinned, windows, dockApps])

  // Teclado do notch: liga ao focar a busca; desliga só se o foco não voltar logo (ativar a janela tira e devolve o foco)
  const keyboardOnFocus = () => {
    window.clearTimeout(offTimer.current)
    if (keyboardOn.current) return
    keyboardOn.current = true
    onTyping(true)
    sendKeyboard(true)
  }
  const keyboardOnBlur = () => {
    window.clearTimeout(offTimer.current)
    offTimer.current = window.setTimeout(() => {
      if (activeElementAny() === inputRef.current) return
      keyboardOn.current = false
      onTyping(false)
      sendKeyboard(false)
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
        sendKeyboard(false)
      }
    },
    [onTyping, sendKeyboard],
  )

  const launch = (app: StartApp) => {
    actions.launch(app.id)
    if (!remote) {
      // conta uma abertura (só o AppID); a ordem da busca muda na próxima vez, o campo já foi limpo
      const next = recordLaunch(history, app.id, Date.now())
      setHistory(next)
      saveHistory(next)
    }
    setQuery('')
    onDone()
  }
  const focusWindow = (id: string) => {
    actions.focus(id)
    onDone()
  }
  // Texto novo na busca (a hora da tecla serve à linha do lembrete)
  const typeQuery = (value: string) => {
    setQuery(value)
    setTypedAt(clockNow())
    setReminderNote(null)
    setNoteProblem(null)
    setTaskProblem(null)
    setHabitProblem(null)
    const next = parseLauncherQuery(value, { files: canFiles })
    if (!(next.kind === 'commands' && noteArgs(next.text))) setNoteId(null) // sem texto de nota: a próxima começa com id novo
    if (!(next.kind === 'commands' && taskArgs(next.text))) setTaskId(null) // idem para a tarefa
    if (!(next.kind === 'commands' && habitArgs(next.text))) setHabitId(null) // e para o hábito
  }
  // Comando: o notch executa e decide se fecha o painel (os que abrem outra parte do notch não podem fechar nada)
  const runCommand = (command: CommandResult) => {
    const start = ({ 'reminder.new': '>lembrar ', 'timer.new': '>timer ', 'focus.new': '>foco ', 'note.new': '>nota ', 'task.new': '>tarefa ', 'habit.new': '>habito ' } as Partial<Record<LauncherCommandId, string>>)[command.id]
    if (start) {
      typeQuery(start) // só começa a frase: quem digita termina com o quando e o quê
      setActive(0)
      return
    }
    setQuery('')
    onCommand(command.id)
  }
  // Arquivo: abre (ou mostra na pasta) e fecha o painel; com a lista esmaecida (texto novo ainda sem resposta) nada abre
  const openFile = (file: FileItem, action: 'open' | 'reveal') => {
    if (files.stale) return
    if (action === 'open' && !opensAsReveal(file.name)) files.open(file.id)
    else files.reveal(file.id) // programa ou script: nunca abre (o host também confere)
    setQuery('')
    onDone()
  }
  // Cria o lembrete ou o timer (a conta é refeita com a hora de agora) e fecha o painel; lista cheia: avisa na própria linha
  const createReminder = () => {
    const text = reminderText ?? timerText
    if (text === null) return
    const made = createFromText(text, reminderText === null ? 'timer' : 'reminder')
    if (!made.ok) {
      if (made.full) setReminderNote(`Já são ${REMINDERS_MAX}: cancele algum nos Avisos`)
      return
    }
    setQuery('')
    onDone()
  }
  // Guarda a nota: com sucesso limpa a busca e fecha o painel; com falha (ou sem resposta em 2 s) o texto fica no campo e a linha diz o motivo. Enter de novo usa o mesmo id
  const createNote = () => {
    if (!quickNote || !noteText || noteSaving) return
    const id = noteId ?? newNoteId()
    setNoteId(id)
    setNoteSaving(true)
    setNoteProblem(null)
    const cancel = quickNote(id, noteText, (result) => {
      setNoteSaving(false)
      if (result.ok) {
        setNoteId(null)
        setQuery('')
        onDone()
      } else setNoteProblem(failureText(result.reason))
    })
    setCancelNote(() => cancel)
  }
  // Põe a tarefa na lista de hoje: com sucesso limpa a busca e fecha o painel; com falha (ou sem resposta em 2 s) o texto fica no campo e a linha diz o motivo. Enter de novo usa o mesmo id
  const createTask = () => {
    if (!quickTask || !task || !task.text || task.needsText || taskSaving) return
    const id = taskId ?? newTaskId()
    setTaskId(id)
    setTaskSaving(true)
    setTaskProblem(null)
    const cancel = quickTask(id, task.text, (result) => {
      setTaskSaving(false)
      if (result.ok) {
        setTaskId(null)
        setQuery('')
        onDone()
      } else setTaskProblem(taskFailureText(result.reason === 'empty' ? '' : result.reason))
    })
    setCancelTask(() => cancel)
  }
  // Põe o hábito (todo dia) na lista: o mesmo molde da tarefa (falha deixa o texto no campo; Enter de novo usa o mesmo id)
  const createHabit = () => {
    if (!quickHabit || !habit || !habit.text || habitSaving) return
    const id = habitId ?? newTaskId()
    setHabitId(id)
    setHabitSaving(true)
    setHabitProblem(null)
    const cancel = quickHabit(id, habit.text, (result) => {
      setHabitSaving(false)
      if (result.ok) {
        setHabitId(null)
        setQuery('')
        onDone()
      } else setHabitProblem(habitFailureText(result.reason === 'empty' ? '' : result.reason))
    })
    setCancelHabit(() => cancel)
  }
  // Começa ou para o foco e fecha o painel
  const runFocus = () => {
    if (!focus?.ok) return
    if (focus.action === 'stop') stopFocus()
    else startFocus(focus.minutes, focus.breakMinutes)
    setQuery('')
    onDone()
  }
  // Enter e clique numa linha da lista
  const run = (row: Row | undefined) => {
    if (!row) return
    if (row.kind === 'app') launch(row.app)
    else if (row.kind === 'command') runCommand(row.command)
    else if (row.kind === 'reminder') createReminder()
    else if (row.kind === 'focus') runFocus()
    else if (row.kind === 'note') createNote()
    else if (row.kind === 'task') createTask()
    else if (row.kind === 'habit') createHabit()
    else if (row.kind === 'file') openFile(row.file, 'open')
    else if (row.kind === 'files-suggest') {
      setQuery('/' + parsed.text.trim()) // o texto passa a ir ao host (busca de arquivos), por escolha de quem digitou
      setActive(0)
    } else if (calc?.ok) void copy(calc.text) // conta: copia o resultado e mostra "Copiado" (o painel fica aberto; Esc fecha)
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
              typeQuery(event.target.value)
              setActive(0)
              resetCopied()
              closePeek()
            }}
            onFocus={keyboardOnFocus}
            onBlur={keyboardOnBlur}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                if (rows.length) {
                  followActive.current = true
                  setActive((activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length)
                }
              } else if (event.key === 'Enter' && rows[activeIndex]) {
                event.preventDefault()
                const row = rows[activeIndex]
                if (row.kind === 'file' && (event.ctrlKey || event.metaKey)) openFile(row.file, 'reveal') // Ctrl+Enter: mostrar na pasta
                else run(row)
              } else if (event.key === 'Escape' && query) {
                event.stopPropagation() // Esc com texto limpa a busca; sem texto, fecha o notch
                setQuery('')
              }
            }}
            placeholder={canFiles ? 'Buscar app, = conta, > comando, / arquivo' : 'Buscar app, = conta, > comando'}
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
      {keyboardHint && <p className="-mt-1 shrink-0 px-3 text-[11px] text-white/40">Enter abre · ↑↓ escolhe · Esc fecha · = conta · &gt; comandos{canFiles ? ' · / arquivos' : ''} · Ctrl+Esc abre o Iniciar do Windows</p>}

      {body === 'results' ? (
        <section className="card flex min-h-0 flex-1 flex-col py-2">
          <div ref={listRef} className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
            {emptyText && <p className="px-1.5 py-1 text-[11.5px] text-white/40">{emptyText}</p>}
            {parsed.kind === 'files' && rows.length === 0 && <FileStatus phase={files.phase} />}
            {rows.length > 0 && (
              rows.map((row, i) => {
                const first = rows[i - 1]?.kind !== row.kind // primeira linha da parte: ganha o título
                const hover = () => setActive(i)
                if (row.kind === 'calc' && calc) {
                  return (
                    <div key="calc" data-row={i}>
                      {first && <LauncherSection>Conta</LauncherSection>}
                      <CalcRow result={calc} copied={copied} active={i === activeIndex} onHover={hover} onRun={() => run(row)} />
                    </div>
                  )
                }
                if (row.kind === 'reminder' && reminder) {
                  return (
                    <div key="reminder" data-row={i}>
                      {first && <LauncherSection>{timerText === null ? 'Lembrete' : 'Timer'}</LauncherSection>}
                      <ReminderRow timer={timerText !== null} result={reminder} now={typedAt} note={reminderNote} active={i === activeIndex} onHover={hover} onRun={() => run(row)} />
                    </div>
                  )
                }
                if (row.kind === 'focus' && focus) {
                  return (
                    <div key="focus" data-row={i}>
                      {first && <LauncherSection>Foco</LauncherSection>}
                      <FocusRow result={focus} now={typedAt} active={i === activeIndex} onHover={hover} onRun={() => run(row)} />
                    </div>
                  )
                }
                if (row.kind === 'note' && note) {
                  return (
                    <div key="note" data-row={i}>
                      {first && <LauncherSection>Nota</LauncherSection>}
                      <NoteRow text={note.kind === 'note' ? note.text : null} saving={noteSaving} problem={noteProblem ?? (note.kind === 'note' && note.tooLong ? failureText('long') : null)} active={i === activeIndex} onHover={hover} onRun={() => run(row)} />
                    </div>
                  )
                }
                if (row.kind === 'task' && task) {
                  return (
                    <div key="task" data-row={i}>
                      {first && <LauncherSection>Tarefa</LauncherSection>}
                      <TaskRow body={task.body} time={task.time} passed={task.passed} needsText={task.needsText} saving={taskSaving} problem={taskProblem ?? (task.tooLong ? taskFailureText('long') : null)} active={i === activeIndex} onHover={hover} onRun={() => run(row)} />
                    </div>
                  )
                }
                if (row.kind === 'habit' && habit) {
                  return (
                    <div key="habit" data-row={i}>
                      {first && <LauncherSection>Hábito</LauncherSection>}
                      <HabitRow text={habit.text} saving={habitSaving} problem={habitProblem ?? (habit.tooLong ? habitFailureText('long') : null)} active={i === activeIndex} onHover={hover} onRun={() => run(row)} />
                    </div>
                  )
                }
                if (row.kind === 'command') {
                  return (
                    <div key={'cmd:' + row.command.id} data-row={i}>
                      {first && <LauncherSection>Comandos do notch</LauncherSection>}
                      <CommandRow command={row.command} muted={launcher.muted} micMuted={launcher.micMuted} active={i === activeIndex} onHover={hover} onRun={() => run(row)} />
                    </div>
                  )
                }
                if (row.kind === 'files-suggest') {
                  return (
                    <div key="files-suggest" data-row={i}>
                      <FilesSuggestRow text={parsed.text.trim()} active={i === activeIndex} onHover={hover} onRun={() => run(row)} />
                    </div>
                  )
                }
                if (row.kind === 'file') {
                  return (
                    <div key={row.file.id} data-row={i}>
                      {first && <LauncherSection>Arquivos</LauncherSection>}
                      <FileRow file={row.file} now={files.at} active={i === activeIndex} stale={files.stale} onHover={hover} onOpen={() => openFile(row.file, 'open')} onReveal={() => openFile(row.file, 'reveal')} />
                    </div>
                  )
                }
                if (row.kind !== 'app') return null
                const app = row.app
                const isPinned = pinnedIds.has(app.id)
                return (
                  <div key={app.id} data-row={i}>
                    {first && commands.length > 0 && <LauncherSection>Apps</LauncherSection>}
                    <div onMouseEnter={hover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${i === activeIndex ? 'bg-white/[0.09]' : ''}`}>
                      <button type="button" onClick={() => launch(app)} title={`Abrir ${app.name}`} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left">
                        <AppIcon src={icons.get(app.icon)} name={app.name} size={22} />
                        <span className="truncate text-[12.5px] font-medium text-white/90">{app.name}</span>
                        {i === activeIndex && <CornerDownLeft size={12} className="ml-auto shrink-0 text-white/35" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => actions.pin(app.id, !isPinned)}
                        title={docked ? (isPinned ? 'Tirar do dock' : 'Fixar no dock') : isPinned ? 'Desafixar' : 'Fixar na aba Apps'}
                        className={`grid size-6 shrink-0 place-items-center rounded-full transition hover:bg-white/10 ${isPinned ? 'text-sky-300' : 'text-white/35 hover:text-white'}`}
                      >
                        {isPinned ? <PinOff size={12.5} /> : <Pin size={12.5} />}
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </section>
      ) : body === 'dockTray' ? (
        // Modo Dock: o dock já tem fixados e janelas abertas; aqui só a Bandeja, em largura inteira
        <section className="card flex min-h-0 min-w-0 flex-1 flex-col py-3">
          <div className="mb-1 flex shrink-0 items-baseline gap-1.5 px-1.5">
            <p className="text-[11.5px] font-semibold text-white/60">Bandeja</p>
            {tray.items && tray.items.length > 0 && <span className="text-[11.5px] font-normal text-white/40 tabular-nums">{tray.items.length}</span>}
          </div>
          {tray.items && tray.items.length > 0 ? (
            <TrayGrid items={tray.items} icons={icons} actions={tray.actions} closing={tray.closing} onNote={onNote ?? onDone} onDone={onDone} />
          ) : (
            <p className="px-1 text-[11px] text-white/35">{tray.items ? 'Nenhum app com ícone na bandeja.' : 'Lendo a bandeja…'}</p>
          )}
        </section>
      ) : body === 'dockHint' ? (
        <section className="card flex min-h-0 min-w-0 flex-1 flex-col py-3">
          <p className="px-1 text-[11px] leading-snug text-white/35">Busque um app acima. Os fixados e as janelas abertas ficam no dock.</p>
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
                <TrayGrid items={tray.items} icons={icons} actions={tray.actions} closing={tray.closing} onNote={onNote ?? onDone} onDone={onDone} />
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
