import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type WheelEvent } from 'react'

const SEND_EVERY_MS = 120 // arrastando: manda no máximo ~8 valores por segundo ao host
const HOLD_LOCAL_MS = 1500 // depois de soltar, mostra o valor escolhido até o host confirmar

interface SliderProps {
  value: number | null
  label: string
  icon: ReactNode
  iconTitle: string
  onIconClick?: () => void
  onChange: (value: number) => void
  dimmed?: boolean
  /** menor (lista de apps) */
  compact?: boolean
  /** o 1º valor do host ainda não chegou: mostra "…" em vez de "n/d" */
  pending?: boolean
}

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)))

// Barra grossa (estilo central de controle): arrastar, clicar, rodinha do mouse ou setas
export function Slider({ value, label, icon, iconTitle, onIconClick, onChange, dimmed, compact = false, pending = false }: SliderProps) {
  const [local, setLocal] = useState<number | null>(null)
  const track = useRef<HTMLDivElement>(null)
  const lastSent = useRef(0)
  const sendTimer = useRef<number | undefined>(undefined)
  const release = useRef<number | undefined>(undefined)
  const disabled = value === null
  const shown = local ?? value ?? 0

  const emit = (v: number, force: boolean) => {
    const t = performance.now()
    window.clearTimeout(sendTimer.current)
    if (force || t - lastSent.current >= SEND_EVERY_MS) {
      lastSent.current = t
      onChange(v)
    } else {
      sendTimer.current = window.setTimeout(() => {
        lastSent.current = performance.now()
        onChange(v)
      }, SEND_EVERY_MS - (t - lastSent.current))
    }
  }
  const set = (v: number, force = false) => {
    window.clearTimeout(release.current)
    setLocal(v)
    emit(v, force)
  }
  const hold = () => {
    release.current = window.setTimeout(() => setLocal(null), HOLD_LOCAL_MS)
  }
  const fromPointer = (event: PointerEvent) => {
    const r = track.current!.getBoundingClientRect()
    return clamp(((event.clientX - r.left) / r.width) * 100)
  }

  const onKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 5 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -5 : 0
    if (!step) return
    event.preventDefault()
    set(clamp(shown + step), true)
    hold()
  }
  const onWheel = (event: WheelEvent) => {
    set(clamp(shown + (event.deltaY < 0 ? 2 : -2)))
    hold()
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        title={iconTitle}
        disabled={!onIconClick || disabled}
        onClick={onIconClick}
        className={`grid ${compact ? 'size-7' : 'size-8'} shrink-0 place-items-center rounded-full text-white/70 transition enabled:hover:bg-white/10 enabled:hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none disabled:cursor-default`}
      >
        {icon}
      </button>
      <div
        ref={track}
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        className={`relative ${compact ? 'h-7' : 'h-8'} flex-1 overflow-hidden rounded-full bg-white/[0.07] outline-none focus-visible:ring-1 focus-visible:ring-white/40 ${disabled ? 'opacity-40' : 'cursor-pointer'}`}
        onPointerDown={(event) => {
          if (disabled) return
          event.currentTarget.setPointerCapture(event.pointerId)
          set(fromPointer(event))
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) set(fromPointer(event))
        }}
        onPointerUp={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          set(fromPointer(event), true)
          hold()
        }}
        onKeyDown={disabled ? undefined : onKey}
        onWheel={disabled ? undefined : onWheel}
      >
        <div
          className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-100 ${dimmed ? 'bg-white/35' : 'bg-[var(--accent-fill,rgb(255_255_255/0.85))]'}`}
          style={{ width: `${shown}%` }}
        />
        <span className="absolute inset-y-0 left-3 flex max-w-[calc(100%-4.5rem)] items-center text-[11.5px] font-semibold text-white mix-blend-difference">
          <span className="truncate">{label}</span>
        </span>
        <span className="absolute inset-y-0 right-3 flex items-center text-[11.5px] font-semibold text-white tabular-nums mix-blend-difference">
          {disabled ? (pending ? '…' : 'n/d') : `${shown}%`}
        </span>
      </div>
    </div>
  )
}
