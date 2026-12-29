import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { fetchLink, linkHealth } from './phone-api'
import { medianRtt } from './link-health'
import { buildChecks, isMiui, LINK_REFRESH_MS, linkBadge, type CheckStatus, type LinkFetch, type LinkInfo, type Tone } from './connection-logic'
import type { NoteTarget } from './phone-api'
import { useOnline } from './use-online'
import { getTimings, subscribeTimings, timingRows } from './open-timing'

// Selo "Direta · 38 ms" / "Pelo relé (São Paulo) · 640 ms" no detalhe do note e a folha "Conexão" com a lista de conferência e o que fazer em cada item.
// A lógica (textos, lista, formato da resposta) está em connection-logic.ts; aqui só o desenho e o relógio de 30 s.

const BADGE_TONE: Record<Tone, string> = {
  ok: 'bg-emerald-400/15 text-emerald-300 ring-emerald-300/30',
  warn: 'bg-amber-300/15 text-amber-200 ring-amber-300/30',
  bad: 'bg-rose-400/15 text-rose-200 ring-rose-300/30',
  none: 'bg-white/[0.06] text-white/55 ring-white/15',
}
const DOT_TONE: Record<Tone, string> = { ok: 'bg-emerald-300', warn: 'bg-amber-300', bad: 'bg-rose-300', none: 'bg-white/35' }
const ITEM_DOT: Record<CheckStatus, string> = { ok: 'bg-emerald-300', warn: 'bg-amber-300', bad: 'bg-rose-300', unknown: 'bg-white/30' }
const ITEM_WORD: Record<CheckStatus, string> = { ok: 'ok', warn: 'atenção', bad: 'problema', unknown: 'sem dado' }
const ITEM_TEXT: Record<CheckStatus, string> = { ok: 'text-white/85', warn: 'text-amber-200', bad: 'text-rose-200', unknown: 'text-white/55' }

interface LinkReading {
  fetch: LinkFetch
  info: LinkInfo | null
  rtt: number | null
}

/** Lê GET /api/link ao abrir, a cada 30 s com a tela visível, quando a internet volta e quando `refresh` é chamado */
function useLink(note: NoteTarget): LinkReading & { refresh: () => void } {
  const [reading, setReading] = useState<LinkReading>({ fetch: 'loading', info: null, rtt: null })
  const alive = useRef(true)
  const { host, token } = note
  const refresh = useCallback(async () => {
    const result = await fetchLink({ host, token })
    if (!alive.current) return
    const rtt = medianRtt(linkHealth(host))
    if (result.ok) setReading({ fetch: 'ok', info: result.data, rtt })
    else setReading((old) => ({ fetch: result.error === 'network' ? 'network' : result.error === 'starting' ? 'starting' : 'error', info: result.error === 'network' || result.error === 'starting' ? old.info : null, rtt }))
  }, [host, token])
  useEffect(() => {
    alive.current = true
    let timer: number | undefined
    const stop = () => window.clearInterval(timer)
    const start = () => {
      stop()
      void refresh()
      timer = window.setInterval(() => void refresh(), LINK_REFRESH_MS)
    }
    const onVisible = () => (document.visibilityState === 'visible' ? start() : stop())
    const onOnline = () => {
      if (document.visibilityState === 'visible') start()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    onVisible()
    return () => {
      alive.current = false
      stop()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [refresh])
  return { ...reading, refresh: () => void refresh() }
}

/** O selo no topo do detalhe; tocar nele abre a folha "Conexão" */
export function ConnectionSeal({ note }: { note: NoteTarget }) {
  const link = useLink(note)
  const online = useOnline()
  const [open, setOpen] = useState(false)
  const badge = linkBadge(link.fetch === 'ok' ? link.info : null, link.rtt)
  const tone: Tone = link.fetch === 'network' || link.fetch === 'starting' ? 'none' : badge.tone
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true)
          link.refresh()
        }}
        aria-label={`Conexão: ${badge.text}`}
        aria-haspopup="dialog"
        className={`flex h-8 w-fit items-center gap-2 rounded-full px-3 text-xs font-medium ring-1 transition active:scale-[0.98] ${BADGE_TONE[tone]}`}
      >
        <span aria-hidden className={`h-2 w-2 rounded-full ${DOT_TONE[tone]}`} />
        <span>{link.fetch === 'loading' ? 'Conferindo…' : tone === 'none' ? '—' : badge.text}</span>
      </button>
      {open && <ConnectionSheet reading={link} online={online} onRefresh={link.refresh} onClose={() => setOpen(false)} />}
    </>
  )
}

/** "Tempos desta abertura": app pronto, 1º resumo, 1º espelho e a última volta do segundo plano. Só na memória e na tela; serve para medir no aparelho de verdade */
function OpenTimes() {
  const rows = timingRows(useSyncExternalStore(subscribeTimings, getTimings))
  return (
    <div className="mt-5 border-t border-white/10 pt-4">
      <p className="mb-2 text-sm font-semibold text-white/80">Tempos desta abertura</p>
      <ul aria-label="Tempos desta abertura" className="flex flex-col gap-1.5 text-sm">
        {rows.map((row) => (
          <li key={row.id} data-timing={row.id} className="flex items-baseline justify-between gap-3">
            <span className="text-white/60">{row.label}</span>
            <span className="tabular-nums text-white/85">{row.text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-white/45">Contados desde que o app abriu; ficam só na memória desta tela.</p>
    </div>
  )
}

/** A folha "Conexão": lista de conferência com o que fazer em cada item */
function ConnectionSheet({ reading, online, onRefresh, onClose }: { reading: LinkReading; online: boolean; onRefresh: () => void; onClose: () => void }) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const items = buildChecks({ online, fetch: reading.fetch, info: reading.info, rtt: reading.rtt, miui: isMiui(navigator.userAgent) })
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()} className="max-h-[85vh] w-full max-w-sm overflow-y-auto rounded-t-3xl bg-[#16161a] p-5 pb-8 ring-1 ring-white/10">
        <div className="mb-1 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-lg font-semibold">
            Conexão
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Fechar" className="flex h-9 items-center rounded-full bg-white/10 px-4 text-sm font-semibold ring-1 ring-white/15 transition active:scale-[0.98]">
            Fechar
          </button>
        </div>
        <p className="mb-4 text-sm text-white/55">Como este celular chega ao PC e o que falta ligar.</p>
        <ul aria-label="Conferência da conexão" className="flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.id} className="flex gap-3" data-status={item.status}>
              <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${ITEM_DOT[item.status]}`} />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-white/85">{item.label}</span>
                  <span className={`text-right ${ITEM_TEXT[item.status]}`}>
                    {item.detail}
                    <span className="sr-only"> ({ITEM_WORD[item.status]})</span>
                  </span>
                </p>
                {item.hint && <p className="mt-1 text-xs text-white/55">{item.hint}</p>}
              </div>
            </li>
          ))}
        </ul>
        <OpenTimes />
        <button type="button" onClick={onRefresh} className="mt-5 h-11 w-full rounded-full bg-white/10 text-sm font-semibold ring-1 ring-white/15 transition active:scale-[0.98]">
          Conferir de novo
        </button>
      </div>
    </div>
  )
}
