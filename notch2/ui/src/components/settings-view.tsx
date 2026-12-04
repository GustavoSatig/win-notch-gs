import { useState } from 'react'
import { SettingsGeneral } from './settings-general'
import { SettingsBar } from './settings-bar'
import { SettingsClosed } from './settings-closed'
import { SettingsClaude } from './settings-claude'
import { SettingsNeko } from './settings-neko'
import { SettingsUsage } from './settings-usage'
import { SettingsModules } from './settings-modules'
import { SettingsAbout } from './settings-about'
import { SettingsSearch } from './settings-search'
import { SETTINGS_PAGES, type SettingsPage } from '../lib/settings-pages'
import type { UsageApi } from '../hooks/use-usage'
import type { NotchSettings } from '../lib/settings'

interface SettingsViewProps {
  settings: NotchSettings
  onChange: (next: NotchSettings) => void
  /** página aberta primeiro (padrão: Geral) */
  initialPage?: SettingsPage
  usage: UsageApi
}

// Tela de Ajustes do notch (engrenagem do cabeçalho): coluna de páginas à esquerda, a página à direita; cada mudança salva na hora
export function SettingsView({ settings, onChange, initialPage = 'general', usage }: SettingsViewProps) {
  const [page, setPage] = useState<SettingsPage>(initialPage)

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[120px_1fr] gap-2.5">
      <nav className="flex min-h-0 flex-col gap-0.5">
        <SettingsSearch />
        {SETTINGS_PAGES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setPage(id)}
            aria-current={page === id ? 'page' : undefined}
            className={`flex h-6 shrink-0 items-center gap-2 rounded-lg px-2 text-left text-[12px] font-semibold transition ${
              page === id ? 'bg-white/[0.14] text-white' : 'text-white/50 hover:bg-white/[0.06] hover:text-white/85'
            }`}
          >
            <Icon size={14} className="shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </nav>

      <div className="flex min-h-0 min-w-0 flex-col">
        {page === 'general' && <SettingsGeneral settings={settings} onChange={onChange} />}
        {page === 'bar' && <SettingsBar settings={settings} onChange={onChange} />}
        {page === 'closed' && <SettingsClosed settings={settings} onChange={onChange} />}
        {page === 'claude' && <SettingsClaude settings={settings} onChange={onChange} />}
        {page === 'neko' && <SettingsNeko settings={settings} onChange={onChange} />}
        {page === 'usage' && <SettingsUsage settings={settings} onChange={onChange} usage={usage} onNavigate={setPage} />}
        {page === 'modules' && <SettingsModules />}
        {page === 'about' && <SettingsAbout />}
      </div>
    </div>
  )
}
