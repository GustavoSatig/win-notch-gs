import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CarryImport, CarryLink } from './carry'
import { CARRY_HINT, mergeCarried, takeInitialHash, type CarryNote } from './panel-carry'
import { forgetNotePush, syncAllPush, syncDue, syncPush } from './panel-push'
import { addOfflineNote, addTailnetNote, isInstalledApp, loadLast, loadPanel, MAX_NOTES, panelNote, removalRisk, removeNote, renameNote, saveLast, savePanel, setNoticeText, setWantPush, startNote, type PanelNote, type StorageLike, type TailnetNote } from './panel-store'
import { loadSeen, pollDue, pruneSeen, saveSeen, seenFromState, shouldPersistSeen, unreachableCardText, type SeenMap, type SeenState } from './panel-seen'
import { fetchState, linkHealth, removeDevice } from './phone-api'
import { linkState, phoneBanner, retryDelayMs, SLOW_TEXT } from './link-health'
import { TailscaleBanner } from './tailscale-banner'
import { useOnline } from './use-online'
import { useBattery } from './use-battery'
import { NoteDetail } from './phone-app'
import { AddNote, PairScreen, type PairedNote } from './scan'
import { CARD_TEXT, cardStateFromError, claudeSummary, closeNoticeNotifications, firstRequestToAnswer, isNoteHost, makeFocus, noticeOpenMessage, NOTICE_CLOSE_MS, parseNoticeMessage, type CardState, type NoteFocus, type NoticeMessage, type PhoneStateData } from './phone-logic'
import { NoticeBanner } from './notice-banner'
import { closeGoneRequestNotices } from './notice-cleanup'
import { syncSwNotes } from './sw-notes'
import { ShareScreen } from './share'

// Painel de todos os notes: um card por note (cada um com o próprio token), tocar abre o detalhe. A PWA fica instalada no note onde foi
// aberta e chama os outros por fetch cross-origin (a ponte de cada note só aceita origens da mesma tailnet). O app abre da cópia guardada
// pelo service worker mesmo com o note de origem desligado: o card de cada note lembra o último estado visto (panel-seen.ts) e uma faixa avisa
// quando é o note de origem que está fora.

/** Batida do relógio da lista: só confere quem pode ser consultado de novo; POLL_MS (5 s) continua sendo o ritmo de um note que responde */
const TICK_MS = 1000

/** Número do último toque num aviso (só cresce): cada foco novo leva o próximo */
let focusCounter = 0

const BUTTON = 'h-12 w-full rounded-full text-base font-semibold transition active:scale-[0.98]'

type View =
  | { kind: 'list' }
  | { kind: 'detail'; id: string; focus: NoteFocus | null }
  | { kind: 'add' }
  | { kind: 'pair'; host: string; code: string }
  | { kind: 'carry' }
  | { kind: 'import'; blob: string; key: string }
  | { kind: 'share'; noWorker: boolean }

