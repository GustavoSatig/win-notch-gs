import { useCallback, useEffect, useRef, useState } from 'react'
import { screenFrame, screenStart, screenStop, screenSwitch } from './screen-api'
import {
  clampPan,
  formatLeft,
  frameStep,
  SCREEN_ERROR_TEXT,
  screenLabel,
  screenLeftSeconds,
  ZOOMS,
  type ScreenError,
  type ScreenInfo,
  type ScreenSession,
  type Zoom,
} from './screen-logic'
import type { NoteTarget } from './phone-api'

// "Ver a tela do PC" no detalhe de um note: só aparece com o ajuste ligado no PC. Abre uma sessão de 5 min (o PC mostra "Tela vista" no notch) e pede um
// quadro JPEG por vez, até 2 por segundo; em tela cheia, com zoom 1×/2×/3× e arrasto, chips de tela e [Parar]. Nada é gravado nem guardado: o quadro
// vira uma URL local (blob:) que é solta no quadro seguinte. Com a aba escondida os pedidos param; recarregar a página nunca religa sozinho.

const BTN = 'flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl bg-white/10 px-2 text-sm font-semibold ring-1 ring-white/15 transition active:scale-[0.97] disabled:opacity-40'
const CHIP = 'flex h-9 shrink-0 items-center rounded-full bg-white/10 px-3 text-xs font-semibold text-white/85 ring-1 ring-white/15 transition active:scale-95'
const CHIP_ON = 'flex h-9 shrink-0 items-center rounded-full bg-emerald-400 px-3 text-xs font-semibold text-black transition active:scale-95'

/** Motivos depois dos quais "Continuar vendo" não adianta (é preciso mexer no PC ou no painel antes) */
const NO_CONTINUE: readonly ScreenError[] = ['revoked', 'owner', 'closed', 'apioff', 'off', 'game', 'busy', 'limit']

/** Por que a sessão acabou: um motivo da ponte, o prazo de 5 min ou o próprio [Parar] (esse não mostra aviso) */
type Ended = ScreenError | 'time' | 'user'

const ENDED_TEXT = (reason: Exclude<Ended, 'user'>): string => (reason === 'time' ? 'Passaram os 5 minutos. Toque em "Continuar vendo" para abrir outra sessão (o PC avisa de novo).' : SCREEN_ERROR_TEXT[reason])

export function PcScreen({ note, info, gameMode, blocked, onRevoked }: { note: NoteTarget; info: ScreenInfo | null; gameMode: boolean; blocked: boolean; onRevoked: () => void }) {
  const { host, token } = note
  const [session, setSession] = useState<ScreenSession | null>(null)
  const [starting, setStarting] = useState(false)
  const [ended, setEnded] = useState<Exclude<Ended, 'user'> | null>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // O visualizador fecha sozinho quando o PC desliga o ajuste ou o aparelho some do painel
  const open = useCallback(async () => {
    setStarting(true)
    setEnded(null)
    const result = await screenStart({ host, token }, 0)
    if (!alive.current) {
      if (result.ok) screenStop({ host, token })
      return
    }
    setStarting(false)
    if (result.ok) setSession(result.session)
    else {
      if (result.error === 'revoked') onRevoked()
      setEnded(result.error)
    }
  }, [host, token, onRevoked])

  const finish = useCallback(
    (reason: Ended) => {
      screenStop({ host, token })
      setSession(null)
      setEnded(reason === 'user' ? null : reason)
      if (reason === 'revoked') onRevoked()
    },
    [host, token, onRevoked],
  )

  if (!info?.enabled) return null
  const canStart = !starting && !blocked && !gameMode
  const again = ended !== null && !NO_CONTINUE.includes(ended as ScreenError)
  const label = starting ? 'Abrindo…' : ended === 'time' || ended === 'stopped' ? 'Continuar vendo' : again ? 'Tentar de novo' : 'Ver a tela'
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-white/50">Tela</p>
      <div className="flex gap-2">
        <button type="button" disabled={!canStart} onClick={() => void open()} className={BTN}>
          {label}
        </button>
      </div>
      <p className="text-xs text-white/45">Usa dados móveis: até uns 12 MB por minuto se a tela mexer muito (quadro igual não gasta). O PC avisa que a tela está sendo vista e nada é gravado.</p>
      {gameMode && <p className="text-xs text-white/45">No Modo Jogo a tela não pode ser vista.</p>}
      {ended !== null && (
        <p role="status" className="text-sm text-amber-300">
          {ENDED_TEXT(ended)}
        </p>
      )}
      {session && <Viewer key={session.until} note={note} initial={session} onEnd={finish} />}
    </div>
  )
}

