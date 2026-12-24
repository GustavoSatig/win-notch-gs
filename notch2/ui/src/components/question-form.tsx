import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { AppWindow, ArrowRight, Check, Pencil, SquareTerminal } from 'lucide-react'
import type { Question, QuestionAnswers } from '../lib/claude'
import { otherAnswer } from '../lib/ask'
import { ASK_KEY_NAMES, questionInView, questionKeyName } from '../lib/ask-keys'
import { useQuestionKeys, type QuestionKeysSource } from '../hooks/use-question-keys'
import { AskText } from './ask-text'

interface QuestionFormProps {
  questions: Question[]
  /** `free` = as perguntas cuja resposta foi digitada em "Outra resposta" (só quando `onTyping` existe) */
  onAnswer: (answers: QuestionAnswers, free?: string[]) => void
  onTerminal: () => void
  /** liga o botão "Outra resposta" (campo de texto): só com o hook que aceita texto. Recebe o aviso de digitando (o notch não fecha) */
  onTyping?: (typing: boolean) => void
  /** compact: opções em chips (card do painel); normal: grade com descrição (aviso do notch) */
  compact?: boolean
  /** texto antes da pergunta (ex.: nome do projeto) */
  label?: string
  /** onde o botão de fora manda responder: terminal (padrão) ou o app Claude Desktop */
  where?: 'terminal' | 'app'
  /** responder pelo teclado: só o cartão do notch passa (o painel não) */
  keys?: QuestionKeysSource
}

// O selo da tecla no botão: só aparece com ela valendo
function KeySeal({ name, symbol, className }: { name: string; symbol: string; className: string }) {
  return (
    <kbd aria-hidden data-key-hint={name} className={`shrink-0 rounded px-1 font-sans text-[11px] leading-[14px] font-semibold tabular-nums ${className}`}>
      {symbol}
    </kbd>
  )
}

