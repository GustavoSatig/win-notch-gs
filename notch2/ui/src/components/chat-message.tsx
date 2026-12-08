import { useEffect, useState } from 'react'
import { Check, Copy, RotateCcw } from 'lucide-react'
import { errorText, formatDuration, formatTokens, inputTokens, modelLabel, parseChatMarkdown, type ChatBlock, type ChatErrorKind, type ChatMessage, type ChatSpan } from '../lib/chat'

const COPIED_MS = 1500

function Spans({ spans }: { spans: ChatSpan[] }) {
  return (
    <>
      {spans.map((s, i) =>
        s.kind === 'bold' ? (
          <strong key={i} className="font-semibold text-white">
            {s.text}
          </strong>
        ) : s.kind === 'code' ? (
          <code key={i} className="rounded bg-white/[0.09] px-1 font-mono text-[11.5px] text-white/90">
            {s.text}
          </code>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  )
}

function Block({ block }: { block: ChatBlock }) {
  if (block.kind === 'code')
    return <pre className="notch-scroll overflow-x-auto rounded-lg bg-black/30 px-2 py-1.5 font-mono text-[11px] leading-[15px] whitespace-pre text-white/80">{block.text}</pre>
  if (block.kind === 'heading')
    return (
      <p className="font-semibold text-white">
        <Spans spans={block.spans} />
      </p>
    )
  if (block.kind === 'item')
    return (
      <p className="flex gap-1.5 pl-1">
        <span className="shrink-0 text-white/45 tabular-nums">{block.marker}</span>
        <span className="min-w-0">
          <Spans spans={block.spans} />
        </span>
      </p>
    )
  return (
    <p className="whitespace-pre-wrap">
      <Spans spans={block.spans} />
    </p>
  )
}

/** Texto da resposta em markdown simples (sem HTML nem link) */
export function ChatAnswerText({ text }: { text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 break-words">
      {parseChatMarkdown(text).map((b, i) => (
        <Block key={i} block={b} />
      ))}
    </div>
  )
}

interface ChatMessageProps {
  message: ChatMessage
  /** copiar esta mensagem (o host copia o texto guardado) */
  onCopy?: () => void
  /** "Tentar de novo" num erro (manda a pergunta anterior outra vez); undefined = sem o botão */
  onRetry?: () => void
}

// Balão de uma mensagem: pergunta à direita; resposta à esquerda com "Sonnet · 2,1 mil tokens · 4 s" e copiar; erro em vermelho
export function ChatMessageBubble({ message, onCopy, onRetry }: ChatMessageProps) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])

  if (message.role === 'user')
    return (
      <div className="flex justify-end pl-10">
        <p className="rounded-2xl rounded-br-md bg-white/[0.11] px-3 py-1.5 text-[12.5px] leading-[17px] break-words whitespace-pre-wrap text-white/90">{message.text}</p>
      </div>
    )

  const meta = [
    modelLabel(message.model),
    message.tokens ? `${formatTokens(inputTokens(message.tokens) + message.tokens.output)} tokens` : '',
    message.durationMs !== null ? formatDuration(message.durationMs) : '',
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-1 pr-6">
      {message.error ? (
        <ChatErrorLine kind={message.error} partial={message.text} onRetry={onRetry} />
      ) : (
        <div className="text-[12.5px] leading-[17px] text-white/85">
          <ChatAnswerText text={message.text} />
        </div>
      )}
      {!message.error && (
        <div className="flex items-center gap-2 text-[10.5px] text-white/35">
          <span className="truncate">{meta.join(' · ')}</span>
          {onCopy && (
            <button
              type="button"
              title="Copiar a resposta"
              aria-label="Copiar a resposta"
              onClick={() => {
                onCopy()
                setCopied(true)
              }}
              className="grid size-5 place-items-center rounded-full transition hover:bg-white/10 hover:text-white/80"
            >
              {copied ? <Check size={11} /> : <Copy size={11} />}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Linha de erro (resposta que não veio) com "Tentar de novo" */
export function ChatErrorLine({ kind, partial, onRetry }: { kind: ChatErrorKind; partial?: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col gap-1">
      {partial ? (
        <div className="text-[12.5px] leading-[17px] text-white/60">
          <ChatAnswerText text={partial} />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-rose-300/90">
        <span>{errorText(kind)}</span>
        {onRetry && (
          <button type="button" onClick={onRetry} className="flex h-5 items-center gap-1 rounded-full bg-white/[0.08] px-2 text-[11px] font-medium text-white/75 transition hover:bg-white/[0.16] hover:text-white">
            <RotateCcw size={10} />
            Tentar de novo
          </button>
        )}
      </div>
    </div>
  )
}
