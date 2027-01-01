import { ChevronRight } from 'lucide-react'
import { useContext, type ReactNode } from 'react'
import { OptionRow } from './option-row'
import type { NotchSettings } from '../lib/settings'
import { SettingsHiddenContext } from '../hooks/use-settings-hidden'
import { pageTabs, type SettingId, type SettingsPage } from '../lib/settings-pages'

/** Props de toda página dos Ajustes: o que está salvo e como mudar (salva na hora) */
export interface SettingsPageProps {
  settings: NotchSettings
  onChange: (next: NotchSettings) => void
}

// Linha de ajuste: ícone e nome à esquerda, opções à direita (mesmo alinhamento das chaves). wide 'auto': o nome ocupa o que precisa (nome que não cabe nas larguras fixas)
export function Field({ icon, label, settingId, children, wide = false }: { icon: ReactNode; label: string; settingId?: SettingId; children: ReactNode; wide?: boolean | 'auto' }) {
  return (
    <div data-setting={settingId} className="flex items-center gap-2.5 px-1.5">
      <span className="grid size-[22px] shrink-0 place-items-center text-white/55">{icon}</span>
      <span className={`${wide === 'auto' ? 'whitespace-nowrap' : wide ? 'w-[68px]' : 'w-[58px]'} shrink-0 truncate text-[12.5px] font-medium text-white/90`}>{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export function Segmented<T extends string>({ options, value, onChange, fit = false }: { options: { id: T; label: string }[]; value: T; onChange: (id: T) => void; fit?: boolean }) {
  return (
    <div className={`flex rounded-full bg-white/[0.05] p-0.5 ${fit ? 'w-fit gap-0.5' : 'gap-1'}`}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`h-6.5 rounded-full text-[12px] font-semibold transition ${fit ? 'px-1.5' : 'flex-1'} ${
            value === o.id ? 'bg-white/[0.16] text-white' : 'text-white/45 hover:text-white/80'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

interface DescribedOptionProps {
  icon: ReactNode
  label: string
  detail: string
  on: boolean
  onToggle: () => void
  settingId?: SettingId
  /** travada (não liga nem desliga) */
  disabled?: boolean
  /** travada: o porquê, mostrado no lugar da explicação */
  reason?: string
}

// Chave com a explicação logo abaixo (quebra em até 2 linhas, sem cortar); travada, mostra o motivo
export function DescribedOption({ icon, label, detail, on, onToggle, settingId, disabled = false, reason }: DescribedOptionProps) {
  const text = disabled && reason ? reason : detail
  return (
    <div data-setting={settingId}>
      <OptionRow compact icon={icon} label={label} detail={text} on={on} disabled={disabled} onToggle={onToggle} />
      <p className={`pr-12 pl-[42px] text-[11px] leading-snug ${disabled && reason ? 'text-amber-200/60' : 'text-white/50'}`}>{text}</p>
    </div>
  )
}

interface SettingsLinkProps {
  icon: ReactNode
  label: string
  /** uma linha só, sem cortar o rótulo */
  detail?: string
  /** pílula opcional antes da seta (ex.: "Ligado") */
  badge?: ReactNode
  onOpen: () => void
  settingId?: SettingId
}

// Linha-atalho: leva a outra página ou abre uma folha. A linha inteira é clicável (seta à direita)
export function SettingsLink({ icon, label, detail, badge, onOpen, settingId }: SettingsLinkProps) {
  return (
    <button
      type="button"
      data-setting={settingId}
      aria-label={detail ? `${label}: ${detail}` : label}
      onClick={onOpen}
      className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-[2px] text-left transition hover:bg-white/[0.05] focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none active:scale-[0.99]"
    >
      <span className="grid size-[22px] shrink-0 place-items-center text-white/55">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-medium text-white/90">{label}</span>
        {detail && <span className="block truncate text-[11px] text-white/50">{detail}</span>}
      </span>
      {badge}
      <ChevronRight size={14} className="shrink-0 text-white/40" />
    </button>
  )
}

// Abas de uma página que tem páginas-filhas (Geral | Módulos, Modo | Indicadores | Estilo, Claude | Uso da IA); some se a página não tem abas
export function SettingsTabs({ page, onNavigate }: { page: SettingsPage; onNavigate: (page: SettingsPage) => void }) {
  const hidden = useContext(SettingsHiddenContext)
  const tabs = pageTabs(page, hidden)
  if (tabs.length === 0) return null
  return (
    <div className="ml-1 flex h-6.5 shrink-0 gap-1 rounded-full bg-white/[0.05] p-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={tab.id === page}
          data-settings-tab={tab.id}
          onClick={() => onNavigate(tab.id)}
          className={`rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap transition ${tab.id === page ? 'bg-white/[0.16] text-white' : 'text-white/45 hover:text-white/80'}`}
        >
          {tab.parent ? tab.label : (tab.tabLabel ?? tab.label)}
        </button>
      ))}
    </div>
  )
}
