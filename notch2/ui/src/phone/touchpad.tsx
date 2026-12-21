import { useCallback, useEffect, useRef, useState } from 'react'
import { sendAction, type NoteTarget } from './phone-api'
import { touchSend, touchStart, touchStop } from './touchpad-api'
import {
  backspaceEvents,
  ENDING_TOUCH_ERRORS,
  gestureCancel,
  gestureDown,
  gestureHold,
  gestureMove,
  gestureUp,
  IDLE_END_MS,
  newGesture,
  PAD_KEY_LABELS,
  PAD_KEYS,
  pushEvent,
  SEND_MS,
  takeBatch,
  textEvents,
  TOUCH_ERROR_TEXT,
  type PadEvent,
  type PadKey,
  type TouchError,
} from './touchpad-logic'
import { diffTyped, formatLeft, screenLeftSeconds, TYPE_PAD } from './screen-logic'
import { useWakeLock } from './use-wake-lock'

// "Touchpad e teclado" no detalhe de um note (aba Tela): o celular vira touchpad e teclado do PC, SEM ver a tela. Um dedo move (toque = clique, segurar = arrastar),
// dois dedos rolam (toque com dois = botão direito), teclado do celular, fileira de teclas e botões de mídia e volume. O PC mostra "Controle pelo celular" no notch e
// corta sozinho se o mouse ou o teclado dele mexerem. Nada do que se digita é guardado: só passa pelo corpo do pedido. Mídia e volume usam as ações da ponte.

const BTN = 'flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl bg-white/10 px-2 text-sm font-semibold ring-1 ring-white/15 transition active:scale-[0.97] disabled:opacity-40'
const KEY = 'flex h-10 min-w-11 shrink-0 items-center justify-center rounded-lg bg-white/10 px-2.5 text-sm font-semibold ring-1 ring-white/15 transition active:scale-95'
const NO_CONTINUE: readonly TouchError[] = ['revoked', 'owner', 'closed', 'apioff', 'off', 'game', 'busy', 'limit']

