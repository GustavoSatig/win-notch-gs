import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, Copy, Plus, StickyNote, Trash2 } from 'lucide-react'
import { useConfirm } from '../hooks/use-confirm'
import { useEscBack } from '../hooks/use-esc-back'
import type { NotesActions } from '../hooks/use-notes'
import { useTypingField } from '../hooks/use-typing-field'
import { copyText } from '../lib/launcher'
import { MENU_DANGER } from '../lib/menu-confirm'
import { isBlank, isProblem, NOTE_COUNT_FROM, NOTE_TEXT_MAX, NOTES_MAX, noteTimeLabel, noteTitle, statusText } from '../lib/notes'
import type { NoteRow, NotesSnapshot } from '../lib/notes-store'

interface NotesViewProps {
  notes: NotesSnapshot
  actions: NotesActions
  /** hora de agora (ms), para "ontem" e "14:32" da lista */
  now: number
  /** volta para a Agora (‹ e Esc) */
  onBack: () => void
  /** digitando: o notch não fecha quando o mouse sai */
  onTyping: (typing: boolean) => void
}

const COPIED_MS = 1500

// Tela "Notas" dentro da aba Agora (como a Agenda e a Música): a lista à esquerda, o editor à direita.
// Sem botão Salvar: grava 500 ms depois da última tecla e na hora ao sair do campo, trocar de nota ou sair da tela (a espera mora em lib/notes-store.ts).
// Esc no campo grava e sai dele (o painel continua aberto); outro Esc volta à Agora, e outro fecha o notch
export function NotesView({ notes, actions, now, onBack, onTyping }: NotesViewProps) {
  const typing = useTypingField(onTyping)
  const confirm = useConfirm()
  useEscBack(true, onBack)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  // a escolhida, ou a mais recente (sem focar o campo); o rascunho de "Nova nota" não está em `rows`, mas está em `byId`
  const current: NoteRow | null = (selectedId ? notes.byId[selectedId] : undefined) ?? notes.rows[0] ?? null
  const currentId = current?.id ?? null

  const area = useRef<HTMLTextAreaElement>(null)
  const [focusAsk, setFocusAsk] = useState(0)
  useEffect(() => {
    if (focusAsk > 0) area.current?.focus()
  }, [focusAsk])

  // Sair da tela (inclusive fechar o painel): grava o que falta e some com o rascunho em branco
  const idRef = useRef<string | null>(null)
  useEffect(() => {
    idRef.current = currentId
  })
  useEffect(
    () => () => {
      if (idRef.current) actions.leave(idRef.current)
    },
    [actions],
  )

  const [copied, setCopied] = useState(false)
  const copiedTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(copiedTimer.current), [])

  const select = (id: string) => {
    if (id === currentId) return
    if (currentId) actions.leave(currentId)
    setSelectedId(id)
    setCopied(false)
  }

  const newNote = () => {
    const id = actions.newNote()
    if (!id) return
    if (currentId && currentId !== id) actions.leave(currentId)
    setSelectedId(id)
    setCopied(false)
    setFocusAsk((n) => n + 1)
  }

  const copy = () => {
    if (!current || isBlank(current.text)) return
    void copyText(current.text).then((ok) => {
      if (!ok) return
      setCopied(true)
      window.clearTimeout(copiedTimer.current)
      copiedTimer.current = window.setTimeout(() => setCopied(false), COPIED_MS)
    })
  }

  const trash = () => {
    if (!current) return
    const nothingToLose = current.fresh && isBlank(current.text)
    if (!confirm.press(`delete:${current.id}`, !nothingToLose)) return
    actions.remove(current.id)
    setSelectedId(notes.rows.find((row) => row.id !== current.id)?.id ?? null)
  }

  const armed = current !== null && confirm.armedId === `delete:${current.id}`
  const status = copied ? '' : current ? statusText(current.status) : ''
  const problem = current !== null && !copied && isProblem(current.status)

  return (
    <div data-part="notes-view" data-notes-view className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          title="Voltar para a Agora (Esc)"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
        >
          <ChevronLeft size={15} />
          Notas
        </button>
        {notes.loaded && !notes.failed && (
          <span data-part="notes-count" className="text-[11.5px] font-medium text-white/45 tabular-nums">
            {notes.count} {notes.count === 1 ? 'nota' : 'notas'}
          </span>
        )}
        <span className="flex-1" />
        <button
          type="button"
          data-part="notes-new"
          disabled={!notes.loaded || notes.failed || notes.full}
          title={notes.full ? `Já são ${NOTES_MAX}: apague alguma` : 'Nova nota'}
          onClick={newNote}
          className="flex h-6 items-center gap-1 rounded-full bg-white/[0.1] pr-3 pl-2 text-[11.5px] font-semibold text-white/85 transition enabled:hover:bg-white/[0.18] enabled:hover:text-white disabled:cursor-default disabled:opacity-40"
        >
          <Plus size={13} />
          Nova nota
        </button>
      </div>

      {notes.failed ? (
        <div data-part="notes-failed" className="grid min-h-0 flex-1 place-content-center justify-items-center gap-2 text-center">
          <p className="text-[12.5px] font-medium text-white/70">Não deu para ler as notas</p>
          <p className="text-[11.5px] text-white/40">O arquivo está em uso por outro programa.</p>
          <button type="button" onClick={actions.load} className="rounded-full bg-white/[0.1] px-3 py-1 text-[11.5px] font-semibold text-white/85 transition hover:bg-white/[0.18] hover:text-white">
            Tentar de novo
          </button>
        </div>
      ) : !notes.loaded ? (
        <p data-part="notes-loading" className="grid min-h-0 flex-1 place-content-center text-[12px] text-white/40">
          Carregando…
        </p>
      ) : !current ? (
        <div data-part="notes-empty" className="grid min-h-0 flex-1 place-content-center justify-items-center gap-3 text-center">
          <StickyNote size={22} className="text-white/25" />
          <p className="text-[12.5px] text-white/55">Nenhuma nota. Escreva aqui, ou digite &gt; nota na busca.</p>
          <button type="button" onClick={newNote} className="flex h-7 items-center gap-1 rounded-full bg-white/[0.1] pr-3.5 pl-2.5 text-[12px] font-semibold text-white/85 transition hover:bg-white/[0.18] hover:text-white">
            <Plus size={14} />
            Nova nota
          </button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-3">
          <ul data-part="notes-list" className="notch-scroll flex min-h-0 w-[38%] shrink-0 flex-col gap-0.5 overflow-y-auto pr-1">
            {notes.rows.length === 0 && <li className="px-2 py-1.5 text-[11.5px] text-white/35">Nenhuma nota ainda</li>}
            {notes.rows.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  data-note-item
                  aria-current={row.id === currentId}
                  onClick={() => select(row.id)}
                  className={`flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left transition ${row.id === currentId ? 'bg-white/[0.14]' : 'hover:bg-white/[0.07]'}`}
                >
                  {isProblem(row.status) && <span className="size-1.5 shrink-0 rounded-full bg-amber-300" title={statusText(row.status)} />}
                  <span className={`min-w-0 flex-1 truncate text-[12px] font-medium ${row.id === currentId ? 'text-white' : 'text-white/75'}`}>{noteTitle(row.text) || 'Nota em branco'}</span>
                  <span className="shrink-0 text-[10.5px] text-white/40 tabular-nums">{noteTimeLabel(row.updated, now)}</span>
                </button>
              </li>
            ))}
          </ul>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5">
            <textarea
              key={current.id}
              ref={area}
              data-part="notes-editor"
              value={current.text}
              maxLength={NOTE_TEXT_MAX}
              disabled={current.status === 'deleting'}
              aria-label="Texto da nota"
              placeholder="Escreva a nota…"
              spellCheck={false}
              onFocus={typing.onFocus}
              onBlur={() => {
                typing.onBlur()
                actions.flush(current.id)
                actions.settle()
              }}
              onChange={(event) => actions.setText(current.id, event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return
                event.stopPropagation() // Esc no campo: grava e sai dele; o painel continua aberto
                actions.flush(current.id)
                event.currentTarget.blur()
              }}
              className="notch-scroll min-h-0 flex-1 resize-none rounded-xl bg-white/[0.06] px-3 py-2.5 text-[12.5px] leading-[18px] text-white/90 outline-none transition placeholder:text-white/30 focus:bg-white/[0.09] focus:ring-1 focus:ring-white/20"
            />
            <div className="flex h-6 shrink-0 items-center gap-2">
              <span data-part="notes-status" aria-live="polite" className={`min-w-0 flex-1 truncate text-[11px] ${problem ? 'text-amber-300' : 'text-white/45'}`}>
                {copied ? 'Copiado' : status}
              </span>
              {current.text.length >= NOTE_COUNT_FROM && (
                <span data-part="notes-counter" className={`shrink-0 text-[10.5px] tabular-nums ${current.text.length >= NOTE_TEXT_MAX ? 'text-rose-300' : 'text-white/40'}`}>
                  {current.text.length.toLocaleString('pt-BR')} / {NOTE_TEXT_MAX.toLocaleString('pt-BR')}
                </span>
              )}
              <button
                type="button"
                data-part="notes-copy"
                title="Copiar o texto"
                aria-label="Copiar o texto da nota"
                disabled={isBlank(current.text)}
                onClick={copy}
                className="grid size-6 shrink-0 place-items-center rounded-full text-white/60 transition enabled:hover:bg-white/10 enabled:hover:text-white disabled:opacity-30"
              >
                <Copy size={13} />
              </button>
              <button
                type="button"
                data-part="notes-trash"
                title={armed ? 'Apagar? Clique de novo' : 'Apagar a nota'}
                aria-label={armed ? 'Apagar a nota: clique de novo para confirmar' : 'Apagar a nota'}
                onClick={trash}
                onMouseLeave={() => confirm.cancelIf(`delete:${current.id}`)}
                className={`flex h-6 shrink-0 items-center justify-center rounded-full transition ${armed ? `${MENU_DANGER} gap-1 px-2 text-[11px] font-semibold` : 'size-6 text-white/60 hover:bg-white/10 hover:text-white'}`}
              >
                <Trash2 size={13} />
                {armed && 'Apagar?'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
