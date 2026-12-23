import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRightLeft, ArrowUp, ClipboardPaste, CornerDownLeft, ListOrdered, Plus, Shuffle, Trash2 } from 'lucide-react'
import { countWithText, groupQueue, targetLabel, type QueueItem, type QueueSection, type QueueTarget } from '../lib/queue'
import type { QueueActions } from '../hooks/use-queue'
import { useRemote } from '../hooks/use-remote'
import { activeElementAny } from '../lib/surface-docs'
import { useKeyboardSender } from '../hooks/use-surface-window'
import type { ClaudeSessionOrigin } from '../lib/integration'
import { TargetChip, TargetMenu } from './queue-target'

interface QueueTabProps {
  items: QueueItem[]
  /** sessões do Claude Code que podem receber itens */
  targets: QueueTarget[]
  actions: QueueActions
  /** projeto da sessão mais recente do Claude (para focar o VS Code certo) */
  project: string
  /** origem da sessão mais recente (para focar o app certo: VS Code ou Claude Desktop) */
  origin?: ClaudeSessionOrigin
  /** "Oferecer a fila quando a sessão termina" ligado nos Ajustes */
  autoSend: boolean
  /** digitando: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
}

// Lista de destinos aberta: para o próximo item a adicionar ou para um item já na fila
type Picker = { kind: 'new' } | { kind: 'item'; id: string } | null

// Celular: o campo só limpa quando o PC devolveu o item na lista; sem isso em 5 s o texto fica e avisa
const REMOTE_TEXT_MAX = 2000
const REMOTE_CONFIRM_MS = 5000
const REMOTE_FAILED = 'Não chegou ao PC. Tente de novo.'

// Aba Fila: anota prompts para mandar ao Claude depois, agrupados por sessão de destino
// Clicar num item copia e traz o VS Code para frente; com a opção ligada, o notch oferece o próximo quando a sessão termina
// No celular (useRemote): uma coluna, sem "Colar" nem "Usar" (mexem na área de transferência e nas janelas do PC), Enter quebra linha e o campo só limpa com o item de volta
export function QueueTab({ items, targets, actions, project, origin = 'unknown', autoSend, onTyping }: QueueTabProps) {
  const remote = useRemote()
  const [text, setText] = useState('')
  const [draft, setDraft] = useState<{ text: string; before: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [target, setTarget] = useState('')
  const [picker, setPicker] = useState<Picker>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const keyboardOn = useRef(false)
  const sendKeyboard = useKeyboardSender()
  const offTimer = useRef<number | undefined>(undefined)

  // Sessão escolhida fechou: volta para "qualquer sessão"
  const addTarget = targets.some((t) => t.id === target) ? target : ''
  const sections = useMemo(() => groupQueue(items, targets), [items, targets])

  // Teclado do notch: liga ao focar o campo; desliga só se o foco não voltar logo
  // (ativar a janela faz o campo perder e ganhar o foco de novo)
  const keyboardOnFocus = () => {
    window.clearTimeout(offTimer.current)
    if (keyboardOn.current) return
    keyboardOn.current = true
    onTyping(true)
    sendKeyboard(true)
  }
  const keyboardOnBlur = () => {
    window.clearTimeout(offTimer.current)
    offTimer.current = window.setTimeout(() => {
      if (activeElementAny() === inputRef.current) return
      keyboardOn.current = false
      onTyping(false)
      sendKeyboard(false)
    }, 200)
  }

  // Saiu da aba com o teclado ligado: desliga
  useEffect(
    () => () => {
      window.clearTimeout(offTimer.current)
      if (keyboardOn.current) {
        onTyping(false)
        sendKeyboard(false)
      }
    },
    [onTyping, sendKeyboard],
  )

  // Celular: o item voltou na lista espelhada (mais itens com aquele texto que antes do envio) = chegou ao PC, o campo limpa
  if (draft && countWithText(items, draft.text) > draft.before) {
    if (text === draft.text) setText('')
    setDraft(null)
  }
  // Celular: 5 s sem o item voltar = não chegou; o texto fica no campo
  useEffect(() => {
    if (!draft) return
    const timer = window.setTimeout(() => {
      setDraft(null)
      setFailed(true)
    }, REMOTE_CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [draft])

  const add = () => {
    if (!text.trim()) return
    actions.add(text, addTarget)
    if (remote) {
      setFailed(false)
      setDraft({ text, before: countWithText(items, text) })
      return
    }
    setText('')
  }
  // "+" da seção: o próximo item vai para ela
  const addTo = (session: string) => {
    setTarget(session)
    inputRef.current?.focus()
  }

  const closePicker = useCallback(() => setPicker(null), [])
  const pickedItem = picker?.kind === 'item' ? items.find((i) => i.id === picker.id) : undefined
  const projectOf = (item: QueueItem) => targets.find((t) => t.id === item.session)?.project ?? project
  const originOf = (item: QueueItem) => targets.find((t) => t.id === item.session)?.origin ?? origin

  const newMenu = picker?.kind === 'new' && (
    <TargetMenu
      targets={targets}
      value={addTarget}
      onPick={(session) => {
        setTarget(session)
        setPicker(null)
      }}
      onClose={closePicker}
    />
  )
  const itemMenu = pickedItem && (
    <TargetMenu
      targets={targets}
      value={targets.some((t) => t.id === pickedItem.session) ? pickedItem.session : ''}
      subject={pickedItem.text}
      onPick={(session) => {
        actions.target(pickedItem.id, session)
        setPicker(null)
      }}
      onClose={closePicker}
    />
  )

  return (
    <div className={remote ? 'relative flex min-h-0 flex-1 flex-col gap-3' : 'grid min-h-0 flex-1 grid-cols-[1fr_1.25fr] gap-3'}>
      <section className={`card relative flex min-w-0 flex-col gap-2 py-3 ${remote ? 'shrink-0' : ''}`}>
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            if (remote) setFailed(false)
          }}
          ref={inputRef}
          onFocus={remote ? undefined : keyboardOnFocus}
          onBlur={remote ? undefined : keyboardOnBlur}
          onKeyDown={
            remote
              ? undefined
              : (event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    add()
                  }
                }
          }
          maxLength={remote ? REMOTE_TEXT_MAX : undefined}
          rows={remote ? 3 : undefined}
          placeholder={remote ? 'Próximo prompt para o Claude…' : 'Próximo prompt para o Claude… (Enter adiciona, Shift+Enter quebra linha)'}
          className={`notch-scroll resize-none rounded-xl bg-white/[0.05] px-3 py-2 leading-snug text-white/90 outline-none placeholder:text-white/30 focus:bg-white/[0.08] focus:ring-1 focus:ring-white/20 ${
            remote ? 'h-24 shrink-0 text-base' : 'min-h-0 flex-1 text-[12.5px]'
          }`}
        />
        <div className="flex min-w-0 items-center gap-1.5 px-1">
          <span className="shrink-0 text-[10.5px] text-white/35">Para</span>
          <TargetChip label={targetLabel(targets, addTarget)} any={!addTarget} title="Sessão que recebe o próximo item" onClick={() => setPicker({ kind: 'new' })} />
        </div>
        {remote && failed && (
          <p role="status" className="px-1 text-[11.5px] text-amber-300">
            {REMOTE_FAILED}
          </p>
        )}
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={add}
            disabled={!text.trim() || draft !== null}
            className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/[0.12] text-[12px] font-semibold text-white transition hover:bg-white/[0.2] disabled:opacity-40"
          >
            <Plus size={14} />
            {draft ? 'Enviando…' : 'Adicionar'}
          </button>
          {!remote && (
            <button
              type="button"
              onClick={() => actions.paste(addTarget)}
              title="Adiciona o que estiver copiado"
              className="flex h-7 items-center justify-center gap-1.5 rounded-full bg-white/[0.07] px-3 text-[12px] font-semibold text-white/80 transition hover:bg-white/[0.14] hover:text-white"
            >
              <ClipboardPaste size={14} />
              Colar
            </button>
          )}
        </div>
        {!remote && newMenu}
      </section>

      <section className={`card relative flex min-h-0 min-w-0 flex-col py-2.5 ${remote ? 'flex-1' : ''}`}>
        <p className="mb-1 flex items-center gap-1.5 px-1 text-[11.5px] font-semibold text-white/60">
          <ListOrdered size={13} />
          Na fila
          <span className="text-white/35">{items.length || ''}</span>
        </p>
        {items.length === 0 && targets.length === 0 ? (
          <div className="grid flex-1 place-items-center px-4 text-center text-[11.5px] leading-snug text-white/40">
            {remote
              ? autoSend
                ? 'Anote aqui o que mandar depois. Quando a sessão de destino terminar, o notch do PC pergunta se roda o próximo dela.'
                : 'Anote aqui o que mandar depois. Quando o Claude terminar, você manda pelo PC.'
              : autoSend
                ? 'Anote aqui o que mandar depois. Quando a sessão de destino terminar, o notch pergunta se roda o próximo dela; de qualquer sessão, um clique copia e abre o VS Code.'
                : 'Anote aqui o que mandar depois. Quando o Claude terminar, o notch mostra o próximo e um clique copia e abre o VS Code.'}
          </div>
        ) : (
          <div className="notch-scroll -mr-1.5 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1.5">
            {sections.map((section) => (
              <SectionBlock
                key={section.id || 'any'}
                section={section}
                remote={remote}
                selected={section.id === addTarget}
                onAddHere={() => addTo(section.id)}
                onUse={(item) => actions.use(item.id, projectOf(item), originOf(item))}
                openLabel={(item) => (originOf(item) === 'desktop' ? 'Copiar e abrir o Claude Desktop' : 'Copiar e abrir o VS Code')}
                onMove={(item) => setPicker({ kind: 'item', id: item.id })}
                onUp={(item) => actions.up(item.id)}
                onRemove={(item) => actions.remove(item.id)}
              />
            ))}
          </div>
        )}
        {!remote && itemMenu}
      </section>
      {/* celular: a lista de destinos cobre a tela da fila inteira (o cartão do campo é pequeno) */}
      {remote && (newMenu || itemMenu)}
    </div>
  )
}