export function PcTouchpad({ note, enabled, volume, gameMode, blocked, onRevoked }: { note: NoteTarget; enabled: boolean; volume: number | null; gameMode: boolean; blocked: boolean; onRevoked: () => void }) {
  const { host, token } = note
  const [until, setUntil] = useState<number | null>(null)
  const [starting, setStarting] = useState(false)
  const [ended, setEnded] = useState<TouchError | 'time' | 'idle' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [keyboard, setKeyboard] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const alive = useRef(true)
  const active = useRef(false)
  const queue = useRef<PadEvent[]>([])
  const sending = useRef(false)
  const seq = useRef(0)
  const lastSent = useRef(0)
  const gesture = useRef(newGesture())
  const inputRef = useRef<HTMLInputElement | null>(null)
  const mirror = useRef(TYPE_PAD)
  // Com o touchpad aberto o celular não apaga (apagar esconde a aba e a sessão cai)
  useWakeLock(until !== null)

  const finish = useCallback(
    (reason: TouchError | 'time' | 'idle' | 'user') => {
      if (!active.current && reason !== 'user') return
      active.current = false
      queue.current = []
      touchStop({ host, token })
      if (!alive.current) return
      setUntil(null)
      setKeyboard(false)
      setEnded(reason === 'user' ? null : reason)
      if (reason === 'revoked') onRevoked()
    },
    [host, token, onRevoked],
  )

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (active.current) {
        active.current = false
        touchStop({ host, token })
      }
    }
  }, [host, token])

  // A aba escondida (celular no bolso) encerra: nada fica controlando o PC sem ninguém olhando
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && active.current) finish('user')
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [finish])

  const pump = useCallback(async () => {
    if (sending.current || !active.current) return
    sending.current = true
    try {
      while (active.current && queue.current.length > 0) {
        const { batch, rest } = takeBatch(queue.current)
        queue.current = rest
        seq.current += 1
        const result = await touchSend({ host, token }, seq.current, batch)
        if (!alive.current || !active.current) return
        if (result.error === null) {
          setNotice(null)
          continue
        }
        if (ENDING_TOUCH_ERRORS.includes(result.error)) {
          finish(result.error)
          return
        }
        if (result.error === 'locked') queue.current = []
        setNotice(TOUCH_ERROR_TEXT[result.error])
        if (result.error === 'rate') await new Promise((r) => window.setTimeout(r, 200))
      }
    } finally {
      sending.current = false
    }
  }, [host, token, finish])

  const emit = useCallback(
    (events: PadEvent[]) => {
      if (!active.current || events.length === 0) return
      lastSent.current = Date.now()
      for (const ev of events) queue.current = pushEvent(queue.current, ev)
    },
    [],
  )

  // Um lote a cada SEND_MS (os movimentos se somam enquanto isso); o relógio também vigia o segurar e os prazos
  useEffect(() => {
    if (until === null) return
    const timer = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      emit(gestureHold(gesture.current, performance.now()))
      void pump()
      if (t >= until) finish('time')
      else if (t - lastSent.current > IDLE_END_MS) finish('idle')
    }, SEND_MS)
    return () => window.clearInterval(timer)
  }, [until, emit, pump, finish])

  const open = useCallback(async () => {
    setStarting(true)
    setEnded(null)
    setNotice(null)
    const result = await touchStart({ host, token })
    if (!alive.current) {
      if (result.ok) touchStop({ host, token })
      return
    }
    setStarting(false)
    if (result.ok) {
      active.current = true
      queue.current = []
      gesture.current = newGesture()
      lastSent.current = Date.now()
      setNow(Date.now())
      setUntil(result.until)
    } else {
      if (result.error === 'revoked') onRevoked()
      setEnded(result.error)
    }
  }, [host, token, onRevoked])

  // Mídia e volume usam as ações da ponte (não injetam tecla)
  const act = useCallback(
    async (body: Parameters<typeof sendAction>[1]) => {
      lastSent.current = Date.now()
      const r = await sendAction({ host, token }, body)
      if (alive.current && !r.ok) setNotice('Não deu para fazer isso agora.')
    },
    [host, token],
  )

  const keyPress = (n: PadKey) => {
    if (n === 'alt+f4' && !confirmClose) {
      setConfirmClose(true)
      window.setTimeout(() => alive.current && setConfirmClose(false), 3000)
      return
    }
    setConfirmClose(false)
    emit([{ k: 'key', n }])
  }

  const typed = (el: HTMLInputElement) => {
    const { deleted, inserted } = diffTyped(mirror.current, el.value)
    mirror.current = el.value
    if (deleted > 0) emit(backspaceEvents(deleted))
    if (inserted) emit(textEvents(inserted))
    if (el.value.length < TYPE_PAD.length / 2 || el.value.length > TYPE_PAD.length + 80) {
      el.value = TYPE_PAD
      mirror.current = TYPE_PAD
    }
  }

  if (!enabled) return null
  const left = until === null ? 0 : screenLeftSeconds(until, now)

  if (until === null) {
    const canStart = !starting && !blocked && !gameMode
    const again = ended !== null && !NO_CONTINUE.includes(ended as TouchError)
    const label = starting ? 'Abrindo…' : again ? 'Continuar' : 'Usar como touchpad'
    return (
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-white/50">Touchpad e teclado</p>
        <div className="flex gap-2">
          <button type="button" disabled={!canStart} onClick={() => void open()} className={BTN}>
            {label}
          </button>
        </div>
        <p className="text-xs text-white/45">Mexe o mouse, clica, rola e digita no PC sem mostrar a tela, por até 10 min. O PC avisa "Controle pelo celular"; mexer no mouse ou no teclado do PC corta na hora.</p>
        {gameMode && <p className="text-xs text-white/45">No Modo Jogo o touchpad não funciona.</p>}
        {ended !== null && (
          <p role="status" className="text-sm text-amber-300">
            {ended === 'time' ? 'Os 10 minutos acabaram.' : ended === 'idle' ? 'Parou por falta de uso (60 s sem toque).' : TOUCH_ERROR_TEXT[ended]}
          </p>
        )}
      </div>
    )
  }

  const pad = gesture.current
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-white/50">Touchpad · {formatLeft(left)}</p>
        <button type="button" onClick={() => finish('user')} className="flex h-9 items-center rounded-full bg-red-400/90 px-4 text-sm font-semibold text-black transition active:scale-95">
          Parar
        </button>
      </div>
      <div
        role="application"
        aria-label="Touchpad: um dedo move, toque clica, segurar arrasta, dois dedos rolam"
        className="flex h-64 touch-none items-center justify-center rounded-2xl bg-white/[0.07] text-xs text-white/35 ring-1 ring-white/15 select-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          gestureDown(pad, e.pointerId, e.clientX, e.clientY, performance.now())
        }}
        onPointerMove={(e) => emit(gestureMove(pad, e.pointerId, e.clientX, e.clientY, performance.now()))}
        onPointerUp={(e) => emit(gestureUp(pad, e.pointerId, performance.now()))}
        onPointerCancel={() => emit(gestureCancel(pad))}
        onLostPointerCapture={(e) => emit(gestureUp(pad, e.pointerId, performance.now() + 10_000))}
      >
        Passe o dedo aqui
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => emit([{ k: 'c', b: 'l' }])} className={BTN}>
          Clique
        </button>
        <button type="button" onClick={() => emit([{ k: 'c', b: 'r' }])} className={BTN}>
          Botão direito
        </button>
        <button
          type="button"
          aria-pressed={keyboard}
          onClick={() => {
            const next = !keyboard
            setKeyboard(next)
            if (next) {
              mirror.current = TYPE_PAD
              window.setTimeout(() => inputRef.current?.focus(), 0)
            }
          }}
          className={BTN}
        >
          Teclado
        </button>
      </div>
      {keyboard && (
        <input
          ref={inputRef}
          type="text"
          inputMode="text"
          enterKeyHint="send"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-label="Digitar no PC"
          defaultValue={TYPE_PAD}
          onChange={(e) => typed(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              emit([{ k: 'key', n: 'enter' }])
            }
          }}
          onClick={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
          className="h-11 w-full rounded-xl bg-white/10 px-3 text-base text-white ring-1 ring-white/20 outline-none focus:ring-2 focus:ring-red-400"
        />
      )}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {PAD_KEYS.map((n) => (
          <button key={n} type="button" aria-label={PAD_KEY_LABELS[n].aria} onMouseDown={(e) => e.preventDefault()} onClick={() => keyPress(n)} className={n === 'alt+f4' && confirmClose ? `${KEY} bg-red-400/80 text-black` : KEY}>
            {n === 'alt+f4' && confirmClose ? 'Confirmar?' : PAD_KEY_LABELS[n].label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="button" aria-label="Faixa anterior" onClick={() => void act({ action: 'media.previous' })} className={BTN}>
          ⏮
        </button>
        <button type="button" aria-label="Tocar ou pausar" onClick={() => void act({ action: 'media.playPause' })} className={BTN}>
          ⏯
        </button>
        <button type="button" aria-label="Próxima faixa" onClick={() => void act({ action: 'media.next' })} className={BTN}>
          ⏭
        </button>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={volume === null} aria-label="Diminuir o volume" onClick={() => volume !== null && void act({ action: 'sound.volume', value: Math.max(0, volume - 5) })} className={BTN}>
          Vol −
        </button>
        <button type="button" aria-label="Mudo" onClick={() => void act({ action: 'sound.muteToggle' })} className={BTN}>
          Mudo
        </button>
        <button type="button" disabled={volume === null} aria-label="Aumentar o volume" onClick={() => volume !== null && void act({ action: 'sound.volume', value: Math.min(100, volume + 5) })} className={BTN}>
          Vol +
        </button>
      </div>
      {notice && (
        <p role="status" className="text-sm text-amber-300">
          {notice}
        </p>
      )}
    </div>
  )
}
