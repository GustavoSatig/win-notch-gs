import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  CLOSE_CONFIRM_TEXT,
  CLOSE_ONLY_TEXT,
  cardAction,
  closeConfirmTitle,
  closeOutcome,
  filterRunning,
  groupRunning,
  hiddenAppsText,
  killConfirmText,
  killConfirmTitle,
  runningCountText,
  runningLine,
  type CloseRequest,
  type RunningData,
  type RunningItem,
} from './apps-logic'
import { BTN_SMALL } from './control-parts'
import { ConfirmStep } from './confirm-sheet'
import { CONTROL_ERROR_TEXT } from './control-logic'
import { createIconStore, iconInitial, type IconStore } from './icon-logic'
import { fetchRunningIcon, sendAction, type NoteTarget } from './phone-api'
import { ARM_MS } from './power-confirm'

// Aba Apps › "Abertos": o que está aberto no PC, um app por linha (com janela, na bandeja ou em segundo plano) e Fechar / Fechar de vez.
// O celular só manda o id opaco que a ponte devolveu (nunca nome nem caminho) e o `confirm` do "Fechar de vez" só vai depois do toque na 2ª confirmação.
// Nome de app só existe na tela e na memória desta aba: nada vai para o registro do navegador nem para o armazenamento do aparelho.
// Ícone de cada app (32 px, à esquerda do nome): buscado com o Bearer (fetch + URL de blob; um <img src> direto não manda o token), um de cada vez por cartão que aparece,
// guardado por id enquanto a aba está aberta (as URLs de blob são revogadas ao sair) e, enquanto carrega ou se faltar, a letra inicial do nome num quadrado neutro.

const CLOSE_ARM_MS = 350
const AFTER_ASK_MS = 1000 // relê a lista logo depois do pedido
const DANGER_SMALL = 'flex h-10 shrink-0 items-center justify-center rounded-lg bg-rose-400 px-3 text-sm font-semibold text-black transition active:scale-[0.97] disabled:opacity-40'

type Confirm = { kind: 'close' | 'kill'; app: RunningItem }
type Notice = { ok: boolean; text: string }

