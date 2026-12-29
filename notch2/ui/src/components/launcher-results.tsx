import { Activity, AlarmClock, Bell, BellOff, CalendarDays, Calculator, CornerDownLeft, Cpu, Gamepad2, Gauge, Hourglass, Layers, LayoutPanelTop, Leaf, ListOrdered, ListTodo, Lock, LogOut, Mic, MicOff, Moon, PanelBottom, PanelTop, PenLine, Power, Printer, Repeat, RotateCw, Scale, Scissors, SlidersHorizontal, Snowflake, StickyNote, Timer, Volume2, VolumeX, Workflow, Wrench, X, type LucideIcon } from 'lucide-react'
import type { CalcResult } from '../lib/calc'
import type { ParsedReminder } from '../lib/reminders'
import { previewLabel } from '../lib/reminders'
import { focusPreview, type ParsedFocus } from '../lib/focus-cycle'
import type { CommandResult, FixedCommandId, LauncherCommandId } from '../lib/launcher'

// Peças da lista do launcher (aba Apps): título de seção, linha da conta e linha de comando. Quem decide a lista e o que Enter faz é o apps-tab.tsx.

const COMMAND_ICONS: Record<FixedCommandId, LucideIcon> = {
  'game.toggle': Gamepad2,
  'layout.dock': PanelBottom,
  'layout.notch': PanelTop,
  'layout.both': LayoutPanelTop,
  'profiles.open': Layers,
  'notch.reopen': RotateCw,
  'printer.open': Printer,
  'queue.open': ListOrdered,
  'agents.open': Workflow,
  'calendar.open': CalendarDays,
  'notes.open': StickyNote,
  'tasks.open': ListTodo,
  'notices.open': Bell,
  'reminder.new': AlarmClock,
  'timer.new': Hourglass,
  'note.new': PenLine,
  'task.new': ListTodo,
  'habit.new': Repeat,
  'focus.new': Timer,
  'quiet.hour': BellOff,
  'quiet.hold': BellOff,
  'quiet.off': Bell,
  'settings.open': SlidersHorizontal,
  'power.efficiency': Leaf,
  'power.balanced': Scale,
  'power.performance': Gauge,
  'avell.office': Cpu,
  'avell.balance': Cpu,
  'avell.turbo': Cpu,
  'windows.lock': Lock,
  'windows.taskmgr': Activity,
  'windows.snip': Scissors,
  'windows.settings': Wrench,
  'sound.mute': Volume2,
  'mic.mute': Mic,
  'system.sleep': Moon,
  'system.hibernate': Snowflake,
  'system.restart': RotateCw,
  'system.shutdown': Power,
  'system.signout': LogOut,
  'notch.quit': X,
}
// Os comandos de fora da tabela (um por perfil) usam o reserva
const iconOf = (id: LauncherCommandId): LucideIcon => (COMMAND_ICONS as Partial<Record<LauncherCommandId, LucideIcon>>)[id] ?? Layers

/** Título pequeno de uma parte da lista ("Apps", "Conta", "Comandos do notch") */
export function LauncherSection({ children }: { children: string }) {
  return <p className="px-1.5 pt-1.5 pb-0.5 text-[11px] font-semibold text-white/50">{children}</p>
}

// Quadradinho do ícone (do tamanho do ícone dos apps, para a lista alinhar)
function Tile({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-[22px] shrink-0 place-items-center rounded-md bg-white/[0.08] text-white/65">
      <Icon size={13} />
    </span>
  )
}

interface RowProps {
  active: boolean
  onHover: () => void
  onRun: () => void
}

