import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { screenControl, screenFrame, screenRenew, screenStart, screenStop, screenStream, screenSwitch } from './screen-api'
import { ControlSwitch, KeyboardChip, ModeChips, ScreenKeyboard } from './screen-control'
import {
  canOfferRenew,
  clampView,
  ENDING_ERRORS,
  FIT,
  formatLeft,
  followPointer,
  formatZoom,
  frameStep,
  frameToPoint,
  padMove,
  pointToFrame,
  regionBox,
  SCREEN_ERROR_TEXT,
  screenLabel,
  screenLeftSeconds,
  sessionMinutes,
  type InputBody,
  type Point,
  type ScreenError,
  type ScreenMode,
  type ScreenInfo,
  type ScreenSession,
  type View,
} from './screen-logic'
import { canStreamBody, createMeter, footerText, loadMode, loadSave, noteStreamFailure, recordStep, storeMode, storeSave, STREAM_FIRST_MS, STREAM_RETRY_MS } from './screen-stream'
import { canImmersive, useImmersive } from './use-immersive'
import { useScreenInput } from './use-screen-input'
import { useSharpRegion, type SharpGeometry } from './use-sharp-region'
import { useViewGestures, viewGeometry } from './use-view-gestures'
import { useWakeLock } from './use-wake-lock'
import type { NoteTarget } from './phone-api'

// "Ver e controlar a tela do PC" no detalhe de um note: só aparece com o ajuste "ver a tela" ligado no PC. Abre uma sessão de 5, 15 ou 30 min ("Cada sessão dura", no PC; o PC mostra "Tela vista" no
// notch) e recebe os quadros JPEG em fluxo contínuo (até 5 por segundo; sem o fluxo, um por consulta); em tela cheia, com zoom de pinça (1× a 4×), arrasto, chips de tela e [Parar]. Com o ajuste "controlar a
// tela" também ligado no PC, o visualizador ganha a chave "Controlar" (desligada ao abrir): toque = clique, segurar = botão direito, dois dedos juntos = rolagem,
// botão Teclado e fileira de teclas e combinações (Ctrl+C, Alt+Tab...). No modo "Touchpad" o dedo move um ponteiro desenhado aqui na hora (e o PC acompanha), um toque clica,
// dois dedos que tocam clicam com o direito e dois dedos andando rolam; os comandos saem em lote a cada 40 ms. O PC mostra "Tela controlada" e o Esc dele ou o mouse dele cortam o controle na hora. Nada é gravado nem guardado: o quadro
// vira uma URL local (blob:) que é solta no quadro seguinte. Com zoom de 1,5× ou mais o PC manda só o pedaço à vista em resolução alta (use-sharp-region.ts) e ele é desenhado por cima do quadro;
// o texto digitado só passa pela fila de envio. Com a aba escondida os pedidos de quadro param;
// recarregar a página nunca religa sozinho.

const BTN = 'flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl bg-white/10 px-2 text-sm font-semibold ring-1 ring-white/15 transition active:scale-[0.97] disabled:opacity-40'
const CHIP = 'flex h-9 shrink-0 items-center rounded-full bg-white/10 px-3 text-xs font-semibold text-white/85 ring-1 ring-white/15 transition active:scale-95'
const CHIP_ON = 'flex h-9 shrink-0 items-center rounded-full bg-emerald-400 px-3 text-xs font-semibold text-black transition active:scale-95'

/** Motivos depois dos quais "Continuar vendo" não adianta (é preciso mexer no PC ou no painel antes) */
const NO_CONTINUE: readonly ScreenError[] = ['revoked', 'owner', 'closed', 'apioff', 'off', 'game', 'busy', 'limit']

/** Por que a sessão acabou: um motivo da ponte, o prazo da sessão ou o próprio [Parar] (esse não mostra aviso) */
type Ended = ScreenError | 'time' | 'user'

