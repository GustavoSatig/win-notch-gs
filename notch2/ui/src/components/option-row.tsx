import type { ReactNode } from 'react'
import type { SettingId } from '../lib/settings-pages'

interface OptionRowProps {
  icon: ReactNode
  label: string
  detail: string
  on: boolean
  disabled: boolean
  onToggle: () => void
  /** compacta: uma linha só, explicação no tooltip (listas que precisam caber sem rolar) */
  compact?: boolean
  /** com compact: linha ainda mais baixa (a coluna do Dock tem 9 linhas e precisa caber sem rolar) */
  dense?: boolean
  /** sem compact: explicação à vista com menos respiro em cima e embaixo e entrelinha curta (cartão com 4 linhas) */
  snug?: boolean
  /** sem compact: a explicação quebra em até 2 linhas em vez de cortar com reticências */
  wrap?: boolean
  /** identificador do ajuste (a busca dos Ajustes rola até ele) */
  settingId?: SettingId
  /** sem compact: a explicação vira aviso (âmbar), ex.: "Outro programa já usa Ctrl+Alt+J" */
  warn?: boolean
}

// Linha de opção com chave liga/desliga (a linha inteira é clicável)
export function OptionRow({ icon, label, detail, on, disabled, onToggle, compact = false, dense = false, snug = false, wrap = false, settingId, warn = false }: OptionRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      data-setting={settingId}
      onClick={onToggle}
      title={compact ? detail : undefined}
      className={`flex w-full items-center gap-2.5 rounded-xl px-1.5 text-left transition enabled:hover:bg-white/[0.05] focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none disabled:opacity-45 ${compact ? (dense ? 'py-px' : 'py-[2px]') : snug ? 'py-1' : 'py-1.5'}`}
    >
      <span className={`grid shrink-0 place-items-center text-white/55 ${dense ? 'size-5' : 'size-[22px]'}`}>{icon}</span>
      <span className={`min-w-0 flex-1 ${snug ? 'leading-tight' : wrap ? 'leading-snug' : ''}`}>
        <span className="block truncate text-[12.5px] font-medium text-white/90">{label}</span>
        {!compact && <span className={`block text-[11px] ${warn ? 'text-amber-300' : 'text-white/50'} ${wrap ? 'line-clamp-2' : 'truncate'}`}>{detail}</span>}
      </span>
      <Switch on={on} />
    </button>
  )
}

// Chave liga/desliga (só visual: o clique é da linha inteira)
export function Switch({ on }: { on: boolean }) {
  return (
    <span className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors ${on ? 'bg-[var(--accent-ui,#34d399)]' : 'bg-white/15'}`}>
      <span className={`absolute top-0.5 size-3.5 rounded-full bg-white shadow transition-[left] ${on ? 'left-[16px]' : 'left-0.5'}`} />
    </span>
  )
}
