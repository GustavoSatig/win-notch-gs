import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { SettingsGeneral } from './settings-general'
import { SettingsClosed } from './settings-closed'
import { SettingsClaude } from './settings-claude'
import { SettingsNeko } from './settings-neko'
import { SettingsUsage } from './settings-usage'
import type { UsageApi } from '../hooks/use-usage'
import type { NotchSettings } from '../lib/settings'

export type SettingsPage = 'general' | 'closed' | 'claude' | 'neko' | 'usage'

const PAGES: { id: SettingsPage; label: string }[] = [
  { id: 'general', label: 'Geral' },
  { id: 'closed', label: 'Fechado' },
  { id: 'claude', label: 'Claude' },
  { id: 'neko', label: 'Neko' },
  { id: 'usage', label: 'Uso da IA' },
]

interface SettingsViewProps {
  settings: NotchSettings
  onChange: (next: NotchSettings) => void
  onBack: () => void
  /** página aberta primeiro (padrão: Geral) */
  initialPage?: SettingsPage
  usage: UsageApi
}

// Tela de Ajustes do notch (aberta pelo menu do botão direito): uma página por assunto; cada mudança salva na hora
export function SettingsView({ settings, onChange, onBack, initialPage = 'general', usage }: SettingsViewProps) {
  const [page, setPage] = useState<SettingsPage>(initialPage)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Ajustes
        </button>
        <nav className="flex gap-0.5 rounded-full bg-white/[0.05] p-0.5">
          {PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPage(p.id)}
              className={`h-5 rounded-full px-2.5 text-[11.5px] font-semibold transition ${
                page === p.id ? 'bg-white/[0.14] text-white' : 'text-white/45 hover:text-white/80'
              }`}
            >
              {p.label}
            </button>
          ))}
        </nav>
        <span className="flex-1" />
        <span className="text-[11.5px] text-white/40">salvo na hora</span>
      </div>

      {page === 'general' && <SettingsGeneral settings={settings} onChange={onChange} />}
      {page === 'closed' && <SettingsClosed settings={settings} onChange={onChange} />}
      {page === 'claude' && <SettingsClaude settings={settings} onChange={onChange} />}
      {page === 'neko' && <SettingsNeko settings={settings} onChange={onChange} />}
      {page === 'usage' && <SettingsUsage settings={settings} onChange={onChange} usage={usage} />}
    </div>
  )
}