/** Uma linha de comando: ícone, rótulo, dica (some se não couber) e o Enter na linha escolhida */
export function CommandRow({ command, muted, micMuted = false, active, onHover, onRun }: RowProps & { command: CommandResult; muted: boolean; micMuted?: boolean }) {
  const icon = command.id === 'sound.mute' && muted ? VolumeX : command.id === 'mic.mute' && micMuted ? MicOff : iconOf(command.id)
  return (
    <div onMouseEnter={onHover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${active ? 'bg-white/[0.09]' : ''}`}>
      <button type="button" onClick={onRun} title={command.hint} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left">
        <Tile icon={icon} />
        <span className="shrink-0 text-[12.5px] font-medium text-white/90">{command.label}</span>
        <span className="min-w-0 truncate text-[11px] text-white/35">{command.hint}</span>
        {active && <CornerDownLeft size={12} className="ml-auto shrink-0 text-white/35" />}
      </button>
    </div>
  )
}

/** Linha da conta: o resultado grande (Enter copia), ou a dica/erro quando ainda não dá. copied: o que aconteceu com o último Enter */
export function CalcRow({ result, copied, active, onHover, onRun }: RowProps & { result: CalcResult; copied: 'ok' | 'fail' | null }) {
  const ok = result.ok
  return (
    <div onMouseEnter={onHover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${active ? 'bg-white/[0.09]' : ''}`}>
      <button type="button" disabled={!ok} onClick={onRun} title={ok ? 'Copiar o resultado' : undefined} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left disabled:cursor-default">
        <Tile icon={Calculator} />
        {result.ok ? (
          <span className="min-w-0 truncate text-[15px] font-semibold text-white tabular-nums">{result.text}</span>
        ) : (
          <span className={`min-w-0 truncate text-[12px] ${result.reason === 'incomplete' ? 'text-white/40' : 'text-amber-200/80'}`}>{result.message}</span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-white/40" aria-live="polite">
          {copied === 'ok' && <span className="text-emerald-300/90">Copiado</span>}
          {copied === 'fail' && <span className="text-amber-200/90">Não deu para copiar</span>}
          {!copied && ok && active && (
            <>
              Enter copia
              <CornerDownLeft size={12} />
            </>
          )}
        </span>
      </button>
    </div>
  )
}

/** Linha do lembrete ("> lembrar 15m revisar o PR") ou do timer ("> timer 10m macarrão"): "Lembrar às 15:40: revisar o PR" (Enter cria) ou a dica do que falta. `note`: aviso do último Enter (lista cheia) */
export function ReminderRow({ result, now, note, timer = false, active, onHover, onRun }: RowProps & { result: ParsedReminder; now: number; note: string | null; timer?: boolean }) {
  return (
    <div onMouseEnter={onHover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${active ? 'bg-white/[0.09]' : ''}`} data-reminder-row>
      <button type="button" disabled={!result.ok} onClick={onRun} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left disabled:cursor-default">
        <Tile icon={timer ? Hourglass : AlarmClock} />
        {result.ok ? (
          <span className="min-w-0 truncate text-[12.5px] font-medium text-white/90">{previewLabel(result, now)}</span>
        ) : (
          <span className={`min-w-0 truncate text-[12px] ${result.issue === 'empty' ? 'text-white/40' : 'text-amber-200/80'}`}>{result.hint}</span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-white/40" aria-live="polite">
          {note && <span className="text-amber-200/90">{note}</span>}
          {!note && result.ok && active && (
            <>
              Enter cria
              <CornerDownLeft size={12} />
            </>
          )}
        </span>
      </button>
    </div>
  )
}

/** Linha da nota rápida ("> nota comprar pão"): a dica enquanto não há texto, ou "Anotar: comprar pão" (Enter guarda). `saving`: esperando o host; `problem`: o motivo do último Enter (o texto fica no campo) */
export function NoteRow({ text, saving, problem, active, onHover, onRun }: RowProps & { text: string | null; saving: boolean; problem: string | null }) {
  return (
    <div onMouseEnter={onHover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${active ? 'bg-white/[0.09]' : ''}`} data-note-row>
      <button type="button" disabled={text === null || saving} onClick={onRun} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left disabled:cursor-default">
        <Tile icon={StickyNote} />
        {text === null ? (
          <span className="min-w-0 truncate text-[12px] text-white/40">Ex.: &gt; nota comprar pão</span>
        ) : (
          <span className="min-w-0 truncate text-[12.5px] font-medium text-white/90">Anotar: {text}</span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-white/40" aria-live="polite">
          {saving && <span>Guardando…</span>}
          {!saving && problem && <span className="text-amber-200/90">{problem}</span>}
          {!saving && !problem && text !== null && active && (
            <>
              Enter guarda
              <CornerDownLeft size={12} />
            </>
          )}
        </span>
      </button>
    </div>
  )
}

/**
 * Linha da tarefa ("> tarefa comprar pão"): "Para hoje: comprar pão" (Enter guarda). Com hora no começo ("14:30 ligar"): "Para hoje às 14:30: ligar";
 * hora que já passou guarda a hora sem aviso e a linha diz. Só a hora: "Falta o que fazer" (Enter não faz nada).
 * `body` é o texto sem a hora. `saving`: esperando o host; `problem`: o motivo do último Enter (o texto fica no campo)
 */
export function TaskRow({ body, time, passed, needsText, saving, problem, active, onHover, onRun }: RowProps & { body: string; time: string; passed: boolean; needsText: boolean; saving: boolean; problem: string | null }) {
  const label = time ? `Para hoje às ${time}: ${body}` : `Para hoje: ${body}`
  return (
    <div onMouseEnter={onHover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${active ? 'bg-white/[0.09]' : ''}`} data-task-row>
      <button type="button" disabled={saving || needsText} onClick={onRun} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left disabled:cursor-default">
        <Tile icon={ListTodo} />
        {needsText ? <span className="min-w-0 truncate text-[12px] text-amber-200/80">Falta o que fazer</span> : <span className="min-w-0 truncate text-[12.5px] font-medium text-white/90">{label}</span>}
        <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-white/40" aria-live="polite">
          {saving && <span>Guardando…</span>}
          {!saving && !problem && passed && <span data-task-passed className="text-amber-200/90">já passou: sem aviso</span>}
          {!saving && problem && <span className="text-amber-200/90">{problem}</span>}
          {!saving && !problem && !needsText && active && (
            <>
              Enter guarda
              <CornerDownLeft size={12} />
            </>
          )}
        </span>
      </button>
    </div>
  )
}

/**
 * Linha do hábito ("> habito beber água"): "Hábito todo dia: beber água" (Enter guarda). `saving`: esperando o host; `problem`: o motivo do último Enter (o texto fica no campo)
 */
export function HabitRow({ text, saving, problem, active, onHover, onRun }: RowProps & { text: string; saving: boolean; problem: string | null }) {
  return (
    <div onMouseEnter={onHover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${active ? 'bg-white/[0.09]' : ''}`} data-habit-search-row>
      <button type="button" disabled={saving || text === ''} onClick={onRun} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left disabled:cursor-default">
        <Tile icon={Repeat} />
        {text === '' ? <span className="min-w-0 truncate text-[12px] text-amber-200/80">Falta o nome do hábito</span> : <span className="min-w-0 truncate text-[12.5px] font-medium text-white/90">Hábito todo dia: {text}</span>}
        <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-white/40" aria-live="polite">
          {saving && <span>Guardando…</span>}
          {!saving && problem && <span className="text-amber-200/90">{problem}</span>}
          {!saving && !problem && text !== '' && active && (
            <>
              Enter guarda
              <CornerDownLeft size={12} />
            </>
          )}
        </span>
      </button>
    </div>
  )
}

/** Linha do foco ("> foco 50/10", "> foco parar"): o que o Enter faz ou a dica do que não deu para entender */
export function FocusRow({ result, now, active, onHover, onRun }: RowProps & { result: ParsedFocus; now: number }) {
  return (
    <div onMouseEnter={onHover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${active ? 'bg-white/[0.09]' : ''}`} data-focus-row>
      <button type="button" disabled={!result.ok} onClick={onRun} className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left disabled:cursor-default">
        <Tile icon={Timer} />
        <span className={`min-w-0 truncate ${result.ok ? 'text-[12.5px] font-medium text-white/90' : 'text-[12px] text-amber-200/80'}`}>{result.ok ? focusPreview(result, now) : result.hint}</span>
        {result.ok && active && (
          <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-white/40">
            Enter {result.action === 'stop' ? 'para' : 'começa'}
            <CornerDownLeft size={12} />
          </span>
        )}
      </button>
    </div>
  )
}
