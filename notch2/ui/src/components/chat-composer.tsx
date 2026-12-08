import { useLayoutEffect, type RefObject } from 'react'
import { ArrowUp, Square } from 'lucide-react'
import { useTypingField } from '../hooks/use-typing-field'

// Tamanhos do campo: 1 a 4 linhas; o contador aparece acima de COUNT_FROM e fica vermelho acima de CHAT_TEXT_MAX
const LINE_H = 17
const PAD_Y = 12
const MAX_LINES = 4
const COUNT_FROM = 6000
export const CHAT_TEXT_MAX = 8000

interface ChatComposerProps {
  value: string
  onChange: (text: string) => void
  /** envio (undefined = desligado) */
  onSend?: () => void
  /** resposta rodando: o botão vira Parar e o Enter não envia */
  running?: boolean
  onStop?: () => void
  /** digitando: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
  inputRef: RefObject<HTMLTextAreaElement | null>
}

// Campo de digitar do chat: Enter envia, Shift+Enter quebra a linha; durante a composição (IME) o Enter não envia
export function ChatComposer({ value, onChange, onSend, running = false, onStop, onTyping, inputRef }: ChatComposerProps) {
  const typing = useTypingField(onTyping)
  const canSend = Boolean(onSend) && !running && value.trim().length > 0 && value.length <= CHAT_TEXT_MAX

  // Cresce com o texto até 4 linhas (depois rola)
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, LINE_H * MAX_LINES + PAD_Y)}px`
  }, [value, inputRef])

  const send = () => {
    if (canSend) onSend?.()
  }

  return (
    <div className="flex shrink-0 flex-col gap-1">
      {value.length > COUNT_FROM && (
        <span className={`self-end px-1 text-[10.5px] tabular-nums ${value.length > CHAT_TEXT_MAX ? 'text-rose-300' : 'text-white/40'}`}>
          {value.length.toLocaleString('pt-BR')} / {CHAT_TEXT_MAX.toLocaleString('pt-BR')}
        </span>
      )}
      <div className="flex items-end gap-1.5 rounded-2xl bg-white/[0.06] py-1 pr-1 pl-3 transition focus-within:bg-white/[0.09] focus-within:ring-1 focus-within:ring-white/20">
        <textarea
          ref={inputRef}
          value={value}
          rows={1}
          aria-label="Mensagem para o chat"
          placeholder="Pergunte algo… (Enter envia, Shift+Enter quebra linha)"
          spellCheck={false}
          onFocus={typing.onFocus}
          onBlur={typing.onBlur}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            send()
          }}
          style={{ lineHeight: `${LINE_H}px` }}
          className="notch-scroll min-w-0 flex-1 resize-none bg-transparent py-[6px] text-[12.5px] text-white/90 outline-none placeholder:text-white/30"
        />
        {running && onStop ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Parar"
            title="Parar a resposta"
            className="mb-px grid size-7 shrink-0 place-items-center rounded-full bg-white/[0.85] text-black transition hover:bg-white"
          >
            <Square size={10} fill="currentColor" />
          </button>
        ) : (
          <button
            type="button"
            onClick={send}
            disabled={!canSend}
            aria-label="Enviar"
            title={onSend ? 'Enviar (Enter)' : 'Chat indisponível'}
            className="mb-px grid size-7 shrink-0 place-items-center rounded-full bg-white/[0.14] text-white transition enabled:hover:bg-white/[0.24] disabled:cursor-default disabled:opacity-35"
          >
            <ArrowUp size={15} />
          </button>
        )}
      </div>
    </div>
  )
}
