import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { History, MessagesSquare, Plus } from 'lucide-react'
import type { AgendaState } from '../lib/agenda'
import type { AgendaBetween } from '../hooks/use-agenda'
import type { Notice } from '../lib/notices'
import type { ClaudeSession } from '../lib/claude'
import type { ClaudeUsage } from '../lib/neko'
import { buildDayContext, formatDayContext, type DayContext, type DayContextSources } from '../lib/day-context'
import { getChatDraft, getChatPrefs, setChatDraft, setChatModel, setChatSource, subscribeChatPrefs } from '../lib/chat-prefs'
import { CHAT_SUGGEST_NEW_TOKENS, MODEL_OPTIONS, contextPayload, inputTokens } from '../lib/chat'
import type { ChatView } from '../hooks/use-chat'
import { useNow } from '../hooks/use-now'
import { ChatComposer } from './chat-composer'
import { ChatHistory } from './chat-history'
import { ChatAnswerText, ChatErrorLine, ChatMessageBubble } from './chat-message'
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
  /** estado do chat (hooks/use-chat.ts, no nível do notch) */
  chat: ChatView
}

const ALL_SOURCES: DayContextSources = { agenda: true, notices: true, sessions: true, usage: true }
const SUGGESTIONS = ['Como está meu dia?', 'O que as sessões do Claude estão fazendo?', 'Resuma meus avisos']
const STICK_PX = 40 // perto do fim: a lista acompanha a resposta; mais acima, fica onde a pessoa deixou

// Aba Chat: conversa à esquerda (modelo, histórico, mensagens e o campo) e a coluna "Hoje" à direita,
// com o contexto do dia que vai junto com cada pergunta (só quando muda).
export function ChatTab({ agenda, between, agendaOn, notices, sessions, usage, now, onTyping, chat }: ChatTabProps) {
  const { sources, model } = useSyncExternalStore(subscribeChatPrefs, getChatPrefs)
  const [draft, setDraft] = useState(getChatDraft)
  const [historyOpen, setHistoryOpen] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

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

  const { state, live, hostOld, actions } = chat
  const conversation = state?.conversation ?? null
  const messages = useMemo(() => conversation?.messages ?? [], [conversation])
  const running = Boolean(state?.running)
  const ready = Boolean(state?.available) && !hostOld
  const thinking = running && live !== null && !live.data.text
  const nowMs = useNow(1000, thinking)
  const thinkingS = live ? Math.max(0, Math.round((nowMs - live.startedAt) / 1000)) : 0
  const last = messages[messages.length - 1]
  const longChat = !running && last?.role === 'assistant' && last.tokens !== null && inputTokens(last.tokens) >= CHAT_SUGGEST_NEW_TOKENS

  // A lista acompanha o fim enquanto a pessoa não rolar para cima
  useLayoutEffect(() => {
    const el = listRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [messages, live])

  const changeDraft = (value: string) => {
    setDraft(value)
    setChatDraft(value)
  }
  const sendText = (question: string) => {
    if (!ready || running || !question.trim()) return
    const { context, hash } = contextPayload(text)
    stick.current = true
    actions.send(question, context, hash, model)
  }
  const send = () => {
    sendText(draft)
    changeDraft('')
    inputRef.current?.focus()
  }
  const retryFor = (index: number) => {
    for (let i = index - 1; i >= 0; i--) if (messages[i].role === 'user') return () => sendText(messages[i].text)
    return undefined
  }

  const banner = hostOld
    ? 'Este notch ainda não tem o chat (atualize ou reinicie)'
    : state && !state.available
      ? 'Indisponível: Claude Code (claude.exe) não encontrado'
      : state?.apiKeySource && state.apiKeySource !== 'none'
        ? 'Usando chave da API (cobrança à parte)'
        : null

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1fr_250px] grid-rows-[minmax(0,1fr)] gap-3">
      <section className="card relative flex min-h-0 min-w-0 flex-col gap-1.5 px-3 py-2">
        <div className="flex shrink-0 items-center gap-1">
          <div className="flex rounded-full bg-white/[0.05] p-0.5" role="radiogroup" aria-label="Modelo">
            {MODEL_OPTIONS.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={model === o.id}
                title={o.hint}
                onClick={() => setChatModel(o.id)}
                className={`h-5 rounded-full px-2 text-[10.5px] font-semibold transition ${model === o.id ? 'bg-white/[0.14] text-white' : 'text-white/45 hover:text-white/80'}`}
              >
                {o.label}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <button
            type="button"
            title="Histórico de conversas"
            onClick={() => setHistoryOpen(true)}
            className="flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            <History size={12} />
            Histórico
          </button>
          <button
            type="button"
            title="Nova conversa"
            disabled={running || !conversation}
            onClick={actions.newChat}
            className="flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium text-white/55 transition enabled:hover:bg-white/10 enabled:hover:text-white disabled:opacity-35"
          >
            <Plus size={12} />
            Nova
          </button>
        </div>
        {banner && <p className="shrink-0 rounded-lg bg-amber-300/[0.10] px-2 py-1 text-[11px] text-amber-100/85">{banner}</p>}

        <div
          ref={listRef}
          onScroll={(event) => {
            const el = event.currentTarget
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX
          }}
          className="notch-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-1"
        >
          {messages.length === 0 && !live ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-2 text-center">
              <MessagesSquare size={18} className="text-white/30" />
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
          ) : (
            messages.map((m, i) => (
              <ChatMessageBubble
                key={`${conversation?.id}-${i}`}
                message={m}
                onCopy={conversation && m.text ? () => actions.copy(conversation.id, i) : undefined}
                onRetry={m.error && i === messages.length - 1 && ready ? retryFor(i) : undefined}
              />
            ))
          )}
          {running && live && (
            <div className="pr-6 text-[12.5px] leading-[17px] text-white/85" aria-live="polite">
              {live.data.text ? <ChatAnswerText text={live.data.text} /> : <span className="text-white/45">Pensando… {thinkingS} s</span>}
            </div>
          )}
          {longChat && (
            <p className="flex shrink-0 items-center gap-2 text-[11px] text-white/45">
              Conversa longa: uma nova gasta menos do limite.
              <button type="button" onClick={actions.newChat} className="h-5 rounded-full bg-white/[0.08] px-2 font-medium text-white/75 transition hover:bg-white/[0.16]">
                Nova conversa
              </button>
            </p>
          )}
        </div>

        {state?.error && <ChatErrorLine kind={state.error.kind} />}
        <ChatComposer value={draft} onChange={changeDraft} onSend={ready ? send : undefined} running={running} onStop={actions.cancel} onTyping={onTyping} inputRef={inputRef} />

        {historyOpen && (
          <ChatHistory
            list={state?.list ?? []}
            currentId={conversation?.id ?? null}
            busy={running}
            onOpen={(id) => {
              actions.open(id)
              setHistoryOpen(false)
            }}
            onDelete={actions.remove}
            onNew={() => {
              actions.newChat()
              setHistoryOpen(false)
            }}
            onClose={() => setHistoryOpen(false)}
          />
        )}
      </section>
      <DayCard view={view} hasAgenda={hasAgenda} sources={sources} onSource={setChatSource} text={text} />
    </div>
  )
}