interface CardInfo {
  state: CardState
  data: PhoneStateData | null
  /** Resposta boa, mas devagar (mediana dos últimos tempos acima de 1,5 s): o card avisa "Conexão lenta" */
  slow?: boolean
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

interface PanelStates {
  states: Record<string, CardInfo>
  /** Último estado visto de cada note (guardado no aparelho: vale também com o note fora de alcance e depois de fechar o app) */
  seen: SeenMap
  /** Hora da última resposta (ou falta de resposta) de um note: o "visto há" do card se mede daqui */
  now: number
}

/**
 * Consulta o estado dos notes só com a tela visível e a lista aberta; ao voltar para a tela (ou quando a internet volta) consulta todos na hora. Cada note tem
 * o seu ritmo: o que responde, a cada 5 s; o que acabou de falhar, em 2 s e 5 s ("Reconectando…", com o que se via antes esmaecido); o que está fora de alcance
 * (3 falhas ou 12 s sem resposta), a cada 15 s. Cada um atualiza o card assim que responde, sem esperar o mais lento. Toda resposta boa vira o "último estado visto".
 */
function usePanelStates(notes: readonly PanelNote[], active: boolean, store: StorageLike): PanelStates {
  const [states, setStates] = useState<Record<string, CardInfo>>({})
  const [seen, setSeen] = useState<SeenMap>(() => loadSeen(store))
  const [now, setNow] = useState(() => Date.now())
  const targets = useMemo(() => notes.filter(isTailnet).map(({ id, host, token }) => ({ id, host, token })), [notes])
  useEffect(() => {
    if (!active || targets.length === 0) return
    let alive = true
    let timer: number | undefined
    let current = loadSeen(store)
    const keep = targets.map((t) => t.id)
    const persisted = new Map<string, SeenState>(Object.entries(current))
    const inFlight = new Set<string>()
    const tries = new Map<string, number>()
    const lastState = new Map<string, CardState>()
    const lastData = new Map<string, PhoneStateData>()
    // pedidos abertos que a limpeza da bandeja já conferiu, por note: só confere de novo quando a lista muda (ou ao voltar à tela)
    const cleaned = new Map<string, string>()
    const poll = async (target: (typeof targets)[number]) => {
      if (inFlight.has(target.id)) return
      inFlight.add(target.id)
      tries.set(target.id, Date.now())
      const result = await fetchState(target)
      inFlight.delete(target.id)
      if (!alive) return
      const at = Date.now()
      const link = linkState(linkHealth(target.host), at)
      let info: CardInfo
      if (result.ok) {
        const snapshot = seenFromState(result.data, at)
        current = { ...current, [target.id]: snapshot }
        setSeen(current)
        if (shouldPersistSeen(persisted.get(target.id), snapshot)) {
          persisted.set(target.id, snapshot)
          saveSeen(store, current, keep)
        }
        info = { state: 'ok', data: result.data, slow: link === 'slow' }
        // o aviso da bandeja de um pedido que já não está aberto (respondido no PC ou em outro aparelho) é fechado
        const openIds = result.data.claude.requests.map((r) => r.id)
        const openKey = openIds.join(',')
        if (cleaned.get(target.id) !== openKey) {
          cleaned.set(target.id, openKey)
          void closeGoneRequestNotices({ id: target.id, panel: target.host === window.location.host }, new Set(openIds))
        }
      } else if ((result.error === 'network' || result.error === 'starting') && link === 'retrying') {
        // falhou agora, mas ainda não é "Fora de alcance": segue mostrando o que se via antes, esmaecido
        info = { state: 'retrying', data: lastData.get(target.id) ?? null }
      } else if (result.error === 'network' || result.error === 'starting') {
        info = { state: link === 'starting' ? 'starting' : 'network', data: null }
      } else {
        info = { state: cardStateFromError(result.error), data: null }
      }
      if (info.data) lastData.set(target.id, info.data)
      lastState.set(target.id, info.state)
      setStates((previous) => ({ ...previous, [target.id]: info }))
      setNow(at)
    }
    const tick = (all: boolean) => {
      const t = Date.now()
      for (const target of targets) {
        const retry = retryDelayMs(linkHealth(target.host)) // 0 = o note está bem: vale o ritmo normal
        if (all || pollDue(lastState.get(target.id) ?? null, tries.get(target.id), t, retry)) void poll(target)
      }
    }
    const stop = () => window.clearInterval(timer)
    // o relógio bate a cada 1 s só para conferir quem já pode ser consultado de novo (2 s depois da 1ª falha); a consulta em si segue o ritmo de cada note
    const start = () => {
      stop()
      cleaned.clear()
      tick(true)
      timer = window.setInterval(() => tick(false), TICK_MS)
    }
    const onVisible = () => (document.visibilityState === 'visible' ? start() : stop())
    const onBack = () => {
      if (document.visibilityState === 'visible') start() // a internet voltou ou a página saiu do cache: tenta na hora
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onBack)
    window.addEventListener('pageshow', onBack)
    onVisible()
    return () => {
      alive = false
      stop()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onBack)
      window.removeEventListener('pageshow', onBack)
    }
  }, [active, targets, store])
  return { states, seen, now }
}

const STATE_DOT: Record<CardState, string> = { ok: 'bg-emerald-400', retrying: 'bg-amber-400', starting: 'bg-amber-400', network: 'bg-white/30', revoked: 'bg-rose-400', owner: 'bg-amber-400', offline: 'bg-white/30', error: 'bg-amber-400' }

