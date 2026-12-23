import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, Undo2 } from 'lucide-react'
import { useTypingField } from '../hooks/use-typing-field'
import { ASK_COUNT_FROM, ASK_TEXT_MAX, askText } from '../lib/ask'

// Campo de texto do cartão do Claude: o motivo ao negar, o que mudar no plano e a "Outra resposta" de uma pergunta.
// Nunca pega foco sozinho (o notch não ativa a janela): a pessoa clica e aí o teclado liga (useTypingField).
// Enter manda, Shift+Enter quebra a linha, Esc fecha o campo (e só ele: não recolhe o notch)

const LINE_H = 17
const PAD_Y = 10
const MAX_LINES = 3

export type AskTextTone = 'rose' | 'emerald' | 'sky'

const TONE: Record<AskTextTone, string> = {
  rose: 'bg-rose-400 text-rose-950 enabled:hover:bg-rose-300',
  emerald: 'bg-emerald-400 text-emerald-950 enabled:hover:bg-emerald-300',
  sky: 'bg-sky-400 text-sky-950 enabled:hover:bg-sky-300',
}

interface AskTextProps {
  /** nome do campo para quem usa leitor de tela, e o texto de dica */
  label: string
  placeholder: string
  /** o que o botão de enviar faz ("Negar", "Pedir mudança", "Enviar"): vai no título dele */
  submitLabel: string
  tone?: AskTextTone
  /** recebe o texto já aparado e conferido (1 a 2000 caracteres) */
  onSubmit: (text: string) => void
  onCancel: () => void
  /** digitando: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
  /** texto que vem preenchido (ao voltar para o campo) */
  initial?: string
}

export function AskText({ label, placeholder, submitLabel, tone = 'emerald', onSubmit, onCancel, onTyping, initial = '' }: AskTextProps) {
  const [value, setValue] = useState(initial)
  const input = useRef<HTMLTextAreaElement>(null)
  const typing = useTypingField(onTyping)
  const valid = askText(value) !== null

  // Cresce com o texto até 3 linhas (depois rola)
  useLayoutEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, LINE_H * MAX_LINES + PAD_Y)}px`
  }, [value])

  const submit = () => {
    const text = askText(value)
    if (text) onSubmit(text)
  }

  return (
    <div className="flex min-w-0 flex-col gap-1" onClick={(event) => event.stopPropagation()}>
      {value.length > ASK_COUNT_FROM && (
        <span className={`self-end px-1 text-[10.5px] tabular-nums ${value.length > ASK_TEXT_MAX ? 'text-rose-300' : 'text-white/40'}`}>
          {value.length.toLocaleString('pt-BR')} / {ASK_TEXT_MAX.toLocaleString('pt-BR')}
        </span>
      )}
      <div className="flex items-end gap-1.5 rounded-2xl bg-white/[0.07] py-1 pr-1 pl-3 transition focus-within:bg-white/[0.1] focus-within:ring-1 focus-within:ring-white/25">
        <textarea
          ref={input}
          value={value}
          rows={1}
          data-ask-text
          aria-label={label}
          placeholder={placeholder}
          spellCheck={false}
          onFocus={typing.onFocus}
          onBlur={typing.onBlur}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              onCancel()
              return
            }
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            submit()
          }}
          style={{ lineHeight: `${LINE_H}px` }}
          className="notch-scroll min-w-0 flex-1 resize-none bg-transparent py-[5px] text-[12.5px] text-white/90 outline-none placeholder:text-white/35"
        />
        <button
          type="button"
          title="Voltar (Esc)"
          aria-label="Voltar"
          onClick={onCancel}
          className="mb-px grid size-7 shrink-0 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          disabled={!valid}
          title={`${submitLabel} (Enter)`}
          aria-label={submitLabel}
          onClick={submit}
          className={`mb-px grid size-7 shrink-0 place-items-center rounded-full transition enabled:active:scale-95 disabled:opacity-35 ${TONE[tone]}`}
        >
          <ArrowUp size={15} strokeWidth={2.6} />
        </button>
      </div>
    </div>
  )
}
