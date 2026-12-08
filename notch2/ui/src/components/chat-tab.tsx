import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { MessagesSquare } from 'lucide-react'
import type { AgendaState } from '../lib/agenda'
import type { AgendaBetween } from '../hooks/use-agenda'
import type { Notice } from '../lib/notices'
import type { ClaudeSession } from '../lib/claude'
import type { ClaudeUsage } from '../lib/neko'
import { buildDayContext, formatDayContext, type DayContext, type DayContextSources } from '../lib/day-context'
import { getChatDraft, getChatPrefs, setChatDraft, setChatSource, subscribeChatPrefs } from '../lib/chat-prefs'
import { ChatComposer } from './chat-composer'
import { DayCard } from './day-card'

interface ChatTabProps {
  /** estado da agenda (null = o host não mandou: Linux ou host antigo) */
  agenda: AgendaState | null
  between: AgendaBetween
  /** módulo Agenda ligado */
  agendaOn: boolean
  notices: Notice[]
  sessions: ClaudeSession[]
  /** maior % de uso do Claude (null = módulo Uso desligado ou sem leitura) */
  usage: ClaudeUsage | null
  /** relógio do notch (vira a cada minuto) */
  now: Date
  /** digitando: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
}

const ALL_SOURCES: DayContextSources = { agenda: true, notices: true, sessions: true, usage: true }
const SUGGESTIONS = ['Como está meu dia?', 'O que as sessões do Claude estão fazendo?', 'Resuma meus avisos']

// Aba Chat: conversa à esquerda (por enquanto só o começo vazio e o campo) e a coluna "Hoje" à direita,
// com o contexto do dia que vai junto com cada pergunta. O envio chega na próxima fase.
export function ChatTab({ agenda, between, agendaOn, notices, sessions, usage, now, onTyping }: ChatTabProps) {
  const { sources } = useSyncExternalStore(subscribeChatPrefs, getChatPrefs)
  const [draft, setDraft] = useState(getChatDraft)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  // Refaz só quando o minuto vira ou os dados mudam (o relógio já vira por minuto)
  const minute = Math.floor(now.getTime() / 60_000)
  const hasAgenda = agendaOn && agenda !== null
  const percent = usage?.percent ?? null
  const usageWindow = usage?.window ?? ''
  const view = useMemo(
    () =>
      buildDayContext(
        { now: new Date(minute * 60_000), between: hasAgenda ? between : null, notices, sessions, usage: percent === null ? null : { percent, window: usageWindow } },
        ALL_SOURCES,
      ),
    [minute, hasAgenda, between, notices, sessions, percent, usageWindow],
  )
  // O que vai junto: só as fontes ligadas
  const text = useMemo(() => {
    const picked: DayContext = {
      ...view,
      agenda: sources.agenda ? view.agenda : null,
      notices: sources.notices ? view.notices : null,
      sessions: sources.sessions ? view.sessions : null,
      usage: sources.usage ? view.usage : null,
    }
    return formatDayContext(picked)
  }, [view, sources])

  const changeDraft = (value: string) => {
    setDraft(value)
    setChatDraft(value)
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1fr_250px] grid-rows-[minmax(0,1fr)] gap-3">
      <section className="card flex min-h-0 min-w-0 flex-col gap-2 px-3 py-2.5">
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 overflow-hidden px-2 text-center">
          <MessagesSquare size={20} className="text-white/30" />
          <p className="text-[12.5px] font-medium text-white/60">Pergunte algo; o dia vai junto</p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  changeDraft(s)
                  inputRef.current?.focus()
                }}
                className="h-6 rounded-full bg-white/[0.07] px-2.5 text-[11px] font-medium text-white/70 transition hover:bg-white/[0.14] hover:text-white"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <ChatComposer value={draft} onChange={changeDraft} onTyping={onTyping} inputRef={inputRef} />
      </section>
      <DayCard view={view} hasAgenda={hasAgenda} sources={sources} onSource={setChatSource} text={text} />
    </div>
  )
}