/** Visualizador em tela cheia: pede os quadros e mostra o último; fecha por onEnd com o motivo */
function Viewer({ note, initial, onEnd }: { note: NoteTarget; initial: ScreenSession; onEnd: (reason: Ended) => void }) {
  const [session, setSession] = useState(initial)
  const [frameUrl, setFrameUrl] = useState<string | null>(null)
  const [locked, setLocked] = useState(false)
  const [lagging, setLagging] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [zoom, setZoom] = useState<Zoom>(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [switching, setSwitching] = useState(false)
  const sessionRef = useRef(session)
  const urlRef = useRef<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const onEndRef = useRef(onEnd)
  const { host, token } = note

  // As funções do pedido de quadros leem sempre a sessão e o onEnd de agora
  useEffect(() => {
    sessionRef.current = session
    onEndRef.current = onEnd
  })

  // Pede quadros enquanto a aba está visível: um depois do outro, nunca dois ao mesmo tempo
  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    let abort: AbortController | null = null
    let fails = 0
    const target = { host, token }

    const schedule = (ms: number) => {
      timer = window.setTimeout(() => void tick(), ms)
    }
    const show = (blob: Blob) => {
      const url = URL.createObjectURL(blob)
      const old = urlRef.current
      urlRef.current = url
      setFrameUrl(url)
      if (old) window.setTimeout(() => URL.revokeObjectURL(old), 1000)
    }
    async function tick() {
      if (cancelled) return
      if (Date.now() >= sessionRef.current.until) return onEndRef.current('time')
      abort = new AbortController()
      const res = await screenFrame(target, abort.signal)
      if (cancelled) return
      const step = frameStep(res.status, res.error, res.contentType, fails)
      if (step.kind === 'end') return onEndRef.current(step.error)
      if (step.kind === 'retry') {
        fails += 1
        setLagging(true)
        return schedule(step.delay)
      }
      fails = 0
      setLagging(false)
      setLocked(step.kind === 'locked')
      if (step.kind === 'show' && res.blob) show(res.blob)
      schedule(step.delay)
    }
    const pause = () => {
      window.clearTimeout(timer)
      abort?.abort()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        pause()
        void tick()
      } else pause()
    }
    document.addEventListener('visibilitychange', onVisible)
    onVisible()
    return () => {
      cancelled = true
      pause()
      document.removeEventListener('visibilitychange', onVisible)
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }
  }, [host, token])

  // Relógio do tempo que falta
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const left = screenLeftSeconds(session.until, now)

  const choose = async (index: number) => {
    if (index === session.screen || switching) return
    setSwitching(true)
    const result = await screenSwitch(note, index)
    setSwitching(false)
    if (result.ok) {
      setSession(result.session)
      setLocked(false)
    } else if (result.error !== 'network' && result.error !== 'timeout' && result.error !== 'capture') onEndRef.current(result.error)
  }

  const setZoomTo = (z: Zoom) => {
    setZoom(z)
    const size = boxRef.current?.getBoundingClientRect()
    setPan((p) => ({ x: clampPan(p.x, z, size?.width ?? 0), y: clampPan(p.y, z, size?.height ?? 0) }))
  }
  const onDown = (e: React.PointerEvent) => {
    if (zoom === 1) return
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const size = boxRef.current?.getBoundingClientRect()
    setPan({ x: clampPan(d.px + e.clientX - d.x, zoom, size?.width ?? 0), y: clampPan(d.py + e.clientY - d.y, zoom, size?.height ?? 0) })
  }
  const onUp = () => {
    drag.current = null
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Tela do PC" className="fixed inset-0 z-50 flex flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{screenLabel(session.screen)}</p>
          <p className="text-xs tabular-nums text-white/55">{left > 0 ? `Falta ${formatLeft(left)}` : 'Acabando…'}</p>
        </div>
        <button type="button" onClick={() => onEndRef.current('user')} className="flex h-10 shrink-0 items-center rounded-full bg-red-400/90 px-4 text-sm font-semibold text-black transition active:scale-95">
          Parar
        </button>
      </div>

      <div
        ref={boxRef}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden"
      >
        {frameUrl ? (
          <div style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: 'center' }} className="flex h-full w-full items-center justify-center">
            <img src={frameUrl} alt="Tela do PC" draggable={false} className={`max-h-full max-w-full select-none object-contain ${locked ? 'opacity-40' : ''}`} />
          </div>
        ) : (
          <p className="text-sm text-white/55">Abrindo a tela…</p>
        )}
        {locked && (
          <p role="status" className="absolute rounded-full bg-black/70 px-4 py-2 text-sm font-semibold text-amber-300">
            PC bloqueado
          </p>
        )}
        {lagging && !locked && (
          <p role="status" className="absolute top-2 rounded-full bg-black/70 px-3 py-1 text-xs font-semibold text-amber-300">
            Sem sinal, tentando de novo…
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto px-3 py-2">
        {ZOOMS.map((z) => (
          <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoomTo(z)} className={zoom === z ? CHIP_ON : CHIP}>
            {z}×
          </button>
        ))}
        {session.screens > 1 && <span className="mx-1 h-5 w-px shrink-0 bg-white/20" role="presentation" />}
        {session.screens > 1 &&
          Array.from({ length: session.screens }, (_, i) => (
            <button key={i} type="button" disabled={switching} aria-pressed={session.screen === i} onClick={() => void choose(i)} className={session.screen === i ? CHIP_ON : CHIP}>
              {screenLabel(i)}
            </button>
          ))}
      </div>
    </div>
  )
}

