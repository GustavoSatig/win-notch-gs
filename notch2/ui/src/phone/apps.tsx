import { useCallback, useEffect, useRef, useState } from 'react'
import { filterApps, closeConfirmText, forceConfirmText, LIST_PROBLEM_TEXT, pinnedApps, type AppsData, type RunningData } from './apps-logic'
import { BTN, BTN_ON, BTN_SMALL, Section } from './control-parts'
import { ConfirmStep } from './confirm-sheet'
import { CONTROL_ERROR_TEXT } from './control-logic'
import { fetchApps, fetchRunning, sendAction, type NoteTarget } from './phone-api'
import { ARM_MS } from './power-confirm'

// "Apps": abrir um app do Menu Iniciar (fixados e busca) e ver, fechar e, se não fechar, forçar o fim dos apps abertos.
// O celular só manda o id opaco que a ponte devolveu (nunca nome nem caminho). Quem abre e fecha é o notch do PC.

const APPS_REFRESH_MS = 30_000 // a ponte também guarda a lista por 30 s
const RUNNING_POLL_MS = 4000 // "Abertos" só consulta com a aba à vista e a tela visível
const AFTER_CLOSE_MS = 1000
const SHOW_MAX = 60 // linhas da lista de apps na tela (a busca acha o resto)
const CLOSE_ARM_MS = 350

type Tab = 'open' | 'running'
type Confirm = { kind: 'close' | 'kill'; id: string; name: string }