const ENDED_TEXT = (reason: Exclude<Ended, 'user'>): string => (reason === 'time' ? 'A sessão acabou. Toque em "Continuar vendo" para abrir outra sessão (o PC avisa de novo).' : SCREEN_ERROR_TEXT[reason])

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
      <p className="text-xs text-white/45">Usa dados móveis: até uns 15 MB por minuto se a tela mexer muito (quadro igual não gasta); "Economia de dados", dentro da tela, gasta bem menos. O PC avisa que a tela está sendo vista e nada é gravado.</p>
      <p className="text-xs text-white/45">
        {info.control
          ? 'Dentro da tela, ligue "Controlar" para clicar, rolar e digitar no PC. O PC avisa "Tela controlada"; o Esc ou o mouse do PC cortam o controle na hora.'
          : 'Para clicar e digitar no PC por aqui, ligue "Deixar o celular controlar a tela" em Ajustes › Celular, no PC.'}
      </p>
      {gameMode && <p className="text-xs text-white/45">No Modo Jogo a tela não pode ser vista nem controlada.</p>}
      {ended !== null && (
        <p role="status" className="text-sm text-amber-300">
          {ENDED_TEXT(ended)}
        </p>
      )}
      {session && <Viewer key={session.until} note={note} initial={session} canControl={info.control} onEnd={finish} />}
    </div>
  )
}

/** Posição e tamanho do visualizador quando o teclado do celular está aberto (o teclado cobre o fim da página: acompanha a área que sobra) */
function useVisibleArea(active: boolean): { top: number; height: number } | null {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!active || !vv) return
    const update = () => setArea({ top: vv.offsetTop, height: vv.height })
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      setArea(null)
    }
  }, [active])
  return active ? area : null
}