export function RunningList({ note, data, refuse, onRevoked, onReload }: { note: NoteTarget; data: RunningData | null; refuse: boolean; onRevoked: () => void; onReload: () => void }) {
  const { host, token } = note
  const [query, setQuery] = useState('')
  const [bgOpen, setBgOpen] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [busy, setBusy] = useState(false)
  const [request, setRequest] = useState<CloseRequest | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const alive = useRef(true)
  // Ícones: um cache por note (muda se o aparelho trocar de note); sai da aba = revoga as URLs e cancela as buscas
  const icons = useMemo(() => createIconStore({ load: (id, signal) => fetchRunningIcon({ host, token }, id, signal) }), [host, token])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => () => icons.clear(), [icons])

  // Quem saiu da lista solta o ícone
  useEffect(() => {
    if (data) icons.prune(data.apps.map((app) => app.id))
  }, [icons, data])

  // A cada lista nova: o app que pedi para fechar sumiu ("fechou"), abriu de novo ou já passou de 2 min (esquece)
  useEffect(() => {
    if (!request || !data) return
    const timer = window.setTimeout(() => {
      const outcome = closeOutcome(request, data, Date.now())
      if (outcome.kind === 'closed') {
        setRequest(null)
        setNotice({ ok: true, text: outcome.text })
      } else if (outcome.kind === 'reopened') {
        setRequest(null)
        setNotice({ ok: false, text: outcome.text })
      } else if (outcome.kind === 'expired') setRequest(null)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [request, data])

  const ask = async (kind: 'close' | 'kill', app: RunningItem) => {
    setBusy(true)
    setNotice(null)
    const body = kind === 'close' ? ({ action: 'running.close', value: app.id } as const) : ({ action: 'running.kill', value: app.id, confirm: true } as const)
    const result = await sendAction({ host, token }, body)
    if (!alive.current) return
    setBusy(false)
    if (result.ok) {
      setRequest({ id: app.id, name: app.name, step: kind, at: Date.now() })
      window.setTimeout(() => alive.current && onReload(), AFTER_ASK_MS)
    } else {
      if (result.error === 'revoked') onRevoked()
      setNotice({ ok: false, text: CONTROL_ERROR_TEXT[result.error] })
    }
  }

  if (!data) return <p className="text-sm text-white/45">Carregando…</p>

  if (confirm) {
    const { kind, app } = confirm
    return (
      <ConfirmStep
        key={`${kind}-${app.id}`}
        title={kind === 'close' ? closeConfirmTitle(app.name) : killConfirmTitle(app.name)}
        text={kind === 'close' ? CLOSE_CONFIRM_TEXT : killConfirmText(app.processes)}
        cancel="Cancelar"
        ok={kind === 'close' ? 'Fechar' : 'Fechar de vez'}
        armMs={kind === 'close' ? CLOSE_ARM_MS : ARM_MS}
        disabled={busy}
        onCancel={() => setConfirm(null)}
        onOk={() => {
          setConfirm(null)
          void ask(kind, app)
        }}
      />
    )
  }

  const searching = query.trim() !== ''
  const found = filterRunning(data.apps, query)
  const groups = groupRunning(found)
  const showBackground = bgOpen || searching
  const empty = data.apps.length === 0 && !data.problem

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar app aberto"
        aria-label="Buscar entre os apps abertos"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={60}
        className="h-11 w-full rounded-xl bg-white/10 px-3 text-sm text-white placeholder:text-white/40 ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-emerald-400"
      />
      {!empty && <p className="text-xs text-white/50">{runningCountText(data.apps.length)}</p>}
      {empty && <p className="text-sm text-white/45">Nenhum app aberto.</p>}
      {data.apps.length > 0 && found.length === 0 && <p className="text-sm text-white/45">Nenhum app com esse nome.</p>}

      <RunningSection title={`Com janela (${groups.window.length})`} apps={groups.window} icons={icons} busy={busy} refuse={refuse} onAsk={(kind, app) => setConfirm({ kind, app })} />
      <RunningSection title={`Na bandeja (${groups.tray.length})`} apps={groups.tray} icons={icons} busy={busy} refuse={refuse} onAsk={(kind, app) => setConfirm({ kind, app })} />
      {groups.background.length > 0 && (
        <RunningSection
          title={`Segundo plano (${groups.background.length})`}
          apps={showBackground ? groups.background : []}
          icons={icons}
          busy={busy}
          refuse={refuse}
          onAsk={(kind, app) => setConfirm({ kind, app })}
          toggle={searching ? undefined : { open: bgOpen, onToggle: () => setBgOpen((v) => !v) }}
        />
      )}

      {data.hidden > 0 && <p className="text-xs text-white/45">{hiddenAppsText(data.hidden)}</p>}
      {notice && (
        <p role="status" className={`text-sm ${notice.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
          {notice.text}
        </p>
      )}
    </div>
  )
}

function RunningSection({
  title,
  apps,
  icons,
  busy,
  refuse,
  onAsk,
  toggle,
}: {
  title: string
  apps: RunningItem[]
  icons: IconStore
  busy: boolean
  refuse: boolean
  onAsk: (kind: 'close' | 'kill', app: RunningItem) => void
  toggle?: { open: boolean; onToggle: () => void }
}) {
  // seção sem app (e sem botão de recolher) nem aparece
  if (apps.length === 0 && !toggle) return null
  return (
    <section className="flex flex-col gap-1" aria-label={title}>
      <div className="flex min-h-10 items-center justify-between gap-2">
        <h3 className="min-w-0 truncate text-xs font-semibold text-white/60">{title}</h3>
        {toggle && (
          <button type="button" aria-expanded={toggle.open} onClick={toggle.onToggle} className={BTN_SMALL}>
            {toggle.open ? 'Ocultar' : 'Mostrar'}
          </button>
        )}
      </div>
      {apps.length > 0 && (
        <ul className="flex flex-col gap-1">
          {apps.map((app) => (
            <RunningCard key={app.id} app={app} icons={icons} busy={busy} refuse={refuse} onAsk={onAsk} />
          ))}
        </ul>
      )}
    </section>
  )
}

// Ícone de 32 px do app, à esquerda do nome. Carregando, sem ícone ou com erro: a letra inicial do nome num quadrado neutro (nunca quebra a linha)
function AppIcon({ icons, id, name }: { icons: IconStore; id: string; name: string }) {
  const state = useSyncExternalStore(icons.subscribe, () => icons.get(id))
  const [broken, setBroken] = useState<string | null>(null)
  useEffect(() => icons.want(id), [icons, id])
  if (state?.status === 'ready' && state.url !== broken) {
    return <img src={state.url} alt="" width={32} height={32} draggable={false} onError={() => setBroken(state.url)} className="h-8 w-8 shrink-0 rounded-md object-contain" />
  }
  return (
    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/10 text-sm font-semibold text-white/60">
      {iconInitial(name)}
    </span>
  )
}

// Tocar no cartão não faz nada: só os botões pedem (e sempre passam pela confirmação)
function RunningCard({ app, icons, busy, refuse, onAsk }: { app: RunningItem; icons: IconStore; busy: boolean; refuse: boolean; onAsk: (kind: 'close' | 'kill', app: RunningItem) => void }) {
  const action = cardAction(app)
  return (
    <li className="flex flex-col gap-1 rounded-lg bg-white/[0.06] p-2 pl-3">
      <div className="flex items-center gap-2">
        <AppIcon icons={icons} id={app.id} name={app.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">{app.name}</p>
          <p className="break-words text-xs text-white/45">{runningLine(app)}</p>
        </div>
        {action === 'wait' && <span className="shrink-0 px-2 text-xs text-white/45">Fechando…</span>}
        {action === 'close' && (
          <button type="button" disabled={busy || refuse} onClick={() => onAsk('close', app)} className={BTN_SMALL}>
            Fechar
          </button>
        )}
        {action === 'kill' && (
          <button type="button" disabled={busy || refuse} onClick={() => onAsk('kill', app)} className={DANGER_SMALL}>
            Fechar de vez
          </button>
        )}
      </div>
      {app.closeOnly && <p className="text-xs text-amber-300/80">{CLOSE_ONLY_TEXT}</p>}
    </li>
  )
}
