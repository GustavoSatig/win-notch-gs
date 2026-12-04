import { useEffect, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, ClipboardPaste, LoaderCircle, Plus, TriangleAlert, Unlink } from 'lucide-react'
import { AGENDA_COLORS, COLOR_IDS, colorOf, fetchedLabel, type AgendaCalendar, type AgendaColor, type AgendaError, type AgendaState } from '../lib/agenda'
import type { AgendaActions } from '../hooks/use-agenda'
import { useTypingField } from '../hooks/use-typing-field'

const NAME_MAX = 30
const CONFIRM_MS = 3000 // "Desconectar?" volta ao normal se não confirmar

const ADD_ERRORS: Record<AgendaError, string> = {
  invalid: 'O que está copiado não é um link de agenda (https ou webcal). Copie o link iCal/ICS de novo.',
  duplicate: 'Essa agenda já está conectada.',
  full: 'Chegou no máximo de agendas. Desconecte uma para adicionar outra.',
  download: 'Não deu para baixar (sem internet ou link desativado).',
  format: 'O link não devolveu uma agenda iCal.',
}
const CALENDAR_ERRORS = {
  download: 'Não baixou: mostrando a última cópia',
  format: 'O link não devolve mais uma agenda iCal',
}

/** Status de uma agenda: "Atualizada há 3 min", "Atualizando…" ou o erro (nunca o link) */
function calendarStatus(c: AgendaCalendar, now: Date) {
  if (c.loading) return { text: 'Atualizando…', error: false }
  if (c.error) return { text: CALENDAR_ERRORS[c.error], error: true }
  return { text: fetchedLabel(c.fetchedAt, now) ?? 'Ainda sem cópia', error: false }
}

export function ErrorLine({ text }: { text: string }) {
  return (
    <p className="flex gap-1.5 px-1 text-[10.5px] leading-snug text-amber-200/90">
      <TriangleAlert size={11} className="mt-px shrink-0" />
      {text}
    </p>
  )
}

function Title({ text, onBack, children }: { text: string; onBack?: () => void; children?: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-center gap-1 px-1">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          className="-ml-1 flex h-6 items-center gap-0.5 rounded-full pr-2 pl-0.5 text-[12.5px] font-semibold text-white transition hover:bg-white/10"
        >
          <ChevronLeft size={14} />
          {text}
        </button>
      ) : (
        <span className="text-[12.5px] font-semibold text-white">{text}</span>
      )}
      <span className="flex-1" />
      {children}
    </div>
  )
}

// Lista das agendas conectadas: cor, nome e status; clicar edita
export function AgendaList({ agenda, now, onBack, onAdd, onEdit }: { agenda: AgendaState; now: Date; onBack: () => void; onAdd: () => void; onEdit: (id: string) => void }) {
  const full = agenda.calendars.length >= agenda.max
  return (
    <>
      <Title text="Agendas" onBack={onBack}>
        <span className="mr-1 text-[10.5px] text-white/35 tabular-nums">
          {agenda.calendars.length}/{agenda.max}
        </span>
        <button
          type="button"
          onClick={onAdd}
          disabled={full}
          title={full ? 'Chegou no máximo de agendas' : 'Adicionar agenda'}
          className="flex h-6 items-center gap-1 rounded-full bg-white/[0.1] px-2.5 text-[11px] font-semibold text-white/85 transition hover:bg-white/[0.18] disabled:opacity-40"
        >
          <Plus size={12} />
          Adicionar
        </button>
      </Title>
      <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
        {agenda.calendars.map((c) => {
          const status = calendarStatus(c, now)
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onEdit(c.id)}
              title="Renomear, trocar a cor ou desconectar"
              className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-[5px] text-left transition hover:bg-white/[0.06]"
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(c.color) }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium text-white/90">{c.name}</span>
                <span className={`flex items-center gap-1 truncate text-[10.5px] ${status.error ? 'text-amber-200/85' : 'text-white/40'}`}>
                  {c.loading && <LoaderCircle size={10} className="shrink-0 animate-spin" />}
                  {status.error && <TriangleAlert size={10} className="shrink-0" />}
                  <span className="truncate">{status.text}</span>
                </span>
              </span>
              <ChevronRight size={13} className="shrink-0 text-white/30" />
            </button>
          )
        })}
      </div>
    </>
  )
}

// Bolinhas da paleta fixa
function ColorPicker({ value, onChange }: { value: AgendaColor; onChange: (c: AgendaColor) => void }) {
  return (
    <div className="flex gap-1.5">
      {COLOR_IDS.map((id) => (
        <button
          key={id}
          type="button"
          title={id}
          onClick={() => onChange(id)}
          className={`grid size-[18px] place-items-center rounded-full transition hover:scale-110 ${value === id ? 'ring-2 ring-white/80 ring-offset-1 ring-offset-[#15151d]' : ''}`}
          style={{ background: AGENDA_COLORS[id] }}
        >
          {value === id && <Check size={11} strokeWidth={3} className="text-black/70" />}
        </button>
      ))}
    </div>
  )
}