/** O ponteiro do touchpad, desenhado na hora no ponto onde o dedo o levou (a ponta da seta é o ponto) */
function PadPointer({ at }: { at: Point }) {
  return (
    <svg data-pad-pointer="" aria-hidden="true" width="18" height="26" viewBox="0 0 18 26" style={{ left: at.x, top: at.y }} className="pointer-events-none absolute drop-shadow">
      <path d="M1 1 L1 20 L5.5 15.5 L9 24 L12.2 22.6 L8.7 14.4 L15 14.4 Z" fill="white" stroke="black" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

/** Marca rápida no ponto que foi clicado (verde = esquerdo, vermelho = direito) */
interface Ripple {
  id: number
  x: number
  y: number
  right: boolean
}

/** Visualizador em tela cheia: pede os quadros e mostra o último; fecha por onEnd com o motivo. Com "Controlar" ligado manda cliques, rolagem e teclas */
function Viewer({ note, initial, canControl, onEnd }: { note: NoteTarget; initial: ScreenSession; canControl: boolean; onEnd: (reason: Ended) => void }) {
  const [session, setSession] = useState(initial)
  const [frameUrl, setFrameUrl] = useState<string | null>(null)
  const [locked, setLocked] = useState(false)
  const [lagging, setLagging] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [view, setView] = useState<View>(FIT)
  const [switching, setSwitching] = useState(false)
  const [renewing, setRenewing] = useState(false)
  // quanto dura cada renovação (5, 15 ou 30 min): vem do tamanho da sessão logo depois de abrir ou renovar
  const [minutes, setMinutes] = useState(() => sessionMinutes(initial.until, Date.now()))
  const [toggling, setToggling] = useState(false)
  const [keyboard, setKeyboard] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [ripples, setRipples] = useState<Ripple[]>([])
  // Modo do controle: toque direto (padrão) ou touchpad; no touchpad o ponteiro é desenhado aqui (fração do quadro) e o PC o segue
  const [mode, setMode] = useState<ScreenMode>(loadMode)
  const [padPos, setPadPos] = useState<Point>({ x: 0.5, y: 0.5 })
  const padRef = useRef<Point>({ x: 0.5, y: 0.5 })
  /** o ponteiro do PC já foi levado até o desenhado aqui? (o primeiro toque ou rolagem do touchpad começa por um movimento) */
  const padSynced = useRef(false)
  // Economia de dados: guardada neste aparelho; sem nada guardado liga sozinha com "economizar dados" do sistema ou no 4G/5G, quando o navegador avisa
  const [save, setSave] = useState(loadSave)
  const [streaming, setStreaming] = useState(false)
  const [stats, setStats] = useState({ rate: 0, bytes: 0 })
  // Tamanho da caixa e do quadro sem zoom (para posicionar o pedaço em alta resolução e saber o que está à vista)
  const [geo, setGeo] = useState<SharpGeometry | null>(null)
  const saveRef = useRef(save)
  const meter = useRef(createMeter())
  const sessionRef = useRef(session)
  const urlRef = useRef<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const typeRef = useRef<HTMLInputElement>(null)
  const viewRef = useRef<View>(FIT)
  const noticeTimer = useRef<number | undefined>(undefined)
  const rippleId = useRef(0)
  const onEndRef = useRef(onEnd)
  const { host, token } = note
  const control = session.control
  const area = useVisibleArea(keyboard)
  // Tela cheia deitada: com ela, o título, o tempo e os botões passam a flutuar por cima do quadro (e podem sumir) para o quadro ocupar o celular todo
  const immersive = useImmersive(rootRef)
  const [bars, setBars] = useState(true)
  const overlay = immersive.on
  const hideBars = overlay && !bars

  // As funções do pedido de quadros leem sempre a sessão, o onEnd e a economia de agora
  useEffect(() => {
    sessionRef.current = session
    onEndRef.current = onEnd
    saveRef.current = save
  })
  // Celular aceso enquanto o visualizador está aberto (apagar esconde a aba e a sessão cai)
  useWakeLock(true)
  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])

  const flash = useCallback((text: string) => {
    setNotice(text)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4000)
  }, [])

  const changeView = useCallback((next: View) => {
    viewRef.current = next
    setView(next)
  }, [])

  // O PC cortou o controle (ajuste desligado lá): a visão continua, sem o modo Controlar
  const controlOff = useCallback(() => {
    setSession((s) => ({ ...s, control: false }))
    setKeyboard(false)
    padSynced.current = false
  }, [])
  const input = useScreenInput(note, { notice: flash, controlOff, end: (error) => onEndRef.current(error) })
  // Zoom nítido (1,5× ou mais): o PC manda só o pedaço à vista em resolução alta; só vale com a corrente de quadros
  const sharp = useSharpRegion(note, view, geo, streaming)
  const sharpRef = useRef(sharp)
  useEffect(() => {
    sharpRef.current = sharp
  })

  // Quadros enquanto a aba está visível. O caminho normal é a corrente (um fluxo só, a ponte empurra cada quadro novo); se ela não passar (navegador sem leitura em
  // fluxo, nada chegando em 3 s, 2 falhas em 10 s) cai para o plano B: um quadro por consulta, como antes. A economia de dados reabre a corrente com o teto da ponte.
  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    let abort: AbortController | null = null
    let fails = 0
    let failures: number[] = []
    const target = { host, token }

    const show = (blob: Blob) => {
      meter.current.add(blob.size, Date.now())
      const url = URL.createObjectURL(blob)
      const old = urlRef.current
      urlRef.current = url
      setFrameUrl(url)
      if (old) window.setTimeout(() => URL.revokeObjectURL(old), 1000)
    }
    const stopAll = () => {
      window.clearTimeout(timer)
      abort?.abort()
    }

    // ---- plano B: um quadro por consulta ----
    const schedule = (ms: number) => {
      timer = window.setTimeout(() => void tick(), ms)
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

    // ---- corrente ----
    const fallback = () => {
      setStreaming(false)
      setLagging(false)
      void tick()
    }
    const failStream = () => {
      const noted = noteStreamFailure(failures, Date.now())
      failures = noted.history
      if (noted.fallback) return fallback()
      setLagging(true)
      timer = window.setTimeout(() => void runStream(), STREAM_RETRY_MS)
    }
    async function runStream() {
      if (cancelled) return
      if (Date.now() >= sessionRef.current.until) return onEndRef.current('time')
      abort = new AbortController()
      const mine = abort
      let received = false
      let silent = false
      // nem o PING do começo chegou: o fluxo não passa por aqui (proxy segurando a resposta)
      const first = window.setTimeout(() => {
        if (received) return
        silent = true
        mine.abort()
      }, STREAM_FIRST_MS)
      let ending: ScreenError | 'time' | null = null
      const done = await screenStream(target, {
        save: saveRef.current,
        signal: mine.signal,
        onRecord: (record) => {
          received = true
          window.clearTimeout(first)
          setLagging(false)
          const step = recordStep(record)
          if (step.kind === 'frame') {
            setLocked(false)
            show(new Blob([step.data as BlobPart], { type: 'image/jpeg' }))
          } else if (step.kind === 'region') {
            setLocked(false)
            if (sharpRef.current.accept(step.rect, step.data)) meter.current.add(step.data.length, Date.now())
          } else if (step.kind === 'locked') setLocked(true)
          else if (step.kind === 'end') ending = step.error
        },
      })
      window.clearTimeout(first)
      if (cancelled) return
      if (ending) return onEndRef.current(ending)
      if (silent || done.kind === 'unsupported') return fallback()
      if (done.kind === 'aborted') return
      if (done.kind === 'status') {
        // as recusas do início são as do quadro avulso: 409 acaba, 429 ocupado espera um pouco
        const step = frameStep(done.status, done.error, null, 0)
        if (step.kind === 'end') return onEndRef.current(step.error)
        if (step.kind === 'retry' && done.status === 429) {
          timer = window.setTimeout(() => void runStream(), step.delay)
          return
        }
      }
      failStream() // acabou sem a sessão acabar (STOP `captura`, conexão fechada, rede): conta como falha; a segunda em 10 s vai para o plano B
    }

    const start = () => {
      if (canStreamBody()) {
        setStreaming(true)
        void runStream()
      } else void tick()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        stopAll()
        start()
      } else stopAll()
    }
    document.addEventListener('visibilitychange', onVisible)
    onVisible()
    return () => {
      cancelled = true
      stopAll()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [host, token, save])
  // O último quadro fica na tela enquanto a corrente reabre (economia de dados); só ao sair do visualizador a URL local é solta
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    },
    [],
  )

  // Relógio do tempo que falta e o rodapé de quadros por segundo e dados
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      setStats({ rate: meter.current.rate(t), bytes: meter.current.bytes })
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  // Caixa ou quadro mudaram de tamanho (teclado aberto, giro da tela, outra tela do PC): o enquadramento não pode deixar fundo à mostra
  const refit = useCallback(() => {
    const g = viewGeometry(boxRef.current, imgRef.current)
    if (!g) return
    setGeo((old) => (old && old.box.w === g.box.w && old.box.h === g.box.h && old.shown.w === g.shown.w && old.shown.h === g.shown.h ? old : { box: g.box, shown: g.shown }))
    const next = clampView(viewRef.current, g.box, g.shown)
    const cur = viewRef.current
    if (next.zoom !== cur.zoom || next.x !== cur.x || next.y !== cur.y) changeView(next)
  }, [changeView])
  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(refit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [refit])

  const left = screenLeftSeconds(session.until, now)

  const choose = async (index: number) => {
    if (index === session.screen || switching) return
    setSwitching(true)
    const result = await screenSwitch(note, index)
    setSwitching(false)
    if (result.ok) {
      setSession(result.session)
      setLocked(false)
      changeView(FIT)
      sharp.reset() // a ponte também esquece o pedaço ao trocar de tela
      padSynced.current = false
    } else if (result.error !== 'network' && result.error !== 'timeout' && result.error !== 'capture') onEndRef.current(result.error)
  }

  // [Continuar +N min] nos últimos 30 s (o aviso fica dentro da caixa dos gestos, que captura o ponteiro: ele corta o pointerdown para o toque virar clique): o PC regrava o prazo da mesma sessão; a imagem não fecha nem pisca
  const renew = async () => {
    if (renewing) return
    setRenewing(true)
    const result = await screenRenew(note)
    setRenewing(false)
    if (result.ok) {
      setSession(result.session)
      setMinutes(sessionMinutes(result.session.until, Date.now()))
      setNow(Date.now())
    } else if (ENDING_ERRORS.includes(result.error)) onEndRef.current(result.error)
    else flash(SCREEN_ERROR_TEXT[result.error]) // limite e falhas: a sessão segue até o prazo de antes, com o aviso na tela
  }

  const toggleControl = async () => {
    if (toggling) return
    setToggling(true)
    const result = await screenControl(note, !control)
    setToggling(false)
    if (result.ok) {
      setSession(result.session)
      padSynced.current = false
      if (!result.session.control) {
        input.reset()
        setKeyboard(false)
      }
    } else if (ENDING_ERRORS.includes(result.error)) onEndRef.current(result.error)
    else flash(SCREEN_ERROR_TEXT[result.error])
  }

  const chooseMode = (next: ScreenMode) => {
    if (next === mode) return
    storeMode(next)
    setMode(next)
    padSynced.current = false
  }

  const toggleSave = () => {
    const next = !save
    storeSave(next)
    saveRef.current = next
    setSave(next)
  }

  const toggleImmersive = async () => {
    if (immersive.on) return immersive.leave()
    setBars(true)
    if (!(await immersive.enter())) flash('Este navegador não deixou abrir em tela cheia.')
  }

  const openKeyboard = () => {
    if (keyboard) {
      setKeyboard(false)
      return
    }
    // O foco no mesmo toque é o que faz o celular abrir o teclado
    flushSync(() => setKeyboard(true))
    typeRef.current?.focus()
  }

  const frameAt = (at: Point): Point | null => {
    const g = viewGeometry(boxRef.current, imgRef.current)
    return g ? pointToFrame(at, viewRef.current, g.box, g.shown) : null
  }
  const ripple = (at: Point, right: boolean) => {
    const id = (rippleId.current += 1)
    setRipples((list) => [...list.slice(-3), { id, x: at.x, y: at.y, right }])
    window.setTimeout(() => setRipples((list) => list.filter((r) => r.id !== id)), 500)
  }

  // Touchpad: o ponteiro desenhado (fração do quadro) anda o que o dedo andou; o PC recebe o ponto absoluto. A primeira ação leva o do PC até o desenhado
  const pad = control && mode === 'pad'
  const syncPad = () => {
    if (padSynced.current) return
    padSynced.current = true
    input.send({ kind: 'move', x: padRef.current.x, y: padRef.current.y })
  }
  const padClick = (button: 'left' | 'right') => {
    if (!control || locked) return
    syncPad()
    const g = viewGeometry(boxRef.current, imgRef.current)
    if (g) ripple(frameToPoint(padRef.current, viewRef.current, g.box, g.shown), button === 'right')
    input.send(button === 'right' ? { kind: 'click', button: 'right' } : { kind: 'click' })
  }

  const gestures = useViewGestures({
    boxRef,
    imgRef,
    view,
    control,
    pad,
    onView: changeView,
    onTap: (at, button) => {
      if (!control || locked) return
      const f = frameAt(at)
      if (!f) return
      ripple(at, button === 'right')
      input.send(button === 'right' ? { kind: 'click', x: f.x, y: f.y, button: 'right' } : { kind: 'click', x: f.x, y: f.y })
    },
    onScroll: (wheel, at, first) => {
      if (!control || locked) return
      if (pad) {
        // rola onde o ponteiro do PC está (sem ponto no comando)
        syncPad()
        input.send({ kind: 'scroll', dy: wheel })
        return
      }
      const body: InputBody = { kind: 'scroll', dy: wheel }
      const f = first ? frameAt(at) : null
      input.send(f ? { kind: 'scroll', dy: wheel, x: f.x, y: f.y } : body)
    },
    onPadMove: (dx, dy) => {
      if (!control || locked) return
      const g = viewGeometry(boxRef.current, imgRef.current)
      if (!g) return
      const next = padMove(padRef.current, dx, dy, g.shown, viewRef.current.zoom)
      padRef.current = next
      setPadPos(next)
      padSynced.current = true
      input.send({ kind: 'move', x: next.x, y: next.y })
      const followed = followPointer(viewRef.current, g.box, g.shown, next)
      if (followed !== viewRef.current) changeView(followed)
    },
    onPadTap: () => padClick('left'),
    onPadRightTap: () => padClick('right'),
  })

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Tela do PC"
      data-control={control ? 'on' : 'off'}
      data-immersive={overlay ? 'on' : 'off'}
      style={area ? { top: area.top, height: area.height, bottom: 'auto' } : undefined}
      className={`fixed inset-0 z-50 flex flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${control ? 'ring-4 ring-inset ring-red-500/80' : ''}`}
    >
      <div className={`${hideBars ? 'hidden' : 'flex'} items-center gap-2 px-3 py-2 ${overlay ? 'absolute inset-x-0 top-0 z-10 bg-black/65 backdrop-blur-sm' : ''}`}>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{screenLabel(session.screen)}</p>
          <p className="text-xs tabular-nums text-white/55">
            {left > 0 ? `Falta ${formatLeft(left)}` : 'Acabando…'}
            {control && <span className="font-semibold text-red-300"> · Controlando o PC</span>}
          </p>
        </div>
        {overlay && (
          <button type="button" onClick={() => setBars(false)} className={CHIP}>
            Ocultar barras
          </button>
        )}
        <button type="button" onClick={() => onEndRef.current('user')} className="flex h-10 shrink-0 items-center rounded-full bg-red-400/90 px-4 text-sm font-semibold text-black transition active:scale-95">
          Parar
        </button>
      </div>

      <div
        ref={boxRef}
        data-screen-box=""
        data-zoom={view.zoom.toFixed(2)}
        data-sharp={sharp.region ? 'on' : 'off'}
        {...gestures}
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden select-none"
      >
        {frameUrl ? (
          <div style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, transformOrigin: 'center' }} className="relative flex h-full w-full items-center justify-center will-change-transform">
            <img ref={imgRef} src={frameUrl} alt="Tela do PC" draggable={false} onLoad={refit} className={`max-h-full max-w-full select-none object-contain ${locked ? 'opacity-40' : ''}`} />
            {sharp.region && geo && (
              <img
                src={sharp.region.url}
                alt=""
                aria-hidden="true"
                draggable={false}
                data-sharp-region=""
                style={regionBox(sharp.region.rect, geo.box, geo.shown)}
                className={`pointer-events-none absolute max-w-none select-none ${locked ? 'opacity-40' : ''}`}
              />
            )}
          </div>
        ) : (
          <p className="text-sm text-white/55">Abrindo a tela…</p>
        )}
        {ripples.map((r) => (
          <span key={r.id} aria-hidden="true" style={{ left: r.x, top: r.y }} className={`tap-ripple pointer-events-none absolute -ml-5 -mt-5 h-10 w-10 rounded-full border-2 ${r.right ? 'border-red-400' : 'border-emerald-300'}`} />
        ))}
        {pad && geo && frameUrl && <PadPointer at={frameToPoint(padPos, view, geo.box, geo.shown)} />}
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
        {canOfferRenew(left) && (
          <div data-screen-renew="" role="status" onPointerDown={(e) => e.stopPropagation()} className="absolute bottom-12 flex items-center gap-2 rounded-2xl bg-black/80 py-1.5 pl-3 pr-1.5 text-xs font-semibold text-white/85 ring-1 ring-white/15">
            <span className="tabular-nums">Acaba em {formatLeft(left)}</span>
            <button type="button" disabled={renewing} onClick={() => void renew()} className="flex h-9 items-center rounded-full bg-emerald-400 px-3 text-xs font-semibold text-black transition active:scale-95 disabled:opacity-50">
              {renewing ? 'Renovando…' : `Continuar +${minutes} min`}
            </button>
          </div>
        )}
        {notice && (
          <p role="status" className="absolute bottom-2 mx-3 rounded-2xl bg-black/80 px-3 py-2 text-center text-xs font-semibold text-amber-300">
            {notice}
          </p>
        )}
      </div>

      {control && keyboard && <ScreenKeyboard inputRef={typeRef} onTyped={input.typed} onKey={input.key} />}

      {!hideBars && (
        <p data-screen-stats="" className={`px-3 text-center text-[11px] tabular-nums text-white/45 ${overlay ? 'absolute inset-x-0 bottom-14 z-10' : ''}`}>
          {footerText(stats.rate, stats.bytes)}
          {streaming ? '' : ' · quadro a quadro'}
        </p>
      )}

      {hideBars && (
        <button type="button" onClick={() => setBars(true)} className="absolute left-2 top-2 z-20 flex h-9 items-center rounded-full bg-black/60 px-3 text-xs font-semibold text-white/85 ring-1 ring-white/15 transition active:scale-95">
          Barras
        </button>
      )}

      <div className={`${hideBars ? 'hidden' : 'flex'} items-center gap-2 overflow-x-auto px-3 py-2 ${overlay ? 'absolute inset-x-0 bottom-0 z-10 bg-black/65 backdrop-blur-sm' : ''}`}>
        <ControlSwitch on={control} available={canControl} busy={toggling} onToggle={() => void toggleControl()} />
        {control && <ModeChips mode={mode} onChange={chooseMode} />}
        {control && <KeyboardChip open={keyboard} onToggle={openKeyboard} />}
        <button type="button" aria-pressed={save} onClick={toggleSave} className={save ? CHIP_ON : CHIP}>
          Economia de dados
        </button>
        {(overlay || canImmersive()) && (
          <button type="button" aria-pressed={overlay} onClick={() => void toggleImmersive()} className={overlay ? CHIP_ON : CHIP}>
            {overlay ? 'Sair da tela cheia' : 'Tela cheia deitada'}
          </button>
        )}
        {view.zoom > 1.01 && (
          <button type="button" aria-label={`Ajustar à tela (zoom ${formatZoom(view.zoom)})`} onClick={() => changeView(FIT)} className={CHIP}>
            Ajustar · {formatZoom(view.zoom)}
          </button>
        )}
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