export function PcApps({ note, gameMode, disabled, onRevoked }: { note: NoteTarget; gameMode: boolean; disabled: boolean; onRevoked: () => void }) {
  const { host, token } = note
  const [tab, setTab] = useState<Tab>('open')
  const [apps, setApps] = useState<AppsData | null>(null)
  const [running, setRunning] = useState<RunningData | null>(null)
  const [query, setQuery] = useState('')
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const alive = useRef(true)
  const appsAt = useRef(0)

  const loadApps = useCallback(async () => {
    const result = await fetchApps({ host, token })
    if (!alive.current) return
    appsAt.current = Date.now()
    if (result.ok) setApps(result.data)
    else if (result.error === 'revoked') onRevoked()
  }, [host, token, onRevoked])

  const loadRunning = useCallback(async () => {
    const result = await fetchRunning({ host, token })
    if (!alive.current) return
    if (result.ok) setRunning(result.data)
    else if (result.error === 'revoked') onRevoked()
  }, [host, token, onRevoked])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // Aba "Abrir": lê a lista ao aparecer e de novo quando a tela volta (30 s de validade). Sem laço
  useEffect(() => {
    if (tab !== 'open') return
    const load = () => {
      if (document.visibilityState === 'visible' && (!appsAt.current || Date.now() - appsAt.current >= APPS_REFRESH_MS)) void loadApps()
    }
    load()
    document.addEventListener('visibilitychange', load)
    return () => document.removeEventListener('visibilitychange', load)
  }, [tab, loadApps])

  // Aba "Abertos": consulta a cada 4 s, só com a aba à vista e a tela visível
  useEffect(() => {
    if (tab !== 'running') return
    let timer: number | undefined
    const stop = () => window.clearInterval(timer)
    const start = () => {
      stop()
      void loadRunning()
      timer = window.setInterval(() => void loadRunning(), RUNNING_POLL_MS)
    }
    const onVisible = () => (document.visibilityState === 'visible' ? start() : stop())
    document.addEventListener('visibilitychange', onVisible)
    onVisible()
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [tab, loadRunning])

  const run = useCallback(
    async (body: Parameters<typeof sendAction>[1], done: string, after?: () => void) => {
      setBusy(true)
      setNotice(null)
      const result = await sendAction({ host, token }, body)
      if (!alive.current) return
      setBusy(false)
      if (result.ok) {
        setNotice({ ok: true, text: done })
        if (after) window.setTimeout(() => alive.current && after(), AFTER_CLOSE_MS)
      } else {
        if (result.error === 'revoked') onRevoked()
        setNotice({ ok: false, text: CONTROL_ERROR_TEXT[result.error] })
      }
    },
    [host, token, onRevoked],
  )

  const refuse = disabled || gameMode
  const problem = (tab === 'open' ? apps?.problem : running?.problem) ?? null

  return (
    <Section title="Apps">
      <div className="flex gap-2" role="tablist" aria-label="Apps">
        <button type="button" role="tab" aria-selected={tab === 'open'} onClick={() => setTab('open')} className={tab === 'open' ? BTN_ON : BTN}>
          Abrir
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'running'}
          onClick={() => {
            setConfirm(null)
            setTab('running')
          }}
          className={tab === 'running' ? BTN_ON : BTN}
        >
          Abertos
        </button>
      </div>
      {gameMode && <p className="text-xs text-white/45">No Modo Jogo não dá para abrir nem fechar apps.</p>}
      {problem && (
        <p role="status" className="text-sm text-amber-300">
          {LIST_PROBLEM_TEXT[problem]}
        </p>
      )}
      {confirm ? (
        <ConfirmStep
          key={`${confirm.kind}-${confirm.id}`}
          title={confirm.kind === 'close' ? 'Fechar o app?' : 'Forçar o fim do app?'}
          text={confirm.kind === 'close' ? closeConfirmText(confirm.name) : forceConfirmText(confirm.name)}
          cancel="Cancelar"
          ok={confirm.kind === 'close' ? 'Fechar' : 'Forçar'}
          armMs={confirm.kind === 'close' ? CLOSE_ARM_MS : ARM_MS}
          disabled={busy}
          onCancel={() => setConfirm(null)}
          onOk={() => {
            const c = confirm
            setConfirm(null)
            if (c.kind === 'close') void run({ action: 'running.close', value: c.id }, `Pedi para fechar ${c.name}.`, () => void loadRunning())
            else void run({ action: 'running.kill', value: c.id, confirm: true }, `Forcei o fim de ${c.name}.`, () => void loadRunning())
          }}
        />
      ) : tab === 'open' ? (
        <OpenTab data={apps} query={query} setQuery={setQuery} busy={busy} refuse={refuse} onLaunch={(app) => void run({ action: 'apps.launch', value: app.id }, `Abrindo ${app.name}…`)} />
      ) : (
        <RunningTab data={running} busy={busy} refuse={refuse} onClose={(app) => setConfirm({ kind: 'close', id: app.id, name: app.name })} onKill={(app) => setConfirm({ kind: 'kill', id: app.id, name: app.name })} />
      )}
      {notice && (
        <p role="status" className={`text-sm ${notice.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
          {notice.text}
        </p>
      )}
    </Section>
  )
}

function OpenTab({ data, query, setQuery, busy, refuse, onLaunch }: { data: AppsData | null; query: string; setQuery: (q: string) => void; busy: boolean; refuse: boolean; onLaunch: (app: { id: string; name: string }) => void }) {
  if (!data) return <p className="text-sm text-white/45">Carregando…</p>
  const pinned = pinnedApps(data)
  const found = filterApps(data.apps, query)
  const shown = found.slice(0, SHOW_MAX)
  return (
    <div className="flex flex-col gap-2">
      {pinned.length > 0 && !query.trim() && (
        <div className="flex flex-wrap gap-2" aria-label="Fixados">
          {pinned.map((app) => (
            <button key={app.id} type="button" disabled={busy || refuse} onClick={() => onLaunch(app)} className={`${BTN_SMALL} max-w-full`} title={app.name}>
              <span className="truncate">{app.name}</span>
            </button>
          ))}
        </div>
      )}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar app"
        aria-label="Buscar app do Menu Iniciar"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={60}
        className="h-11 w-full rounded-xl bg-white/10 px-3 text-sm text-white placeholder:text-white/40 ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-emerald-400"
      />
      {data.apps.length === 0 && !data.problem && <p className="text-sm text-white/45">Nenhum app na lista do Menu Iniciar.</p>}
      {data.apps.length > 0 && found.length === 0 && <p className="text-sm text-white/45">Nenhum app com esse nome.</p>}
      <ul className="flex flex-col gap-1">
        {shown.map((app) => (
          <li key={app.id}>
            <button type="button" disabled={busy || refuse} onClick={() => onLaunch(app)} className="flex h-11 w-full items-center rounded-lg bg-white/[0.06] px-3 text-left text-sm transition active:scale-[0.99] disabled:opacity-40">
              <span className="min-w-0 truncate">{app.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length > shown.length && <p className="text-xs text-white/45">Mostrando {shown.length} de {found.length}. Busque pelo nome para achar o resto.</p>}
    </div>
  )
}

function RunningTab({ data, busy, refuse, onClose, onKill }: { data: RunningData | null; busy: boolean; refuse: boolean; onClose: (app: { id: string; name: string }) => void; onKill: (app: { id: string; name: string }) => void }) {
  if (!data) return <p className="text-sm text-white/45">Carregando…</p>
  if (data.apps.length === 0 && !data.problem) return <p className="text-sm text-white/45">Nenhum app aberto com janela.</p>
  return (
    <ul className="flex flex-col gap-1">
      {data.apps.map((app) => (
        <li key={app.id} className="flex items-center gap-2 rounded-lg bg-white/[0.06] p-2 pl-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{app.name}</p>
            <p className="truncate text-xs text-white/45">
              {app.closing ? 'Fechando… pode estar perguntando no PC' : app.windows > 1 ? `${app.windows} janelas` : '1 janela'}
            </p>
          </div>
          {app.closing ? (
            app.canForce ? (
              <button type="button" disabled={busy || refuse} onClick={() => onKill(app)} className={`${BTN_SMALL} text-rose-200`}>
                Forçar
              </button>
            ) : (
              <span className="shrink-0 px-2 text-xs text-white/45">Fechando…</span>
            )
          ) : (
            <button type="button" disabled={busy || refuse} onClick={() => onClose(app)} className={BTN_SMALL}>
              Fechar
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