/** Card de um note. Tocar abre o detalhe; com pedido do Claude esperando, o botão "Responder" abre o detalhe já no pedido (o botão fica fora do card-botão: não se aninha botão) */
function NoteCard({ note, info, seen, now, onOpen, onAnswer }: { note: PanelNote; info: CardInfo | undefined; seen: SeenState | null; now: number; onOpen: () => void; onAnswer: (requestId: string) => void }) {
  const state: CardState | null = note.kind === 'offline' ? 'offline' : (info?.state ?? null)
  const data = info?.data ?? null
  const needs = data?.claude.requests.length ?? 0
  const toAnswer = data ? firstRequestToAnswer(data.claude.requests) : null
  const retrying = state === 'retrying'
  return (
    <div className="flex w-full flex-col gap-3 rounded-2xl bg-white/[0.06] p-4">
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-2 text-left transition active:scale-[0.99]">
        <div className="flex w-full items-center justify-between gap-3">
          <span className="min-w-0 truncate text-base font-semibold">{note.label}</span>
          <span className={`size-2.5 shrink-0 rounded-full ${state ? STATE_DOT[state] : 'bg-white/20'}`} />
        </div>
        {(state === null || state === 'network') && <p className={`text-sm ${state === null ? 'text-white/45' : 'text-white/55'}`}>{unreachableCardText(state, seen, now)}</p>}
        {state === 'network' && seen && <p className="text-xs text-white/35">Desligado ou sem Tailscale</p>}
        {state !== null && state !== 'ok' && state !== 'network' && <p className={`text-sm ${state === 'revoked' || state === 'owner' || state === 'error' || state === 'starting' ? 'text-amber-300' : 'text-white/55'}`}>{CARD_TEXT[state]}</p>}
        {state === 'ok' && info?.slow && <p className="text-xs text-white/45">{SLOW_TEXT}</p>}
        {(state === 'ok' || retrying) && data && (
          <div className={`flex flex-col gap-2 transition-opacity ${retrying ? 'opacity-50' : ''}`}>
            <p className="text-sm text-white/65">
              Notch <span className={data.notch.alive ? 'font-semibold text-emerald-300' : 'text-white/45'}>{data.notch.alive ? 'aberto' : 'fechado'}</span>
              {data.gameMode && <span className="font-semibold text-amber-300"> · Modo Jogo</span>}
            </p>
            <p className="text-sm text-white/50">{claudeSummary(data.claude.sessions)}</p>
            {needs > 0 && <p className="text-sm font-semibold text-amber-300">Claude precisa de você{needs > 1 ? ` (${needs})` : ''}</p>}
          </div>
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

/** Mensagem do toque no aviso (service worker) ou na faixa: { t: 'pedido' | 'area' | 'arquivo' | 'done', note?, r?, s? } */
type OpenMessage = { t?: unknown; note?: unknown; r?: unknown; s?: unknown } | null

function PanelScreens({ onNotice, bindOpen }: { onNotice: (message: NoticeMessage, label: string) => void; bindOpen: (open: ((data: OpenMessage) => void) | null) => void }) {
  const panelHost = window.location.host
  const [store] = useState(openStorage)
  // O código do QR, o destino do aviso e o pacote do painel saem do endereço no primeiro render (replaceState): não ficam no histórico nem em Referer
  // Compartilhar do Android: o service worker guardou o que veio e abriu `#compartilhar`; `#compartilhar=erro` = a ponte atendeu sem o service worker (share.tsx)
  const [shareHash] = useState(() => (/^#compartilhar(=erro)?$/.exec(window.location.hash) ?? null))
  const [initial] = useState(() => takeInitialHash(window.location, window.history))
  const [notes, setNotes] = useState<PanelNote[]>(() => loadPanel(store, panelHost))
  const notesRef = useRef(notes)
  // Cada toque num aviso (ou no "Responder" do card) leva um número novo: o detalhe já aberto volta à aba Agora e ao pedido
  const nextFocus = useCallback((request: string | null | undefined, session?: string | null): NoteFocus => makeFocus(request, session, ++focusCounter), [])
  const [view, setView] = useState<View>(() => {
    if (shareHash) return { kind: 'share', noWorker: shareHash[1] !== undefined }
    if (initial.carry) return { kind: 'import', blob: initial.carry.blob, key: initial.carry.key }
    if (initial.pairCode && isNoteHost(panelHost)) return { kind: 'pair', host: panelHost, code: initial.pairCode }
    const { target } = initial
    if (target) {
      const note = target.note ? notes.find((n) => n.id === target.note) : panelNote(notes, panelHost)
      if (note) return { kind: 'detail', id: note.id, focus: target.request || target.session ? makeFocus(target.request, target.session, ++focusCounter) : null }
    }
    // App instalado: abre direto no note de sempre (o único do painel, ou o usado nos últimos 10 min); "‹ Painel" leva à lista
    if (isInstalledApp({ matchMedia: window.matchMedia?.bind(window), navigatorStandalone: (navigator as { standalone?: boolean }).standalone })) {
      const direct = startNote(notes, loadLast(store), Date.now())
      if (direct) return { kind: 'detail', id: direct.id, focus: null }
    }
    return { kind: 'list' }
  })
  const [notice, setNotice] = useState(() => (initial.pairCode && !isNoteHost(panelHost) ? 'Abra o link do QR pelo endereço do notch (https://…ts.net), não por outro.' : ''))

  const commit = useCallback(
    (next: PanelNote[]) => {
      notesRef.current = next
      setNotes(next)
      savePanel(store, next)
      pruneSeen(store, next) // o note removido do painel leva o último estado visto dele
      void syncSwNotes(next) // o service worker lê daqui o nome do note (título do aviso) e o Bearer (Permitir/Negar na notificação)
    },
    [store],
  )

  // Ao abrir: entrega ao service worker os notes que já estavam no painel (quem pareou antes desta versão não passa pelo commit)
  useEffect(() => {
    void syncSwNotes(notesRef.current)
  }, [])

  // Anota o que o aparelho decidiu dos avisos de um note (ligou, desligou, ou migrou de quem já tinha inscrição): só grava se mudou
  const setWant = useCallback(
    (id: string, want: boolean) => {
      const note = notesRef.current.find((n) => n.id === id)
      if (note?.kind === 'tailnet' && note.wantPush !== want) commit(setWantPush(notesRef.current, id, want))
    },
    [commit],
  )

  // Avisos: ao abrir o app, e ao voltar depois de mais de 1 h, cada note com conexão entrega de novo a inscrição à ponte e recria a que se perdeu
  // (um note por vez, depois que a tela já abriu). Nunca pede permissão; quem desligou os avisos não é religado (panel-push.ts)
  useEffect(() => {
    let lastAt: number | null = null
    let running = false
    let alive = true
    const run = () => {
      if (running || !alive) return
      running = true
      lastAt = Date.now()
      const targets = notesRef.current.filter(isTailnet)
      void syncAllPush(targets, (id, want) => alive && setWant(id, want)).finally(() => {
        running = false
      })
    }
    const first = window.setTimeout(run, 1200)
    const onVisible = () => {
      if (document.visibilityState === 'visible' && syncDue(lastAt, Date.now())) run()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.clearTimeout(first)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [setWant])

  // O aviso (push) leva o toque até aqui: o service worker manda { t: 'pedido' | 'area' | 'arquivo' | 'done', note?, r?, s? } e o detalhe daquele note abre
  // (pedido e "terminou" levam o foco com um `seq` novo: o detalhe já aberto também volta à aba Agora, ao pedido ou à sessão do aviso).
  // Tocar na faixa do aviso (app aberto) manda a mesma mensagem por `bindOpen`
  const openFromNotice = useCallback(
    (data: OpenMessage) => {
      if (data?.t !== 'pedido' && data?.t !== 'area' && data?.t !== 'arquivo' && data?.t !== 'done') return
      const list = notesRef.current
      const note = typeof data.note === 'string' ? list.find((n) => n.id === data.note) : panelNote(list, panelHost)
      if (!note) return
      const focus = data.t === 'pedido' ? nextFocus(typeof data.r === 'string' ? data.r : null) : data.t === 'done' ? nextFocus(null, typeof data.s === 'string' ? data.s : null) : null
      setView({ kind: 'detail', id: note.id, focus })
    },
    [panelHost, nextFocus],
  )
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // aviso que chegou com o app aberto e visível: o service worker o deixou sem som e pede a faixa (só de note que está no painel)
      const notice = parseNoticeMessage(event.data)
      if (notice) {
        const list = notesRef.current
        const note = notice.note ? list.find((n) => n.id === notice.note) : panelNote(list, panelHost)
        if (note?.kind === 'tailnet') onNotice(notice, note.label)
        return
      }
      openFromNotice(event.data as OpenMessage)
    }
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
  }, [panelHost, openFromNotice, onNotice])
  useEffect(() => {
    bindOpen(openFromNotice)
    return () => bindOpen(null)
  }, [bindOpen, openFromNotice])

  // Anota o note aberto no detalhe (e de novo ao sair ou esconder a tela): é o que o app abre da próxima vez
  const detailId = view.kind === 'detail' ? view.id : null
  useEffect(() => {
    if (!detailId) return
    const mark = () => saveLast(store, detailId, Date.now())
    const onHide = () => {
      if (document.visibilityState === 'hidden') mark()
    }
    mark()
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      mark()
    }
  }, [detailId, store])

  const { states, seen, now } = usePanelStates(notes, view.kind === 'list', store)
  const online = useOnline()
  const batteryTargets = useMemo(() => notes.filter(isTailnet).map(({ id, host, token }) => ({ id, host, token })), [notes])
  useBattery(batteryTargets) // a bateria deste celular vai a cada note com Tailscale, só com o app aberto
  // Nenhum note com Tailscale responde: o problema pode ser do celular (sem internet, ou o Tailscale dele desligado)
  const phoneProblem = phoneBanner(notes.filter(isTailnet).map((n) => states[n.id]?.state ?? null), online)
  // Faixa de aviso: só quando o note de ONDE O APP VEIO (o do endereço aberto) está fora de alcance; os outros notes seguem pelo endereço de cada um
  const originNote = panelNote(notes, panelHost)
  const originOut = originNote !== undefined && states[originNote.id]?.state === 'network'
  const othersOk = notes.some((n) => n.kind === 'tailnet' && n.id !== originNote?.id && states[n.id]?.state === 'ok')

  const paired = (result: PairedNote) => {
    const added = addTailnetNote(notesRef.current, result)
    if (!added.ok) {
      setNotice(`O painel já tem ${MAX_NOTES} notes. Remova um para adicionar outro.`)
      return setView({ kind: 'list' })
    }
    commit(added.notes)
    setNotice('')
    setView({ kind: 'detail', id: added.id, focus: null })
    // Parear de novo cria outro aparelho na ponte (e a inscrição do antigo é podada): quem tinha avisos ligados entrega a inscrição ao aparelho novo
    const fresh = added.notes.find((n) => n.id === added.id)
    if (fresh?.kind === 'tailnet')
      void syncPush(fresh).then((result) => {
        if (result.wantPush !== undefined) setWant(fresh.id, result.wantPush)
      })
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

  // Importar o pacote de um link "Levar o painel para outro endereço": o que ainda não está aqui entra; repetido não muda
  const importCarried = (incoming: CarryNote[]) => {
    const merged = mergeCarried(notesRef.current, incoming)
    if (merged.added.length > 0) commit(merged.notes)
    const parts: string[] = []
    if (merged.added.length > 0) {
      parts.push(`Importei ${merged.added.length === 1 ? '1 note' : `${merged.added.length} notes`}: ${merged.added.map((n) => n.label).join(', ')}.`)
      parts.push('Os avisos do Claude são de cada endereço: ligue de novo no detalhe de cada note.')
    } else parts.push('Nada novo para importar.')
    if (merged.full.length > 0) parts.push(`O painel já tem ${MAX_NOTES} notes: ${merged.full.length === 1 ? '1 ficou' : `${merged.full.length} ficaram`} de fora.`)
    setNotice(parts.join(' '))
    setView({ kind: 'list' })
  }

  if (view.kind === 'share') {
    return <ShareScreen notes={notes} failedNoWorker={view.noWorker} onClose={() => setView({ kind: 'list' })} />
  }
  if (view.kind === 'import') {
    return <CarryImport blob={view.blob} carryKey={view.key} panelHost={panelHost} existing={notes} onImport={importCarried} onCancel={() => setView({ kind: 'list' })} />
  }
  if (view.kind === 'carry') {
    return <CarryLink notes={notes} panelHost={panelHost} onBack={() => setView({ kind: 'list' })} />
  }
  if (view.kind === 'pair') {
    // endereço sem nenhum note ainda: o painel antigo (em outro endereço) não é visível daqui, então a tela lembra do link que o leva
    return <PairScreen host={view.host} code={view.code} carryHint={!notes.some(isTailnet)} onDone={paired} onCancel={() => setView({ kind: 'list' })} />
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
          focus={view.focus}
          onBack={() => setView({ kind: 'list' })}
          onRename={(label) => commit(renameNote(notesRef.current, note.id, label))}
          onRemove={() => remove(note)}
          removeRisk={removalRisk(notes, note, panelHost)}
          onCarry={() => setView({ kind: 'carry' })}
          onWantPush={(want) => setWant(note.id, want)}
          onNoticeText={(on) => commit(setNoticeText(notesRef.current, note.id, on))}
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
      {originNote && originOut && (
        <div role="status" aria-label="Sem conexão com o note de origem" className="rounded-xl bg-white/[0.05] px-3 py-2 text-xs leading-snug text-white/55">
          <p className="font-semibold text-white/70">Sem conexão com {originNote.label}</p>
          <p>O app abriu da cópia guardada neste celular.{othersOk ? " Os outros notes seguem normais." : ""}</p>
        </div>
      )}
      {phoneProblem && <TailscaleBanner kind={phoneProblem} />}
      {notice && (
        <p role="status" className="rounded-xl bg-amber-300/10 p-3 text-sm text-amber-200" onClick={() => setNotice('')}>
          {notice}
        </p>
      )}
      {notes.length === 0 ? (
        <>
          <p className="text-sm text-white/65">Para conectar, abra Ajustes › Celular no notch do PC e leia o QR com a câmera deste aparelho. Para juntar outro PC aqui, adicione o note dele.</p>
          <p className="text-sm text-white/55">{CARRY_HINT}</p>
        </>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Notes">
          {notes.map((note) => (
            <li key={note.id}>
              <NoteCard note={note} info={states[note.id]} seen={seen[note.id] ?? null} now={now} onOpen={() => setView({ kind: 'detail', id: note.id, focus: null })} onAnswer={(requestId) => setView({ kind: 'detail', id: note.id, focus: nextFocus(requestId) })} />
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => setView({ kind: 'add' })} className={`${BUTTON} mt-1 bg-white/10 text-white/90 ring-1 ring-white/15`}>
        Adicionar note
      </button>
      {notes.some(isTailnet) && (
        <button type="button" onClick={() => setView({ kind: 'carry' })} className="mt-1 w-full text-center text-sm text-white/55 underline decoration-white/25 underline-offset-4">
          Levar o painel para outro endereço
        </button>
      )}
    </div>
  )
}
/** A faixa do aviso que chegou com o app aberto: guarda a mensagem e o nome do note, fecha o aviso silencioso da bandeja depois de NOTICE_CLOSE_MS e leva ao mesmo lugar do toque no aviso */
export function PanelApp() {
  const [banner, setBanner] = useState<{ message: NoticeMessage; label: string } | null>(null)
  const opener = useRef<((data: OpenMessage) => void) | null>(null)
  const bindOpen = useCallback((open: ((data: OpenMessage) => void) | null) => {
    opener.current = open
  }, [])
  const showBanner = useCallback((message: NoticeMessage, label: string) => {
    setBanner({ message, label })
    // o aviso da bandeja já fez o seu papel (a faixa está na tela): fecha sozinho, sem esperar ele ser dispensado
    window.setTimeout(() => void closeNoticeNotifications(message), NOTICE_CLOSE_MS)
  }, [])
  const hideBanner = useCallback(() => setBanner(null), [])
  return (
    <>
      <PanelScreens onNotice={showBanner} bindOpen={bindOpen} />
      {banner && (
        <NoticeBanner
          message={banner.message}
          label={banner.label}
          onHide={hideBanner}
          onOpen={() => {
            opener.current?.(noticeOpenMessage(banner.message))
            void closeNoticeNotifications(banner.message)
            setBanner(null)
          }}
        />
      )}
    </>
  )
}
