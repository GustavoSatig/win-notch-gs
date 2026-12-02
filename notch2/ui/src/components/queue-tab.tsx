import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUp, ClipboardPaste, CornerDownLeft, ListOrdered, Plus, Trash2 } from 'lucide-react'
import type { QueueItem } from '../lib/queue'
import type { QueueActions } from '../hooks/use-queue'

interface QueueTabProps {
  items: QueueItem[]
  actions: QueueActions
  /** projeto da sessão mais recente do Claude (para focar o VS Code certo) */
  project: string
  /** digitando: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
}

// Aba Fila: anota prompts para mandar ao Claude depois; clicar num item copia e traz o VS Code para frente
export function QueueTab({ items, actions, project, onTyping }: QueueTabProps) {
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const keyboardOn = useRef(false)
  const offTimer = useRef<number | undefined>(undefined)

  // Teclado do notch: liga ao focar o campo; desliga só se o foco não voltar logo
  // (ativar a janela faz o campo perder e ganhar o foco de novo)
  const keyboardOnFocus = () => {
    window.clearTimeout(offTimer.current)
    if (keyboardOn.current) return
    keyboardOn.current = true
    onTyping(true)
    actions.keyboard(true)
  }
  const keyboardOnBlur = () => {
    window.clearTimeout(offTimer.current)
    offTimer.current = window.setTimeout(() => {
      if (document.hasFocus() && document.activeElement === inputRef.current) return
      keyboardOn.current = false
      onTyping(false)
      actions.keyboard(false)
    }, 200)
  }

  // Saiu da aba com o teclado ligado: desliga
  useEffect(
    () => () => {
      window.clearTimeout(offTimer.current)
      if (keyboardOn.current) {
        onTyping(false)
        actions.keyboard(false)
      }
    },
    [actions, onTyping],
  )

  const add = () => {
    if (!text.trim()) return
    actions.add(text)
    setText('')
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.25fr] gap-3">
      <section className="card flex min-w-0 flex-col gap-2 py-3">
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          ref={inputRef}
          onFocus={keyboardOnFocus}
          onBlur={keyboardOnBlur}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              add()
            }
          }}
          placeholder="Próximo prompt para o Claude… (Enter adiciona, Shift+Enter quebra linha)"
          className="notch-scroll min-h-0 flex-1 resize-none rounded-xl bg-white/[0.05] px-3 py-2 text-[12.5px] leading-snug text-white/90 outline-none placeholder:text-white/30 focus:bg-white/[0.08] focus:ring-1 focus:ring-white/20"
        />
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={add}
            disabled={!text.trim()}
            className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/[0.12] text-[12px] font-semibold text-white transition hover:bg-white/[0.2] disabled:opacity-40"
          >
            <Plus size={14} />
            Adicionar
          </button>
          <button
            type="button"
            onClick={actions.paste}
            title="Adiciona o que estiver copiado"
            className="flex h-7 items-center justify-center gap-1.5 rounded-full bg-white/[0.07] px-3 text-[12px] font-semibold text-white/80 transition hover:bg-white/[0.14] hover:text-white"
          >
            <ClipboardPaste size={14} />
            Colar
          </button>
        </div>
      </section>

      <section className="card flex min-h-0 min-w-0 flex-col py-2.5">
        <p className="mb-1 flex items-center gap-1.5 px-1 text-[11.5px] font-semibold text-white/60">
          <ListOrdered size={13} />
          Na fila
          <span className="text-white/35">{items.length || ''}</span>
        </p>
        {items.length === 0 ? (
          <div className="grid flex-1 place-items-center px-4 text-center text-[11.5px] leading-snug text-white/40">
            Anote aqui o que mandar depois. Quando o Claude terminar, o notch mostra o próximo e um clique copia e abre o VS Code.
          </div>
        ) : (
          <ol className="notch-scroll -mr-1.5 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1.5">
            {items.map((item, index) => (
              <li key={item.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => actions.use(item.id, project)}
                  onKeyDown={(event) => event.key === 'Enter' && actions.use(item.id, project)}
                  title="Copiar e abrir o VS Code"
                  className="group flex w-full cursor-pointer items-start gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/[0.06]"
                >
                  <span className="mt-px w-3.5 shrink-0 text-[11px] font-semibold text-white/35 tabular-nums">{index + 1}</span>
                  <span className="line-clamp-2 min-w-0 flex-1 text-[12px] leading-snug break-words whitespace-pre-line text-white/85">{item.text}</span>
                  <span className="flex shrink-0 items-center gap-0.5 opacity-60 transition group-hover:opacity-100">
                    <CornerDownLeft size={13} className="mx-1 text-emerald-300" />
                    {index > 0 && (
                      <IconButton title="Subir" onClick={() => actions.up(item.id)}>
                        <ArrowUp size={13} />
                      </IconButton>
                    )}
                    <IconButton title="Tirar da fila" onClick={() => actions.remove(item.id)} danger>
                      <Trash2 size={13} />
                    </IconButton>
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

function IconButton({ title, onClick, danger = false, children }: { title: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className={`grid size-6 place-items-center rounded-full text-white/55 transition hover:bg-white/10 ${danger ? 'hover:text-rose-300' : 'hover:text-white'}`}
    >
      {children}
    </button>
  )
}