// Colunas das opções no aviso: 3 opções numa linha só; 4 em 2x2; 5 ou 6 em 3 colunas
const OPTION_COLS: Record<number, string> = { 0: 'grid-cols-1', 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-2', 5: 'grid-cols-3', 6: 'grid-cols-3' }

// Pergunta do Claude (AskUserQuestion) com as opções para clicar.
// Uma pergunta por vez; escolha única responde na hora, múltipla tem botão de confirmar.
export function QuestionForm({ questions, onAnswer, onTerminal, onTyping, compact = false, label, where = 'terminal', keys }: QuestionFormProps) {
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<QuestionAnswers>({})
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [free, setFree] = useState<string[]>([])   // perguntas já respondidas por texto
  const [other, setOther] = useState(false)          // o campo "Outra resposta" da pergunta atual está aberto
  const [done, setDone] = useState(false)            // a resposta saiu (o cartão ainda fica um instante na tela, saindo)

  const question = questions[Math.min(step, questions.length - 1)]
  const last = step >= questions.length - 1

  const stop = (event: MouseEvent) => event.stopPropagation()

  const commit = (value: string, typed = false) => {
    const next = { ...answers, [question.text]: value }
    const nextFree = typed ? [...free, question.text] : free
    if (last) {
      setDone(true)
      onAnswer(next, nextFree.length ? nextFree : undefined)
      return
    }
    setAnswers(next)
    setFree(nextFree)
    setPicked(new Set())
    setOther(false)
    setStep(step + 1)
  }

  const pick = (option: string) => {
    if (!question.multi) return commit(option)
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(option)) next.delete(option)
      else next.add(option)
      return next
    })
  }
  const choose = (option: string) => (event: MouseEvent) => {
    stop(event)
    pick(option)
  }

  // Múltipla: rótulos na ordem das opções, separados por ", "
  const sendPicked = () => {
    if (!picked.size) return
    commit(question.options.filter((o) => picked.has(o.label)).map((o) => o.label).join(', '))
  }
  const confirmMulti = (event: MouseEvent) => {
    stop(event)
    sendPicked()
  }

  // Pelo teclado só com a pergunta inteira à vista: o texto sem rolagem e o cartão dentro do teto. Guarda o passo medido: o seguinte começa sem teclas até medir
  const root = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLParagraphElement>(null)
  const [wholeStep, setWholeStep] = useState(-1)
  const maxHeight = keys?.maxHeight
  useEffect(() => {
    const box = root.current
    const text = textRef.current
    if (maxHeight === undefined || !box || !text) return
    const observer = new ResizeObserver(() => setWholeStep(questionInView({ textFull: text.scrollHeight, textShown: text.clientHeight, height: box.offsetHeight, maxHeight }) ? step : -1))
    observer.observe(box) // avisa também logo ao começar
    return () => observer.disconnect()
  }, [maxHeight, step])
  const { hints, flash } = useQuestionKeys({
    source: keys,
    step,
    options: question?.options.length ?? 0,
    multi: question?.multi ?? false,
    picked: picked.size,
    whole: wholeStep === step,
    blocked: other || done,
    onOption: (index) => {
      const option = question.options[index]
      if (option) pick(option.label)
    },
    onSend: sendPicked,
  })

  return (
    <div ref={root} className="flex min-h-0 flex-col gap-2" onClick={stop}>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-[11.5px] text-white/50">
          {label && <span className="font-semibold text-sky-300">{label} · </span>}
          {question.header && <span className="mr-1.5 rounded-full bg-sky-400/15 px-1.5 py-px text-[10.5px] font-semibold text-sky-300">{question.header}</span>}
          {questions.length > 1 && (
            <span className="tabular-nums">
              Pergunta {step + 1}/{questions.length}
            </span>
          )}
          {question.multi && <span> · pode marcar mais de uma</span>}
        </p>
        {question.multi && (
          <button
            type="button"
            disabled={!picked.size}
            title={hints.send ? `${last ? 'Enviar' : 'Próxima'} (${ASK_KEY_NAMES.allow})` : undefined}
            aria-keyshortcuts={hints.send ? 'Control+Alt+Enter' : undefined}
            onClick={confirmMulti}
            className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-emerald-400 px-3 text-[12px] font-semibold text-emerald-950 transition enabled:hover:bg-emerald-300 enabled:active:scale-95 disabled:opacity-35"
          >
            {last ? <Check size={13} strokeWidth={2.6} /> : <ArrowRight size={13} strokeWidth={2.6} />}
            {last ? 'Enviar' : 'Próxima'}
            {hints.send && <KeySeal name="allow" symbol="↵" className="bg-emerald-950/20 text-emerald-950/75" />}
          </button>
        )}
        <button
          type="button"
          title={where === 'app' ? 'Responder no Claude Desktop' : 'Responder no terminal'}
          onClick={(event) => {
            stop(event)
            onTerminal()
          }}
          className="grid size-7 shrink-0 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          {where === 'app' ? <AppWindow size={15} /> : <SquareTerminal size={15} />}
        </button>
      </div>

      {/* Aviso do notch: a pergunta inteira (rola se for enorme); card do painel: 2 linhas */}
      <p
        ref={textRef}
        className={`font-semibold text-white/95 ${compact ? 'line-clamp-2 text-[12.5px]' : 'max-h-[7.6em] overflow-y-auto text-[13.5px] leading-snug'}`}
        title={compact ? question.text : undefined}
      >
        {question.text}
      </p>

      <div className={compact ? 'flex flex-wrap gap-1.5 overflow-y-auto' : `grid gap-1.5 ${OPTION_COLS[Math.min(question.options.length, 6)]}`}>
        {question.options.map((option, index) => {
          const on = picked.has(option.label) || flash === index
          const key = hints.options.includes(index + 1) ? index + 1 : null
          return (
            <button
              key={option.label}
              type="button"
              title={(option.description || option.label) + (key ? `\n${questionKeyName(key)}` : '')}
              aria-keyshortcuts={key ? `Control+Alt+${key}` : undefined}
              data-key-flash={flash === index ? '' : undefined}
              onClick={choose(option.label)}
              className={`min-w-0 text-left transition active:scale-[0.98] ${
                on ? 'bg-sky-400/25 shadow-[inset_0_0_0_1px_rgb(56_189_248/0.6)]' : 'bg-white/[0.07] hover:bg-white/[0.13]'
              } ${compact ? 'h-7 max-w-full rounded-full px-3 text-[12px] font-semibold text-white/90' : 'self-stretch rounded-xl px-3 py-1.5'}`}
            >
              {compact ? (
                <span className="block truncate">{option.label}</span>
              ) : (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">{option.label}</span>
                    {key && <KeySeal name={`option${key}`} symbol={String(key)} className="bg-white/10 text-white/60" />}
                  </span>
                  {option.description && <span className="mt-px line-clamp-2 text-[11px] leading-snug text-white/45">{option.description}</span>}
                </>
              )}
            </button>
          )
        })}
      </div>

      {/* Outra resposta: texto livre no lugar das opções (na múltipla entra no fim, depois das marcadas) */}
      {onTyping &&
        (other ? (
          <AskText
            key={step}
            label="Outra resposta"
            placeholder={question.multi ? 'Escreva o que falta (entra depois das opções marcadas)' : 'Escreva a sua resposta'}
            submitLabel="Enviar resposta"
            tone="sky"
            onTyping={onTyping}
            onCancel={() => setOther(false)}
            onSubmit={(text) => {
              const value = otherAnswer(question, picked, text)
              if (value) commit(value, true)
            }}
          />
        ) : (
          <button
            type="button"
            onClick={(event) => {
              stop(event)
              setOther(true)
            }}
            className="flex h-7 w-fit shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-white/55 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)] transition hover:bg-white/[0.08] hover:text-white/85 active:scale-[0.98]"
          >
            <Pencil size={12} />
            Outra resposta
          </button>
        ))}
    </div>
  )
}
