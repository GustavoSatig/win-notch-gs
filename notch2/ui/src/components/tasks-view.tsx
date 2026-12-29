import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AlarmClock, Check, ChevronLeft, ChevronUp, ListTodo, Repeat, Timer, Trash2 } from 'lucide-react'
import { FocusCountdown } from './closed-pill'
import { HabitsColumn, type HabitDraft } from './habits-column'
import { useConfirm } from '../hooks/use-confirm'
import { useEscBack } from '../hooks/use-esc-back'
import type { TasksActions } from '../hooks/use-tasks'
import { useTypingField } from '../hooks/use-typing-field'
import { isHabitsFull, listCount } from '../lib/habits'
import { MENU_DANGER } from '../lib/menu-confirm'
import { getFocus, startFocus, stopFocus, subscribeFocus } from '../lib/focus-store'
import { carriedLabel, dayDiff, dayKey, isListFull, TASK_INPUT_MAX, TASKS_SHOWN_MAX, taskFailureText, taskInputText, tasksStatusText, visibleTasks, willAlert } from '../lib/tasks'
import type { TasksSnapshot } from '../lib/tasks-store'
import { activeElementAny } from '../lib/surface-docs'
import { todayHeader } from '../lib/today'

interface TasksViewProps {
  tasks: TasksSnapshot
  actions: TasksActions
  /** hora de agora (ms): o dia local vem dela (a virada do dia é conta, não evento) */
  now: number
  /** as durações dos Ajustes: o botão de foco da linha começa com elas */
  focus: { minutes: number; breakMinutes: number }
  /** volta para a Agora (‹ e Esc) */
  onBack: () => void
  /** digitando: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
}

const ICON_BTN = 'grid size-6 shrink-0 place-items-center rounded-full text-white/55 transition hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'

// Tela "Hoje" dentro da aba Agora (como a Agenda, a Música e as Notas): campo de nova tarefa, caixinhas e o contador "2 de 7".
// Grava na hora de cada ação (a espera e as repetições moram em lib/tasks-store.ts). Clicar no texto edita na própria linha:
// Enter ou sair do campo salva, Esc desiste. Esc fora de campo volta à Agora, e outro fecha o notch.
// Hora no começo do texto ("14:30 ligar", "14h30 ligar") vira horário com aviso; a edição abre com a hora na frente e tirar a hora tira o aviso.
// O botão de relógio da linha começa um foco nela (só o id fica guardado); com foco rodando a linha mostra a contagem e o botão Parar
// Duas colunas: tarefas e Hábitos (components/habits-column.tsx). O botão de repetir da tarefa a move para os hábitos; o contador soma as tarefas e os hábitos de hoje
export function TasksView({ tasks, actions, now, focus: durations, onBack, onTyping }: TasksViewProps) {
  const typing = useTypingField(onTyping)
  const focus = useSyncExternalStore(subscribeFocus, getFocus)
  const confirm = useConfirm()
  useEscBack(true, onBack)

  // ao abrir, pede a lista de novo (a outra janela pode ter mudado alguma coisa)
  useEffect(() => {
    actions.load()
  }, [actions])

  const today = dayKey(now)
  const shown = visibleTasks(tasks.tasks, today)
  const count = listCount(tasks.tasks, tasks.habits, today)
  const full = isListFull(tasks.tasks, today)
  const habitsFull = isHabitsFull(tasks.habits)
  const ready = tasks.loaded && !tasks.failed

  const [draft, setDraft] = useState('')
  const [hint, setHint] = useState('') // só a hora, sem o que fazer: "Falta o que fazer"
  const [editingId, setEditingId] = useState<string | null>(null)
  const [habitDraft, setHabitDraft] = useState<HabitDraft | null>(null) // o hábito em edição (nome e dias ainda não gravados)
  const [editText, setEditText] = useState('')
  const cancelled = useRef(false) // Esc na edição: o blur que vem depois não salva
  const editInput = useRef<HTMLInputElement>(null)

  const add = () => {
    const result = actions.add(draft)
    if (result.ok) setDraft('')
    else setHint(result.reason === 'noText' ? taskFailureText('noText') : '')
  }

  const startEdit = (id: string, text: string) => {
    cancelled.current = false
    setEditingId(id)
    setEditText(text)
  }

  useEffect(() => {
    if (editingId) editInput.current?.focus()
  }, [editingId])

  const commitEdit = () => {
    if (cancelled.current || !editingId) return
    actions.edit(editingId, editText) // vazio ou igual não muda nada: o texto anterior continua
    setEditingId(null)
  }

  // Alt+↑/↓ com a linha em edição: sobe ou desce uma posição; o campo continua com o foco
  const moveEditing = (direction: -1 | 1) => {
    if (!editingId) return
    const at = shown.findIndex((t) => t.id === editingId)
    if (direction === -1) actions.up(editingId)
    else if (at >= 0 && at < shown.length - 1) actions.up(shown[at + 1].id)
  }
  const order = shown.map((t) => t.id).join(',')
  useEffect(() => {
    if (editingId && editInput.current && activeElementAny() !== editInput.current) editInput.current.focus()
  }, [order, editingId])

  // "Repetir": a tarefa vira hábito (todo dia, sem horário) e a edição dos dias já abre nele
  const repeat = (id: string) => {
    const made = actions.toHabit(id)
    if (!made.ok) return
    if (editingId === id) setEditingId(null)
    setHabitDraft({ id: made.habit.id, text: made.habit.text, days: made.habit.days })
  }

  const statusText = tasksStatusText(tasks.status) || hint

  return (
    <div data-part="tasks-view" data-tasks-view className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          title="Voltar para a Agora (Esc)"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
        >
          <ChevronLeft size={15} />
          Hoje
        </button>
        <span data-part="tasks-date" className="text-[11.5px] font-medium text-white/45">
          {todayHeader(new Date(now))}
        </span>
        {ready && count.total > 0 && (
          <span data-part="tasks-count" className="text-[11.5px] font-medium text-white/60 tabular-nums">
            {count.done} de {count.total}
          </span>
        )}
        <span className="flex-1" />
        {statusText && (
          <span data-part="tasks-status" aria-live="polite" className="truncate text-[11px] text-amber-300">
            {statusText}
          </span>
        )}
        {tasks.status === 'failed' && (
          <button
            type="button"
            data-part="tasks-retry"
            onClick={actions.retry}
            className="shrink-0 rounded-full bg-white/[0.1] px-2.5 py-0.5 text-[11px] font-semibold text-white/85 transition hover:bg-white/[0.18] hover:text-white"
          >
            Tentar de novo
          </button>
        )}
      </div>

      {tasks.failed ? (
        <div data-part="tasks-failed" className="grid min-h-0 flex-1 place-content-center justify-items-center gap-2 text-center">
          <p className="text-[12.5px] font-medium text-white/70">Não deu para ler a lista</p>
          <p className="text-[11.5px] text-white/40">O arquivo está em uso por outro programa.</p>
          <button type="button" onClick={actions.load} className="rounded-full bg-white/[0.1] px-3 py-1 text-[11.5px] font-semibold text-white/85 transition hover:bg-white/[0.18] hover:text-white">
            Tentar de novo
          </button>
        </div>
      ) : !tasks.loaded ? (
        <p data-part="tasks-loading" className="grid min-h-0 flex-1 place-content-center text-[12px] text-white/40">
          Carregando…
        </p>
      ) : (
        <div data-part="tasks-columns" className="grid min-h-0 flex-1 grid-cols-[1.5fr_1fr] gap-3">
          <div data-part="tasks-column" className="flex min-h-0 min-w-0 flex-col gap-2">
            <p data-part="tasks-title" className="flex h-3.5 items-center gap-1 text-[10.5px] leading-none font-semibold tracking-wide text-white/40 uppercase">
              <ListTodo size={10} />
              Tarefas
            </p>
            <input
              data-part="tasks-input"
              data-tasks-input
              value={draft}
              maxLength={TASK_INPUT_MAX}
              disabled={full}
              aria-label="Nova tarefa"
              placeholder={full ? `Já são ${TASKS_SHOWN_MAX}: conclua ou apague alguma` : 'Nova tarefa…'}
              spellCheck={false}
              onFocus={typing.onFocus}
              onBlur={typing.onBlur}
              onChange={(event) => {
                setDraft(event.target.value)
                setHint('')
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  add()
                } else if (event.key === 'Escape') {
                  event.stopPropagation() // Esc no campo: sai dele; o painel continua aberto
                  event.currentTarget.blur()
                }
              }}
              className="h-8 w-full shrink-0 rounded-xl bg-white/[0.06] px-3 text-[12.5px] text-white/90 outline-none transition placeholder:text-white/30 focus:bg-white/[0.09] focus:ring-1 focus:ring-white/20 disabled:opacity-50"
            />

            {shown.length === 0 ? (
              <div data-part="tasks-empty" className="grid min-h-0 flex-1 place-content-center justify-items-center gap-2 text-center">
                <ListTodo size={22} className="text-white/25" />
                <p className="max-w-[300px] text-[12.5px] text-white/55">Nada para hoje. Escreva aqui em cima, ou digite &gt; tarefa na busca.</p>
              </div>
            ) : (
              <ul data-part="tasks-list" className="notch-scroll flex min-h-0 flex-1 flex-col overflow-y-auto pr-1">
                {shown.map((task, index) => {
                  const done = task.doneDay !== ''
                  const carried = done ? '' : carriedLabel(task.day, today)
                  const armed = confirm.armedId === `delete:${task.id}`
                  const editing = editingId === task.id
                  const inFocus = focus?.task === task.id
                  const showTime = task.time !== '' && dayDiff(task.day, today) <= 0 // o horário de outro dia não vale mais
                  return (
                    <li key={task.id} data-task-row data-task-done={done || undefined} className="group flex h-[30px] shrink-0 items-center gap-1 rounded-lg px-0.5 transition hover:bg-white/[0.05] focus-within:bg-white/[0.05]">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={done}
                        aria-label={done ? 'Desmarcar a tarefa' : 'Marcar a tarefa como feita'}
                        data-task-check
                        onClick={() => actions.toggle(task.id)}
                        className="grid size-7 shrink-0 place-items-center rounded-full focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
                      >
                        <span className={`grid size-4 place-items-center rounded-[5px] border transition ${done ? 'border-white/30 bg-white/[0.18] text-white/90' : 'border-white/35 text-transparent group-hover:border-white/60'}`}>
                          <Check size={11} strokeWidth={3} />
                        </span>
                      </button>

                      {editing ? (
                        <input
                          ref={editInput}
                          data-task-edit
                          value={editText}
                          maxLength={TASK_INPUT_MAX}
                          aria-label="Texto da tarefa"
                          spellCheck={false}
                          onFocus={typing.onFocus}
                          onBlur={() => {
                            typing.onBlur()
                            commitEdit()
                          }}
                          onChange={(event) => setEditText(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                              event.preventDefault()
                              moveEditing(event.key === 'ArrowUp' ? -1 : 1)
                            } else if (event.key === 'Enter') {
                              event.preventDefault()
                              event.currentTarget.blur() // o blur salva
                            } else if (event.key === 'Escape') {
                              event.stopPropagation() // Esc na edição: desiste antes de qualquer outra coisa
                              cancelled.current = true
                              setEditingId(null)
                            }
                          }}
                          className="h-6 min-w-0 flex-1 rounded-md bg-white/[0.09] px-2 text-[12.5px] text-white/90 outline-none ring-1 ring-white/20"
                        />
                      ) : (
                        <button
                          type="button"
                          data-task-text
                          title="Clique para editar"
                          onClick={() => startEdit(task.id, taskInputText(task))}
                          className={`min-w-0 flex-1 truncate text-left text-[12.5px] focus-visible:outline-none ${done ? 'text-white/40 line-through' : 'text-white/90'}`}
                        >
                          {task.text}
                        </button>
                      )}

                      {carried && (
                        <span data-part="task-carried" className="shrink-0 text-[10.5px] text-amber-200/70">
                          {carried}
                        </span>
                      )}

                      {showTime && (
                        <span data-part="task-time" className={`flex shrink-0 items-center gap-0.5 text-[10.5px] tabular-nums ${done ? 'text-white/35' : 'text-sky-200/80'}`}>
                          {willAlert(task, today) && <AlarmClock size={10} data-task-alarm />}
                          {task.time}
                        </span>
                      )}

                      {inFocus && focus && (
                        <span data-part="task-focus" className="flex shrink-0 items-center gap-1">
                          <FocusCountdown focus={focus} />
                          <button type="button" data-task-focus-stop onClick={stopFocus} className="rounded-full bg-white/[0.1] px-2 py-0.5 text-[10.5px] font-semibold text-white/85 transition hover:bg-white/[0.18] hover:text-white">
                            Parar
                          </button>
                        </span>
                      )}

                      <span className={`flex shrink-0 items-center transition ${armed ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'}`}>
                        {!inFocus && !done && (
                          <button type="button" data-task-focus title="Focar nesta tarefa" aria-label="Começar um foco nesta tarefa" onClick={() => startFocus(durations.minutes, durations.breakMinutes, undefined, task.id)} className={ICON_BTN}>
                            <Timer size={13} />
                          </button>
                        )}
                        <button type="button" data-task-repeat title="Repetir (vira hábito, sem horário)" aria-label="Repetir: transformar a tarefa em hábito" disabled={habitsFull} onClick={() => repeat(task.id)} className={`${ICON_BTN} disabled:opacity-30 disabled:hover:bg-transparent`}>
                          <Repeat size={13} />
                        </button>
                        <button type="button" data-task-up title="Subir" aria-label="Subir a tarefa" disabled={index === 0} onClick={() => actions.up(task.id)} className={`${ICON_BTN} disabled:opacity-30 disabled:hover:bg-transparent`}>
                          <ChevronUp size={14} />
                        </button>
                        <button
                          type="button"
                          data-task-trash
                          title={armed ? 'Apagar? Clique de novo' : 'Apagar a tarefa'}
                          aria-label={armed ? 'Apagar a tarefa: clique de novo para confirmar' : 'Apagar a tarefa'}
                          onClick={() => {
                            if (confirm.press(`delete:${task.id}`)) actions.remove(task.id)
                          }}
                          onMouseLeave={() => confirm.cancelIf(`delete:${task.id}`)}
                          className={`flex h-6 shrink-0 items-center justify-center rounded-full transition ${armed ? `${MENU_DANGER} gap-1 px-2 text-[11px] font-semibold` : 'size-6 text-white/55 hover:bg-white/10 hover:text-white'}`}
                        >
                          <Trash2 size={13} />
                          {armed && 'Apagar?'}
                        </button>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <HabitsColumn
            habits={tasks.habits}
            actions={actions}
            today={today}
            focus={focus}
            durations={durations}
            typing={typing}
            confirm={confirm}
            draft={habitDraft}
            onDraft={setHabitDraft}
          />
        </div>
      )}
    </div>
  )
}
