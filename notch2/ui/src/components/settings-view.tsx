import { useMemo, useState } from 'react'
import { SettingsGeneral } from './settings-general'
import { SettingsMode } from './settings-mode'
import { SettingsKeys } from './settings-keys'
import { SettingsClosed } from './settings-closed'
import { SettingsStyle } from './settings-style'
import { SettingsClaude } from './settings-claude'
import { SettingsNeko } from './settings-neko'
import { SettingsUsage } from './settings-usage'
import { SettingsModules } from './settings-modules'
import { SettingsAbout } from './settings-about'
import { SettingsSearch, SettingsSearchResults } from './settings-search'
import { SETTINGS_PAGES, type SettingsPage } from '../lib/settings-pages'
import { useCan } from '../hooks/use-capabilities'
import { firstResult, type SettingEntry } from '../lib/settings-index'
import { revealSetting } from '../lib/reveal-setting'
import type { UsageApi } from '../hooks/use-usage'
import type { NotchSettings } from '../lib/settings'

interface SettingsViewProps {
  settings: NotchSettings
  onChange: (next: NotchSettings) => void
  /** página aberta primeiro (padrão: Geral) */
  initialPage?: SettingsPage
  usage: UsageApi
  /** segura o painel aberto enquanto digita na busca */
  onTyping?: (typing: boolean) => void
}

// Tela de Ajustes do notch (engrenagem do cabeçalho): busca e coluna de páginas à esquerda, a página (ou os resultados da busca) à direita; cada mudança salva na hora
export function SettingsView({ settings, onChange, initialPage = 'general', usage, onTyping }: SettingsViewProps) {
  const canKeys = useCan('winKey') // sem a captura da tecla Win a página Teclado não se aplica
  const hidden = useMemo<SettingsPage[]>(() => (canKeys ? [] : ['keys']), [canKeys])
  const pages = SETTINGS_PAGES.filter((p) => !hidden.includes(p.id))
  const [pageRaw, setPage] = useState<SettingsPage>(initialPage)
  const page: SettingsPage = hidden.includes(pageRaw) ? 'general' : pageRaw
  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''

  const pick = (entry: SettingEntry) => {
    setQuery('')
    setPage(entry.page)
    revealSetting(entry.id)
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[120px_1fr] gap-2.5">
      <nav className="flex min-h-0 flex-col gap-px">
        <SettingsSearch
          value={query}
          onChange={setQuery}
          onTyping={onTyping}
          onSubmit={() => {
            const first = firstResult(query, hidden)
            if (first) pick(first)
          }}
        />
        {pages.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setQuery('')
              setPage(id)
            }}
            aria-current={!searching && page === id ? 'page' : undefined}
            className={`flex h-[20px] shrink-0 items-center gap-2 rounded-lg px-2 text-left text-[12px] font-semibold transition ${
              !searching && page === id ? 'bg-white/[0.14] text-white' : 'text-white/50 hover:bg-white/[0.06] hover:text-white/85'
            }`}
          >
            <Icon size={14} className="shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </nav>

      <div className="flex min-h-0 min-w-0 flex-col">
        {searching && <SettingsSearchResults query={query} onPick={pick} hidden={hidden} />}
        {!searching && page === 'general' && <SettingsGeneral settings={settings} onChange={onChange} />}
        {!searching && page === 'mode' && <SettingsMode settings={settings} onChange={onChange} />}
        {!searching && page === 'keys' && <SettingsKeys settings={settings} onChange={onChange} />}
        {!searching && page === 'closed' && <SettingsClosed settings={settings} onChange={onChange} />}
        {!searching && page === 'style' && <SettingsStyle settings={settings} onChange={onChange} />}
        {!searching && page === 'claude' && <SettingsClaude settings={settings} onChange={onChange} />}
        {!searching && page === 'neko' && <SettingsNeko settings={settings} onChange={onChange} />}
        {!searching && page === 'usage' && <SettingsUsage settings={settings} onChange={onChange} usage={usage} onNavigate={setPage} />}
        {!searching && page === 'modules' && <SettingsModules settings={settings} onChange={onChange} />}
        {!searching && page === 'about' && <SettingsAbout />}
      </div>
    </div>
  )
}
