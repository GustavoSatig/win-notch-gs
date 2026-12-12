import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { forgetNotePush } from './panel-push'
import { addOfflineNote, addTailnetNote, loadPanel, MAX_NOTES, panelNote, removeNote, renameNote, savePanel, type PanelNote, type StorageLike, type TailnetNote } from './panel-store'
import { fetchState, removeDevice } from './phone-api'
import { NoteDetail } from './phone-app'
import { AddNote, PairScreen, type PairedNote } from './scan'
import { CARD_TEXT, cardStateFromError, claudeSummary, firstRequestToAnswer, isNoteHost, parseNoteHash, parsePairHash, type CardState, type PhoneStateData } from './phone-logic'
import { syncSwNotes } from './sw-notes'

// Painel de todos os notes: um card por note (cada um com o próprio token), tocar abre o detalhe. A PWA fica instalada no note onde foi
// aberta e chama os outros por fetch cross-origin (a ponte de cada note só aceita origens da mesma tailnet).

const POLL_MS = 5000
const BUTTON = 'h-12 w-full rounded-full text-base font-semibold transition active:scale-[0.98]'

type View = { kind: 'list' } | { kind: 'detail'; id: string; focus: string | null } | { kind: 'add' } | { kind: 'pair'; host: string; code: string }

interface CardInfo {
  state: CardState
  data: PhoneStateData | null
}

/** localStorage, ou uma cópia só em memória quando o navegador nega o acesso (a conexão vale só até recarregar) */
function openStorage(): StorageLike {
  try {
    return window.localStorage
  } catch {
    const memory = new Map<string, string>()
    return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) }
  }
}

const isTailnet = (note: PanelNote): note is TailnetNote => note.kind === 'tailnet'

