import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { createHold, HOLD_MS, type HoldController } from '../lib/hold'

interface HoldButtonProps {
  /** completou o tempo segurado */
  onHold: () => void
  children: ReactNode
  /** nome para leitor de tela e dica ("Segure para permitir este comando") */
  label: string
  size?: 'sm' | 'md'
}

// Botão que só vale segurado por HOLD_MS (comando perigoso): a barra enche uma vez por aperto (transição de largura, sem loop) e zera ao soltar.
// Mouse, toque e Espaço/Enter segurados. Quem usa põe `key` com o id do pedido: trocar de pedido desmonta o botão e zera tudo.
export function HoldButton({ onHold, children, label, size = 'md' }: HoldButtonProps) {
  const [holding, setHolding] = useState(false)
  const done = useRef(onHold)
  const control = useRef<HoldController | null>(null)
  useEffect(() => {
    done.current = onHold
  })
  useEffect(() => {
    const hold = createHold(
      () => done.current(),
      setHolding,
      { set: (fn, ms) => window.setTimeout(fn, ms), clear: (handle) => window.clearTimeout(handle as number) },
    )
    control.current = hold
    return () => hold.cancel()
  }, [])
  const stop = (event: MouseEvent) => event.stopPropagation()
  const pad = size === 'sm' ? 'h-7 px-3 text-[12px]' : 'h-8 px-3.5 text-[12.5px]'

  const key = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    control.current?.start()
  }

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-hold={holding ? 'on' : 'off'}
      onClick={stop}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.stopPropagation()
        control.current?.start()
      }}
      onPointerUp={() => control.current?.cancel()}
      onPointerLeave={() => control.current?.cancel()}
      onPointerCancel={() => control.current?.cancel()}
      onBlur={() => control.current?.cancel()}
      onKeyDown={key}
      onKeyUp={(event) => {
        if (event.key === ' ' || event.key === 'Enter') control.current?.cancel()
      }}
      onContextMenu={(event) => event.preventDefault()}
      className={`${pad} relative flex shrink-0 touch-none items-center gap-1.5 overflow-hidden rounded-full bg-rose-500/20 font-semibold text-rose-100 shadow-[inset_0_0_0_1px_rgb(251_113_133/0.7)] transition select-none hover:bg-rose-500/30 focus-visible:ring-2 focus-visible:ring-rose-300 focus-visible:outline-none`}
    >
      <span
        aria-hidden
        data-hold-bar
        className="absolute inset-y-0 left-0 bg-rose-500/70"
        style={{ width: holding ? '100%' : '0%', transition: holding ? `width ${HOLD_MS}ms linear` : 'none' }}
      />
      <span className="relative flex items-center gap-1.5">{children}</span>
    </button>
  )
}
