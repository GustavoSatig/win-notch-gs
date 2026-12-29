import { AlarmClock, ListTodo, Timer } from 'lucide-react'
import { cardText, SNOOZE_MINUTES, type Reminder } from '../lib/reminders'

// Lembrete vencido: texto, soneca de 5 ou 15 min e Feito. Fica 60 s; sem resposta vai para o sino (use-reminders.ts).
// Em chamada (discreet) mostra só "Lembrete" (ou "Timer", ou "Tarefa" quando vem da lista de hoje): a tela pode estar compartilhada. O canto de baixo à esquerda fica livre (contador e chip "+N" da pilha de avisos)
export function ReminderPeek({ reminder, discreet, onSnooze, onDone }: { reminder: Reminder; discreet: boolean; onSnooze: (minutes: number) => void; onDone: () => void }) {
  const text = cardText(reminder, discreet)
  return (
    <div className="flex h-full items-center gap-3 pr-3 pb-2 pl-4" data-reminder-card>
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sky-400/15 text-sky-300">
        {reminder.timer ? <Timer size={15} /> : reminder.task ? <ListTodo size={15} /> : <AlarmClock size={15} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white" title={discreet ? undefined : text}>
          {text}
        </p>
      </div>
      {SNOOZE_MINUTES.map((minutes) => (
        <button
          key={minutes}
          type="button"
          onClick={() => onSnooze(minutes)}
          title={`Lembrar de novo em ${minutes} min`}
          className="flex h-8 shrink-0 items-center rounded-full bg-white/[0.1] px-3 text-[12px] font-semibold text-white/90 transition hover:bg-white/[0.18] active:scale-95"
        >
          {minutes} min
        </button>
      ))}
      <button type="button" onClick={onDone} className="flex h-8 shrink-0 items-center rounded-full bg-emerald-400/20 px-3 text-[12px] font-semibold text-emerald-200 transition hover:bg-emerald-400/30 active:scale-95">
        Feito
      </button>
    </div>
  )
}