/** Consulta o estado de todos os notes em paralelo a cada 5 s, só com a tela visível e a lista aberta; ao voltar para a tela consulta na hora */
function usePanelStates(notes: readonly PanelNote[], active: boolean): Record<string, CardInfo> {
  const [states, setStates] = useState<Record<string, CardInfo>>({})
  const targets = useMemo(() => notes.filter(isTailnet).map(({ id, host, token }) => ({ id, host, token })), [notes])
  useEffect(() => {
    if (!active || targets.length === 0) return
    let alive = true
    let timer: number | undefined
    const run = async () => {
      const results = await Promise.all(targets.map(async (t) => [t.id, await fetchState(t)] as const))
      if (!alive) return
      setStates((previous) => {
        const next: Record<string, CardInfo> = {}
        for (const [id, result] of results) next[id] = result.ok ? { state: 'ok', data: result.data } : { state: cardStateFromError(result.error), data: null }
        return { ...previous, ...next }
      })
    }
    const stop = () => window.clearInterval(timer)
    const start = () => {
      stop()
      void run()
      timer = window.setInterval(() => void run(), POLL_MS)
    }
    const onVisible = () => (document.visibilityState === 'visible' ? start() : stop())
    document.addEventListener('visibilitychange', onVisible)
    onVisible()
    return () => {
      alive = false
      stop()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [active, targets])
  return states
}

const STATE_DOT: Record<CardState, string> = { ok: 'bg-emerald-400', network: 'bg-white/30', revoked: 'bg-rose-400', owner: 'bg-amber-400', offline: 'bg-white/30', error: 'bg-amber-400' }

/** Card de um note. Tocar abre o detalhe; com pedido do Claude esperando, o botão "Responder" abre o detalhe já no pedido (o botão fica fora do card-botão: não se aninha botão) */
function NoteCard({ note, info, onOpen, onAnswer }: { note: PanelNote; info: CardInfo | undefined; onOpen: () => void; onAnswer: (requestId: string) => void }) {
  const state: CardState | null = note.kind === 'offline' ? 'offline' : (info?.state ?? null)
  const data = info?.data ?? null
  const needs = data?.claude.requests.length ?? 0
  const toAnswer = data ? firstRequestToAnswer(data.claude.requests) : null
  return (
    <div className="flex w-full flex-col gap-3 rounded-2xl bg-white/[0.06] p-4">
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-2 text-left transition active:scale-[0.99]">
        <div className="flex w-full items-center justify-between gap-3">
          <span className="min-w-0 truncate text-base font-semibold">{note.label}</span>
          <span className={`size-2.5 shrink-0 rounded-full ${state ? STATE_DOT[state] : 'bg-white/20'}`} />
        </div>
        {state === null && <p className="text-sm text-white/45">Consultando…</p>}
        {state !== null && state !== 'ok' && <p className={`text-sm ${state === 'revoked' || state === 'owner' || state === 'error' ? 'text-amber-300' : 'text-white/55'}`}>{CARD_TEXT[state]}</p>}
        {state === 'ok' && data && (
          <>
            <p className="text-sm text-white/65">
              Notch <span className={data.notch.alive ? 'font-semibold text-emerald-300' : 'text-white/45'}>{data.notch.alive ? 'aberto' : 'fechado'}</span>
              {data.gameMode && <span className="font-semibold text-amber-300"> · Modo Jogo</span>}
            </p>
            <p className="text-sm text-white/50">{claudeSummary(data.claude.sessions)}</p>
            {needs > 0 && <p className="text-sm font-semibold text-amber-300">Claude precisa de você{needs > 1 ? ` (${needs})` : ''}</p>}
          </>
        )}
      </button>
      {state === 'ok' && toAnswer && (
        <button type="button" onClick={() => onAnswer(toAnswer)} className="h-11 w-full rounded-full bg-emerald-400 text-base font-semibold text-black transition active:scale-[0.98]">
          Responder
        </button>
      )}
    </div>
  )
}

/** Detalhe do note sem Tailscale: só o lembrete e remover do painel (não há conexão nenhuma) */
function OfflineDetail({ note, onBack, onRemove }: { note: PanelNote; onBack: () => void; onRemove: () => void }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col gap-3 p-5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Voltar ao painel" className="flex h-10 shrink-0 items-center rounded-full bg-white/10 px-4 text-sm font-semibold ring-1 ring-white/15 transition active:scale-[0.98]">
          ‹ Painel
        </button>
        <h1 className="min-w-0 truncate text-xl font-semibold">{note.label}</h1>
      </div>
      <div className="rounded-2xl bg-white/[0.06] p-4">
        <p className="text-sm font-semibold text-white/80">{CARD_TEXT.offline}</p>
        <p className="mt-2 text-sm text-white/60">Este PC fica de fora da rede: aqui não há estado, nem pedidos do Claude, nem avisos. Em PC da empresa, não instale o Tailscale.</p>
      </div>
      <button type="button" onClick={onRemove} className="mt-1 w-full text-center text-sm text-rose-200/80 underline decoration-white/25 underline-offset-4">
        Remover do painel
      </button>
    </div>
  )
}

export function PanelApp() {
  const panelHost = window.location.host
  const [store] = useState(openStorage)
  // O código e o destino saem do endereço no primeiro render (replaceState): não ficam no histórico nem em Referer
  const [initial] = useState(() => {
    const pairCode = parsePairHash(window.location.hash)
    const target = parseNoteHash(window.location.hash)
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search)
    return { pairCode, target }
  })
  const [notes, setNotes] = useState<PanelNote[]>(() => loadPanel(store, panelHost))
  const notesRef = useRef(notes)
  const [view, setView] = useState<View>(() => {
    if (initial.pairCode && isNoteHost(panelHost)) return { kind: 'pair', host: panelHost, code: initial.pairCode }
    const { target } = initial
    if (target) {
      const note = target.note ? notes.find((n) => n.id === target.note) : panelNote(notes, panelHost)
      if (note) return { kind: 'detail', id: note.id, focus: target.request || null }
    }
    return { kind: 'list' }
  })
  const [notice, setNotice] = useState(() => (initial.pairCode && !isNoteHost(panelHost) ? 'Abra o link do QR pelo endereço do notch (https://…ts.net), não por outro.' : ''))

  const commit = useCallback(
    (next: PanelNote[]) => {
      notesRef.current = next
      setNotes(next)
      savePanel(store, next)
      void syncSwNotes(next) // o service worker lê daqui o nome do note (título do aviso) e o Bearer (Permitir/Negar na notificação)
    },
    [store],
  )

  // Ao abrir: entrega ao service worker os notes que já estavam no painel (quem pareou antes desta versão não passa pelo commit)
  useEffect(() => {
    void syncSwNotes(notesRef.current)
  }, [])

  // O aviso (push) leva o toque até aqui: o service worker manda { t: 'pedido', note? } e o detalhe daquele note abre
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { t?: unknown; note?: unknown } | null
      if (data?.t !== 'pedido') return
      const list = notesRef.current
      const note = typeof data.note === 'string' ? list.find((n) => n.id === data.note) : panelNote(list, panelHost)
      if (note) setView({ kind: 'detail', id: note.id, focus: null })
    }
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
  }, [panelHost])

  const states = usePanelStates(notes, view.kind === 'list')

  const paired = (result: PairedNote) => {
    const added = addTailnetNote(notesRef.current, result)
    if (!added.ok) {
      setNotice(`O painel já tem ${MAX_NOTES} notes. Remova um para adicionar outro.`)
      return setView({ kind: 'list' })
    }
    commit(added.notes)
    setNotice('')
    setView({ kind: 'detail', id: added.id, focus: null })
  }

  const remove = async (note: PanelNote) => {
    let message = ''
    if (note.kind === 'tailnet') {
      // sem resposta do note (desligado, sem Tailscale) o aparelho continua cadastrado lá: o aviso diz onde desconectar
      const result = await removeDevice(note)
      await forgetNotePush(note)
      if (!result.ok) message = `${note.label} saiu só deste celular. Desconecte também em Ajustes › Celular do PC.`
    }
    commit(removeNote(notesRef.current, note.id))
    setNotice(message)
    setView({ kind: 'list' })
  }

  if (view.kind === 'pair') {
    return <PairScreen host={view.host} code={view.code} onDone={paired} onCancel={() => setView({ kind: 'list' })} />
  }
  if (view.kind === 'add') {
    return (
      <AddNote
        panelHost={panelHost}
        knownHosts={notes.filter(isTailnet).map((n) => n.host)}
        noteCount={notes.length}
        onLink={(host, code) => setView({ kind: 'pair', host, code })}
        onOffline={(label) => {
          const added = addOfflineNote(notesRef.current, label)
          if (!added.ok) return
          commit(added.notes)
          setNotice('')
          setView({ kind: 'list' })
        }}
        onCancel={() => setView({ kind: 'list' })}
      />
    )
  }
  if (view.kind === 'detail') {
    const note = notes.find((n) => n.id === view.id)
    if (note?.kind === 'tailnet') {
      return (
        <NoteDetail
          key={note.id}
          note={note}
          focusId={view.focus}
          onBack={() => setView({ kind: 'list' })}
          onRename={(label) => commit(renameNote(notesRef.current, note.id, label))}
          onRemove={() => remove(note)}
          onReconnect={() => {
            setNotice(`Leia o QR do notch de ${note.label} (Ajustes › Celular no PC) ou cole o link para conectar de novo.`)
            setView({ kind: 'add' })
          }}
        />
      )
    }
    if (note) return <OfflineDetail note={note} onBack={() => setView({ kind: 'list' })} onRemove={() => void remove(note)} />
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col gap-3 p-5">
      <h1 className="text-xl font-semibold">Notch</h1>
      {notice && (
        <p role="status" className="rounded-xl bg-amber-300/10 p-3 text-sm text-amber-200" onClick={() => setNotice('')}>
          {notice}
        </p>
      )}
      {notes.length === 0 ? (
        <p className="text-sm text-white/65">Para conectar, abra Ajustes › Celular no notch do PC e leia o QR com a câmera deste aparelho. Para juntar outro PC aqui, adicione o note dele.</p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Notes">
          {notes.map((note) => (
            <li key={note.id}>
              <NoteCard note={note} info={states[note.id]} onOpen={() => setView({ kind: 'detail', id: note.id, focus: null })} onAnswer={(requestId) => setView({ kind: 'detail', id: note.id, focus: requestId })} />
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => setView({ kind: 'add' })} className={`${BUTTON} mt-1 bg-white/10 text-white/90 ring-1 ring-white/15`}>
        Adicionar note
      </button>
    </div>
  )
}
