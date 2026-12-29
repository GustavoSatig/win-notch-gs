import { useEffect, useRef, useState } from 'react'
import { Check, Repeat, Timer, Trash2 } from 'lucide-react'
import { FocusCountdown } from './closed-pill'
import type { useConfirm } from '../hooks/use-confirm'
import type { TasksActions } from '../hooks/use-tasks'
import type { useTypingField } from '../hooks/use-typing-field'
import type { FocusState } from '../lib/focus-cycle'
import { DAY_INITIALS, DAY_NAMES, daysText, isDoneToday, isDue, isHabitsFull, lateDay, lateText, sortHabits, streakText, toggleDay } from '../lib/habits'
import { MENU_DANGER } from '../lib/menu-confirm'
import { HABITS_MAX, TASK_TEXT_MAX, type HabitItem } from '../lib/tasks'
import { startFocus, stopFocus } from '../lib/focus-store'

/** O hábito que está sendo editado: o texto e os dias ainda não gravados (Enter ou sair da linha grava, Esc desiste) */
export interface HabitDraft {
  id: string
  text: string
  days: number
}

interface HabitsColumnProps {
  habits: readonly HabitItem[]
  actions: Pick<TasksActions, 'addHabit' | 'toggleHabit' | 'lateHabit' | 'editHabit' | 'removeHabit'>
  /** o dia local de hoje (a virada do dia é conta, não evento) */
  today: string
  /** o foco que está rodando (a linha do hábito em foco mostra a contagem) */
  focus: FocusState | null
  durations: { minutes: number; breakMinutes: number }
  /** os campos desta coluna e os da coluna das tarefas usam o mesmo teclado (um `useTypingField` só) */
  typing: ReturnType<typeof useTypingField>
  confirm: ReturnType<typeof useConfirm>
  draft: HabitDraft | null
  onDraft: (draft: HabitDraft | null) => void
}

const ICON_BTN = 'grid size-6 shrink-0 place-items-center rounded-full text-white/55 transition hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'
// Os botões dos dias da semana: D S T Q Q S S (domingo primeiro, como o bit da máscara)
const DAY_BTN = 'grid size-[17px] place-items-center rounded-full text-[9.5px] leading-none font-semibold transition focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'