interface AgendaFormProps {
  agenda: AgendaState
  /** agenda sendo editada; sem ela = adicionar */
  calendar?: AgendaCalendar
  actions: AgendaActions
  onTyping: (typing: boolean) => void
  /** voltar (sem ela: primeira agenda, não tem para onde voltar) */
  onBack?: () => void
  onDone: () => void
}

// Adicionar (nome, cor e colar o link) ou editar (renomear, trocar cor, desconectar)
export function AgendaForm({ agenda, calendar, actions, onTyping, onBack, onDone }: AgendaFormProps) {
  const used = new Set(agenda.calendars.map((c) => c.color))
  const [name, setName] = useState(calendar?.name ?? '')
  const [color, setColor] = useState<AgendaColor>(calendar?.color ?? COLOR_IDS.find((c) => !used.has(c)) ?? 'sky')
  const [waiting, setWaiting] = useState<number | null>(null)
  const [confirm, setConfirm] = useState(false)
  const typing = useTypingField(onTyping)

  // Resultado do "Colar link e adicionar" (o host devolve o mesmo número): deu certo volta; deu erro mostra
  const result = waiting !== null && agenda.addResult?.seq === waiting ? agenda.addResult : null
  const error = result?.error ?? null
  const added = Boolean(result && !result.error)
  useEffect(() => {
    if (added) onDone()
  }, [added, onDone])

  useEffect(() => {
    if (!confirm) return
    const timer = window.setTimeout(() => setConfirm(false), CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [confirm])

  const busy = waiting !== null && !result
  const add = () => setWaiting(actions.add(name, color))
  const save = () => {
    if (!calendar) return
    actions.edit(calendar.id, name.trim() || calendar.name, color)
    onDone()
  }

  return (
    <>
      <Title text={calendar ? 'Editar agenda' : agenda.calendars.length ? 'Adicionar agenda' : 'Conectar uma agenda'} onBack={onBack} />
      <div className="notch-scroll -mr-1.5 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1.5">
        <div className="flex items-center gap-2 px-1">
          <input
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            onFocus={typing.onFocus}
            onBlur={typing.onBlur}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (calendar) save()
                else if (!busy) add()
              }
            }}
            placeholder={agenda.calendars.length ? 'Nome (ex.: Trabalho)' : 'Nome (ex.: Pessoal)'}
            className="h-7 min-w-0 flex-1 rounded-lg bg-white/[0.06] px-2.5 text-[12px] text-white/90 outline-none placeholder:text-white/30 focus:bg-white/[0.09] focus:ring-1 focus:ring-white/20"
          />
        </div>
        <div className="px-1">
          <ColorPicker value={color} onChange={setColor} />
        </div>

        {calendar ? (
          <div className="flex items-center gap-2 px-1 pt-1">
            <button
              type="button"
              onClick={save}
              className="flex h-7 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95"
            >
              <Check size={13} />
              Salvar
            </button>
            <span className="flex-1" />
            {confirm ? (
              <button
                type="button"
                onClick={() => {
                  setConfirm(false)
                  actions.remove(calendar.id)
                  onDone()
                }}
                className="h-7 rounded-full bg-rose-500/20 px-3 text-[12px] font-semibold text-rose-200 transition hover:bg-rose-500/30"
              >
                Desconectar?
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirm(true)}
                title="Apaga o link desta agenda deste note"
                className="flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-white/60 transition hover:bg-white/10 hover:text-rose-200"
              >
                <Unlink size={13} />
                Desconectar
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 px-1">
              <button
                type="button"
                onClick={add}
                disabled={busy || agenda.adding}
                className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95 disabled:opacity-60"
              >
                {busy ? <LoaderCircle size={13} className="animate-spin" /> : <ClipboardPaste size={13} />}
                {busy ? 'Conferindo…' : 'Colar link e adicionar'}
              </button>
              <span className="text-[10px] leading-tight text-white/30">Só leitura. O link fica só neste note.</span>
            </div>
            {error && <ErrorLine text={ADD_ERRORS[error]} />}
            <ul className="flex flex-col gap-0.5 px-1 text-[10.5px] leading-snug text-white/45">
              <li>
                <b className="font-semibold text-white/65">Google:</b> Configurações → clique na agenda → “Endereço secreto no formato iCal”.
              </li>
              <li>
                <b className="font-semibold text-white/65">Outlook:</b> Configurações → Agenda → Agendas compartilhadas → Publicar → link ICS.
              </li>
              <li>
                <b className="font-semibold text-white/65">iCloud:</b> compartilhar a agenda como pública e copiar o link.
              </li>
            </ul>
          </>
        )}
      </div>
    </>
  )
}