interface SectionBlockProps {
  section: QueueSection
  /** celular: sem clique no item (Usar mexe no PC) e com os ícones sempre à vista */
  remote: boolean
  /** é o destino escolhido para o próximo item */
  selected: boolean
  onAddHere: () => void
  onUse: (item: QueueItem) => void
  /** dica do clique no item (depende do app que abre) */
  openLabel: (item: QueueItem) => string
  onMove: (item: QueueItem) => void
  onUp: (item: QueueItem) => void
  onRemove: (item: QueueItem) => void
}

// Uma sessão (ou "qualquer sessão") com os itens dela; o cabeçalho inteiro escolhe a seção para o próximo item
function SectionBlock({ section, remote, selected, onAddHere, onUse, openLabel, onMove, onUp, onRemove }: SectionBlockProps) {
  return (
    <div>
      <button
        type="button"
        onClick={onAddHere}
        title="Adicionar nesta sessão"
        className={`group/h flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition hover:bg-white/[0.05] ${selected ? 'bg-white/[0.04]' : ''}`}
      >
        <span className="grid size-4 shrink-0 place-items-center">
          {section.id ? <span className={`size-2 rounded-full ${section.working ? 'bg-sky-400' : 'bg-white/25'}`} /> : <Shuffle size={12} className="text-white/45" />}
        </span>
        <span className="min-w-0 flex-1 truncate text-[12px]">
          <span className="font-semibold text-white/85">{section.label}</span>
          <span className="text-white/35"> · {section.detail}</span>
        </span>
        <span className="shrink-0 text-[11px] text-white/40 tabular-nums">{section.items.length || ''}</span>
        <Plus size={13} className={`shrink-0 transition ${selected ? 'text-emerald-300' : 'text-white/35 group-hover/h:text-white/80'}`} />
      </button>
      {section.items.length > 0 && (
        <ol className="mt-0.5 space-y-0.5 pl-3">
          {section.items.map((item, index) => (
            <li key={item.id}>
              <div
                role={remote ? undefined : 'button'}
                tabIndex={remote ? undefined : 0}
                onClick={remote ? undefined : () => onUse(item)}
                onKeyDown={remote ? undefined : (event) => event.key === 'Enter' && onUse(item)}
                title={remote ? undefined : openLabel(item)}
                className={`group flex w-full items-start gap-2 rounded-xl px-2 py-1 text-left transition hover:bg-white/[0.06] ${remote ? '' : 'cursor-pointer'}`}
              >
                <span className="mt-px w-3.5 shrink-0 text-[11px] font-semibold text-white/35 tabular-nums">{index + 1}</span>
                <span className={`min-w-0 flex-1 text-[12px] leading-snug break-words whitespace-pre-line text-white/85 ${remote ? 'line-clamp-3' : 'line-clamp-2'}`}>{item.text}</span>
                <span className={`flex shrink-0 items-center gap-0.5 transition ${remote ? '' : 'opacity-60 group-hover:opacity-100'}`}>
                  {!remote && <CornerDownLeft size={13} className="mx-1 text-emerald-300" />}
                  <IconButton title="Mudar a sessão de destino" onClick={() => onMove(item)}>
                    <ArrowRightLeft size={13} />
                  </IconButton>
                  {index > 0 && (
                    <IconButton title="Subir" onClick={() => onUp(item)}>
                      <ArrowUp size={13} />
                    </IconButton>
                  )}
                  <IconButton title="Tirar da fila" onClick={() => onRemove(item)} danger>
                    <Trash2 size={13} />
                  </IconButton>
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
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
