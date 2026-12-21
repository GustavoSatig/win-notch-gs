import { useEffect, useRef, useState, type RefObject } from 'react'
import { CLOSE_CONFIRM_MS, CLOSING_KEYS, diffTyped, KEY_LABELS, KEY_ROWS, MORE_KEYS, TYPE_PAD, type ScreenMode, type SpecialKey } from './screen-logic'

// Peças do modo Controlar do visualizador: a chave que liga o controle, o modo (toque direto ou touchpad) e o teclado (campo de digitação + fileira de teclas e combinações). O texto não é guardado:
// o campo só serve para o teclado do celular ter onde escrever, e cada mudança dele vira (apagou N, digitou X) para a fila do use-screen-input.ts.

const CHIP = 'flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-semibold text-white/85 ring-1 ring-white/15 transition active:scale-95 disabled:opacity-40'
const CHIP_ON = 'flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-emerald-400 px-3 text-xs font-semibold text-black transition active:scale-95 disabled:opacity-40'
const KEY_BTN = 'flex h-10 min-w-12 flex-1 items-center justify-center rounded-lg bg-white/10 px-2 text-sm font-semibold ring-1 ring-white/15 transition active:scale-95'
const CHIP_CONTROL = 'flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-red-500 px-3 text-xs font-semibold text-white transition active:scale-95 disabled:opacity-40'

/** Chave "Controlar" (desligada ao abrir). Sem o ajuste do PC fica apagada, com o motivo no título */
export function ControlSwitch({ on, available, busy, onToggle }: { on: boolean; available: boolean; busy: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={!available || busy}
      title={available ? undefined : 'No PC, ligue "Deixar o celular controlar a tela" em Ajustes › Celular'}
      onClick={onToggle}
      className={on ? CHIP_CONTROL : CHIP}
    >
      <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${on ? 'bg-white' : 'bg-white/45'}`} />
      Controlar{available ? '' : ' (desligado no PC)'}
    </button>
  )
}

/** Modo do controle: "Toque direto" (o dedo aponta o ponto da tela) ou "Touchpad" (o dedo move o ponteiro, como no notebook) */
export function ModeChips({ mode, onChange }: { mode: ScreenMode; onChange: (mode: ScreenMode) => void }) {
  const item = (value: ScreenMode, label: string) => (
    <button key={value} type="button" aria-pressed={mode === value} onClick={() => onChange(value)} className={mode === value ? CHIP_ON : CHIP}>
      {label}
    </button>
  )
  return (
    <div role="group" aria-label="Modo do controle" className="flex shrink-0 items-center gap-1.5">
      {item('direct', 'Toque direto')}
      {item('pad', 'Touchpad')}
    </div>
  )
}

export function KeyboardChip({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={open} onClick={onToggle} className={open ? CHIP_ON : CHIP}>
      Teclado
    </button>
  )
}

/** Campo que recebe o teclado do celular e a fileira de teclas especiais. `inputRef` deixa o botão "Teclado" focar o campo no mesmo toque (o celular só abre o teclado assim) */
export function ScreenKeyboard({ inputRef, onTyped, onKey }: { inputRef: RefObject<HTMLInputElement | null>; onTyped: (deleted: number, inserted: string) => void; onKey: (key: SpecialKey) => void }) {
  // O que o campo tinha da última vez (começa só com o enchimento)
  const mirror = useRef(TYPE_PAD)
  const composing = useRef(false)
  const [more, setMore] = useState(false)
  // Alt+F4 e Ctrl+W fecham coisas: o primeiro toque pede confirmação, o segundo (em 3 s) manda
  const [confirm, setConfirm] = useState<SpecialKey | null>(null)
  const confirmTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(confirmTimer.current), [])
  const press = (key: SpecialKey) => {
    if (CLOSING_KEYS.includes(key)) {
      window.clearTimeout(confirmTimer.current)
      if (confirm !== key) {
        setConfirm(key)
        confirmTimer.current = window.setTimeout(() => setConfirm(null), CLOSE_CONFIRM_MS)
        return
      }
      setConfirm(null)
    }
    onKey(key)
  }
  const keyButton = (key: SpecialKey) => (
    <button
      key={key}
      type="button"
      aria-label={KEY_LABELS[key].aria}
      // Não tira o foco do campo: o teclado do celular continua aberto
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => press(key)}
      className={confirm === key ? `${KEY_BTN} bg-red-400/80 text-black` : KEY_BTN}
    >
      {confirm === key ? 'Confirmar?' : KEY_LABELS[key].label}
    </button>
  )

  const normalize = (el: HTMLInputElement) => {
    // Campo vazio ou comprido demais volta ao enchimento: assim sempre há o que apagar, e o texto digitado não se acumula na tela
    if (el.value.length < TYPE_PAD.length / 2 || el.value.length > TYPE_PAD.length + 80) {
      el.value = TYPE_PAD
      mirror.current = TYPE_PAD
    }
  }
  const changed = (el: HTMLInputElement) => {
    const { deleted, inserted } = diffTyped(mirror.current, el.value)
    mirror.current = el.value
    if (deleted > 0 || inserted) onTyped(deleted, inserted)
    if (!composing.current) normalize(el)
  }

  return (
    <div className="flex flex-col gap-2 px-3 pb-2">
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
        onChange={(e) => changed(e.currentTarget)}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={(e) => {
          composing.current = false
          normalize(e.currentTarget)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onKey('enter')
          }
        }}
        // O cursor fica sempre no fim: o texto novo e o apagar valem para o fim do que se digitou
        onClick={(e) => {
          const el = e.currentTarget
          el.setSelectionRange(el.value.length, el.value.length)
        }}
        className="h-11 w-full rounded-xl bg-white/10 px-3 text-base text-white ring-1 ring-white/20 outline-none focus:ring-2 focus:ring-red-400"
      />
      <p className="text-xs text-white/45">O que você digitar aqui vai direto para a janela ativa do PC.</p>
      {KEY_ROWS.map((row, i) => (
        <div key={i} data-key-row="" className="flex gap-1.5 overflow-x-auto">
          {row.map(keyButton)}
        </div>
      ))}
      <button
        type="button"
        aria-expanded={more}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setMore((v) => !v)}
        className="flex h-8 items-center justify-center self-start rounded-full bg-white/10 px-3 text-xs font-semibold text-white/85 ring-1 ring-white/15 transition active:scale-95"
      >
        {more ? 'Menos teclas' : 'Mais teclas'}
      </button>
      {more && (
        <div data-key-row="more" className="flex flex-wrap gap-1.5">
          {MORE_KEYS.map(keyButton)}
        </div>
      )}
    </div>
  )
}