// Coluna "Hábitos" da tela Hoje: campo de novo hábito, caixinha do dia, sequência e dias em duas linhas, "fiz ontem" e a edição dos dias.
// Os de hoje vêm primeiro; os que não são de hoje ficam apagados, sem caixinha. Grava na hora de cada ação (a espera e as repetições moram em lib/tasks-store.ts)
export function HabitsColumn({ habits, actions, today, focus, durations, typing, confirm, draft, onDraft }: HabitsColumnProps) {
  const [text, setText] = useState('')
  const cancelled = useRef(false) // Esc na edição: o blur que vem depois não salva
  const editInput = useRef<HTMLInputElement>(null)
  const full = isHabitsFull(habits)
  const sorted = sortHabits(habits, today)

  const add = () => {
    if (actions.addHabit(text).ok) setText('')
  }

  const startEdit = (habit: HabitItem) => {
    cancelled.current = false
    onDraft({ id: habit.id, text: habit.text, days: habit.days })
  }

  const draftId = draft?.id
  useEffect(() => {
    if (draftId) editInput.current?.focus()
  }, [draftId])

  const commit = () => {
    if (cancelled.current || !draft) return
    actions.editHabit(draft.id, { text: draft.text, days: draft.days }) // texto vazio não muda o texto; o resto grava
    onDraft(null)
  }

  return (
    <div data-part="habits-column" className="flex min-h-0 min-w-0 flex-col gap-2 border-l border-white/[0.07] pl-3">
      <p data-part="habits-title" className="flex h-3.5 items-center gap-1 text-[10.5px] leading-none font-semibold tracking-wide text-white/40 uppercase">
        <Repeat size={10} />
        Hábitos
      </p>
      <input
        data-part="habits-input"
        data-habits-input
        value={text}
        maxLength={TASK_TEXT_MAX}
        disabled={full}
        aria-label="Novo hábito"
        placeholder={full ? `Já são ${HABITS_MAX}: apague algum` : 'Novo hábito…'}
        spellCheck={false}
        onFocus={typing.onFocus}
        onBlur={typing.onBlur}
        onChange={(event) => setText(event.target.value)}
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

      {sorted.length === 0 ? (
        <div data-part="habits-empty" className="grid min-h-0 flex-1 place-content-center justify-items-center gap-2 text-center">
          <Repeat size={20} className="text-white/25" />
          <p className="max-w-[230px] text-[12px] text-white/55">Nenhum hábito. Escreva um, ou use o botão de repetir numa tarefa.</p>
        </div>
      ) : (
        <ul data-part="habits-list" className="notch-scroll flex min-h-0 flex-1 flex-col overflow-y-auto pr-1">
          {sorted.map((habit) => {
            const due = isDue(habit, today)
            const done = isDoneToday(habit, today)
            const editing = draft?.id === habit.id
            const armed = confirm.armedId === `delete-habit:${habit.id}`
            const inFocus = focus?.task === habit.id
            const late = done ? null : lateDay(habit, today)
            const streak = streakText(habit, today)
            return (
              <li
                key={habit.id}
                data-habit-row
                data-habit-due={due || undefined}
                data-habit-done={done || undefined}
                onBlur={(event) => {
                  if (editing && !event.currentTarget.contains(event.relatedTarget as Node | null)) commit() // o foco saiu da linha inteira
                }}
                className="group flex h-[38px] shrink-0 items-center gap-1 rounded-lg px-0.5 transition hover:bg-white/[0.05] focus-within:bg-white/[0.05]"
              >
                {due ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={done}
                    aria-label={done ? 'Desmarcar o hábito de hoje' : 'Marcar o hábito de hoje'}
                    data-habit-check
                    onClick={() => actions.toggleHabit(habit.id)}
                    className="grid size-7 shrink-0 place-items-center rounded-full focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
                  >
                    <span className={`grid size-4 place-items-center rounded-[5px] border transition ${done ? 'border-emerald-300/50 bg-emerald-300/20 text-emerald-200' : 'border-white/35 text-transparent group-hover:border-white/60'}`}>
                      <Check size={11} strokeWidth={3} />
                    </span>
                  </button>
                ) : (
                  <span aria-hidden className="size-7 shrink-0" />
                )}

                <div className="flex min-w-0 flex-1 flex-col justify-center gap-[3px]">
                  {editing && draft ? (
                    <>
                      <input
                        ref={editInput}
                        data-habit-edit
                        value={draft.text}
                        maxLength={TASK_TEXT_MAX}
                        aria-label="Texto do hábito"
                        spellCheck={false}
                        onFocus={typing.onFocus}
                        onBlur={typing.onBlur}
                        onChange={(event) => onDraft({ ...draft, text: event.target.value })}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            event.currentTarget.blur() // o blur da linha salva
                          } else if (event.key === 'Escape') {
                            event.stopPropagation() // Esc na edição: desiste antes de qualquer outra coisa
                            cancelled.current = true
                            event.currentTarget.blur()
                            onDraft(null)
                          }
                        }}
                        className="h-[18px] min-w-0 rounded-md bg-white/[0.09] px-1.5 text-[12.5px] leading-none text-white/90 ring-1 ring-white/20 outline-none"
                      />
                      <div data-habit-days-editor className="flex h-[17px] items-center gap-[3px]" role="group" aria-label="Dias do hábito">
                        {DAY_INITIALS.map((initial, weekday) => {
                          const on = ((draft.days >> weekday) & 1) === 1
                          return (
                            <button
                              key={weekday}
                              type="button"
                              data-habit-day={weekday}
                              aria-pressed={on}
                              aria-label={DAY_NAMES[weekday]}
                              title={DAY_NAMES[weekday]}
                              onClick={() => {
                                onDraft({ ...draft, days: toggleDay(draft.days, weekday) })
                                editInput.current?.focus() // o campo do nome continua com o foco (e o teclado ligado)
                              }}
                              className={`${DAY_BTN} ${on ? 'bg-white/[0.22] text-white' : 'bg-white/[0.06] text-white/40 hover:bg-white/[0.12]'}`}
                            >
                              {initial}
                            </button>
                          )
                        })}
                      </div>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        data-habit-text
                        title="Clique para editar o nome e os dias"
                        onClick={() => startEdit(habit)}
                        className={`min-w-0 truncate text-left text-[12.5px] leading-[15px] focus-visible:outline-none ${due ? (done ? 'text-white/60' : 'text-white/90') : 'text-white/40'}`}
                      >
                        {habit.text}
                      </button>
                      <p data-habit-meta className="flex min-w-0 items-center gap-1 truncate text-[10.5px] leading-[13px] text-white/40">
                        {streak && (
                          <>
                            <span data-habit-streak className={`shrink-0 ${done ? 'text-emerald-300/80' : 'text-white/55'}`}>
                              {streak}
                            </span>
                            <span aria-hidden>·</span>
                          </>
                        )}
                        <span data-habit-days className="truncate">
                          {daysText(habit.days)}
                        </span>
                      </p>
                    </>
                  )}
                </div>

                {late && !editing && (
                  <button
                    type="button"
                    data-habit-late
                    title="Marcar o dia que ficou sem marca e salvar a sequência"
                    onClick={() => actions.lateHabit(habit.id)}
                    className="shrink-0 rounded-full bg-amber-200/[0.12] px-2 py-0.5 text-[10.5px] font-semibold text-amber-200/90 transition hover:bg-amber-200/[0.22]"
                  >
                    {lateText(late)}
                  </button>
                )}

                {inFocus && focus && (
                  <span data-part="habit-focus" className="flex shrink-0 items-center gap-1">
                    <FocusCountdown focus={focus} />
                    <button type="button" data-habit-focus-stop onClick={stopFocus} className="rounded-full bg-white/[0.1] px-2 py-0.5 text-[10.5px] font-semibold text-white/85 transition hover:bg-white/[0.18] hover:text-white">
                      Parar
                    </button>
                  </span>
                )}

                {!editing && (
                  <span className={`flex shrink-0 items-center transition ${armed ? 'opacity-100' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'}`}>
                    {!inFocus && (
                      <button type="button" data-habit-focus title="Focar neste hábito" aria-label="Começar um foco neste hábito" onClick={() => startFocus(durations.minutes, durations.breakMinutes, undefined, habit.id)} className={ICON_BTN}>
                        <Timer size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      data-habit-trash
                      title={armed ? 'Apagar? Clique de novo' : 'Apagar o hábito'}
                      aria-label={armed ? 'Apagar o hábito: clique de novo para confirmar' : 'Apagar o hábito'}
                      onClick={() => {
                        if (confirm.press(`delete-habit:${habit.id}`)) actions.removeHabit(habit.id)
                      }}
                      onMouseLeave={() => confirm.cancelIf(`delete-habit:${habit.id}`)}
                      className={`flex h-6 shrink-0 items-center justify-center rounded-full transition ${armed ? `${MENU_DANGER} gap-1 px-2 text-[11px] font-semibold` : 'size-6 text-white/55 hover:bg-white/10 hover:text-white'}`}
                    >
                      <Trash2 size={13} />
                      {armed && 'Apagar?'}
                    </button>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
