import type { ReactNode } from 'react'
import { OptionRow } from './option-row'
import type { NotchSettings } from '../lib/settings'
import type { SettingId } from '../lib/settings-pages'

/** Props de toda página dos Ajustes: o que está salvo e como mudar (salva na hora) */
export interface SettingsPageProps {
  settings: NotchSettings
  onChange: (next: NotchSettings) => void
}

// Linha de ajuste: ícone e nome à esquerda, opções à direita (mesmo alinhamento das chaves)
export function Field({ icon, label, settingId, children }: { icon: ReactNode; label: string; settingId?: SettingId; children: ReactNode }) {
  return (
    <div data-setting={settingId} className="flex items-center gap-2.5 px-1.5">
      <span className="grid size-[22px] shrink-0 place-items-center text-white/55">{icon}</span>
      <span className="w-[58px] shrink-0 truncate text-[12.5px] font-medium text-white/90">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="flex gap-1 rounded-full bg-white/[0.05] p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`h-6.5 flex-1 rounded-full text-[12px] font-semibold transition ${
            value === o.id ? 'bg-white/[0.16] text-white' : 'text-white/45 hover:text-white/80'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// Chave com a explicação logo abaixo (quebra em até 2 linhas, sem cortar)
export function DescribedOption({ icon, label, detail, on, onToggle, settingId }: { icon: ReactNode; label: string; detail: string; on: boolean; onToggle: () => void; settingId?: SettingId }) {
  return (
    <div data-setting={settingId}>
      <OptionRow compact icon={icon} label={label} detail={detail} on={on} disabled={false} onToggle={onToggle} />
      <p className="pr-12 pl-[42px] text-[10.5px] leading-snug text-white/40">{detail}</p>
    </div>
  )
}
