import { useContext, useEffect, useMemo, useState } from 'react'
import { SettingsGeneral } from './settings-general'
import { SettingsMode } from './settings-mode'
import { SettingsDock } from './settings-dock'
import { SettingsKeys } from './settings-keys'
import { SettingsItems } from './settings-items'
import { SettingsStyle } from './settings-style'
import { SettingsProfiles } from './settings-profiles'
import { SettingsClaude } from './settings-claude'
import { SettingsNeko } from './settings-neko'
import { SettingsUsage } from './settings-usage'
import { SettingsPhone } from './settings-phone'
import { SettingsPhoneRemote } from './settings-phone-remote'
import { SettingsShortcuts } from './settings-shortcuts'
import { SettingsModules } from './settings-modules'
import { SettingsAbout } from './settings-about'
import { SettingsSearch, SettingsSearchResults } from './settings-search'
import { SettingsHiddenContext } from '../hooks/use-settings-hidden'
import { navOwner, navPages, withHiddenChildren, type SettingsPage } from '../lib/settings-pages'
import { can as hasCapability, type Capability } from '../lib/capabilities'
import { CapabilitiesContext, useCan } from '../hooks/use-capabilities'
import { firstResult, type SettingEntry } from '../lib/settings-index'
import { revealSetting } from '../lib/reveal-setting'
import type { UsageApi } from '../hooks/use-usage'
import type { NotchSettings } from '../lib/settings'

interface SettingsViewProps {
  settings: NotchSettings
  onChange: (next: NotchSettings) => void
  /** página aberta primeiro (padrão: Geral) */
  initialPage?: SettingsPage
  /** avisa a página que a tela mostra (ao abrir e a cada troca); o notch guarda para reabrir nela */
  onPage?: (page: SettingsPage) => void
  usage: UsageApi
  /** segura o painel aberto enquanto digita na busca */
  onTyping?: (typing: boolean) => void
}

const noTyping = () => {} // referência fixa: o hook do campo de texto desliga o teclado quando a função muda

// Tela de Ajustes do notch (engrenagem do cabeçalho): busca e coluna de páginas à esquerda, a página (ou os resultados da busca) à direita; cada mudança salva na hora
export function SettingsView({ settings, onChange, initialPage = 'general', onPage, usage, onTyping }: SettingsViewProps) {
  const canWinKey = useCan('winKey') // a captura da tecla Win
  const canKeyOsd = useCan('keyOsd') // o aviso próprio das teclas de volume
  const canMicKey = useCan('micKey') // o atalho do mudo do microfone
  const canDock = useCan('dock') // sem o dock a página Dock não se aplica
  const canTailscale = useCan('tailscale') // a chave do Tailscale vive na página Celular, mesmo sem a ponte (sem node)
  const canPhone = useCan('phone') || canTailscale // sem node e sem tailscale.exe a página Celular não se aplica
  const hasShortcuts = useCan('shortcuts')
  const canPhoneBridge = useCan('phone')
  const canProfiles = useCan('profiles') // sem os perfis do host a aba não existe
  const canShortcuts = hasShortcuts && canPhoneBridge // os atalhos são botões do celular: sem a ponte ou sem o host do Windows a página não se aplica
  // Teclado só some sem a tecla Win E sem o aviso de volume E sem o atalho do microfone (cada linha dele já some sozinha sem a capacidade dela)
  const hasKeys = canWinKey || canKeyOsd || canMicKey
  // as filhas das escondidas também saem (a busca, a coluna e as abas usam esta mesma lista)
  const hidden = useMemo<SettingsPage[]>(
    () => withHiddenChildren([...(hasKeys ? [] : (['keys'] as const)), ...(canDock ? [] : (['dock'] as const)), ...(canPhone ? [] : (['phone'] as const)), ...(canPhoneBridge ? [] : (['phoneRemote'] as const)), ...(canShortcuts ? [] : (['shortcuts'] as const)), ...(canProfiles ? [] : (['profiles'] as const))]),
    [hasKeys, canDock, canPhone, canPhoneBridge, canShortcuts, canProfiles],
  )
  const capabilities = useContext(CapabilitiesContext)
  const can = useMemo(() => (capability: Capability) => hasCapability(capabilities, capability), [capabilities])
  const pages = navPages(hidden)
  const [pageRaw, setPage] = useState<SettingsPage>(initialPage)
  const page: SettingsPage = hidden.includes(pageRaw) ? 'general' : pageRaw
  useEffect(() => {
    onPage?.(page)
  }, [onPage, page])
  // soma a cada clique na coluna: a página remonta (fecha folha e volta à primeira aba), inclusive a que já está aberta
  const [nonce, setNonce] = useState(0)
  const owner = navOwner(page)
  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''

  const pick = (entry: SettingEntry) => {
    setQuery('')
    setPage(entry.page)
    revealSetting(entry.id, entry.fallback)
  }

  return (
    <SettingsHiddenContext.Provider value={hidden}>
    <div className="grid min-h-0 flex-1 grid-cols-[120px_1fr] gap-2.5">
      {/* Menu fino: busca e 8 páginas cabem na altura do painel sem rolar; se um dia houver mais páginas, o menu rola (barra fina) em vez de passar do fundo */}
      <nav className="notch-nav flex min-h-0 flex-col gap-px overflow-y-auto">
        <SettingsSearch
          value={query}
          onChange={setQuery}
          onTyping={onTyping}
          onSubmit={() => {
            const first = firstResult(query, hidden, can)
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
              setNonce((n) => n + 1)
            }}
            aria-current={!searching && owner === id ? 'page' : undefined}
            className={`flex h-[18px] shrink-0 items-center gap-2 rounded-md px-2 text-left text-[11.5px] leading-none font-semibold transition ${
              !searching && owner === id ? 'bg-white/[0.14] text-white' : 'text-white/50 hover:bg-white/[0.06] hover:text-white/85'
            }`}
          >
            <Icon size={13} className="shrink-0" />
            <span className="truncate leading-[18px]">{label}</span>
          </button>
        ))}
      </nav>

      <div key={`${page}-${nonce}`} data-settings-pane="" className="flex min-h-0 min-w-0 flex-col">
        {searching && <SettingsSearchResults query={query} onPick={pick} hidden={hidden} can={can} />}
        {!searching && page === 'general' && <SettingsGeneral settings={settings} onChange={onChange} onNavigate={setPage} />}
        {!searching && page === 'mode' && <SettingsMode settings={settings} onChange={onChange} onNavigate={setPage} />}
        {!searching && page === 'dock' && <SettingsDock settings={settings} onChange={onChange} onNavigate={setPage} />}
        {!searching && page === 'keys' && <SettingsKeys settings={settings} onChange={onChange} />}
        {!searching && page === 'items' && <SettingsItems settings={settings} onChange={onChange} onNavigate={setPage} onTyping={onTyping} />}
        {!searching && page === 'style' && <SettingsStyle settings={settings} onChange={onChange} onNavigate={setPage} />}
        {!searching && page === 'profiles' && <SettingsProfiles settings={settings} onChange={onChange} onNavigate={setPage} onTyping={onTyping ?? noTyping} />}
        {!searching && page === 'claude' && <SettingsClaude settings={settings} onChange={onChange} onNavigate={setPage} usage={usage} />}
        {!searching && page === 'neko' && <SettingsNeko settings={settings} onChange={onChange} />}
        {!searching && page === 'usage' && <SettingsUsage settings={settings} onChange={onChange} usage={usage} onNavigate={setPage} onTyping={onTyping} />}
        {!searching && page === 'phone' && <SettingsPhone settings={settings} onChange={onChange} onNavigate={setPage} />}
        {!searching && page === 'phoneRemote' && <SettingsPhoneRemote settings={settings} onChange={onChange} onNavigate={setPage} />}
        {!searching && page === 'shortcuts' && <SettingsShortcuts settings={settings} onChange={onChange} onNavigate={setPage} onTyping={onTyping ?? noTyping} />}
        {!searching && page === 'modules' && <SettingsModules settings={settings} onChange={onChange} onNavigate={setPage} />}
        {!searching && page === 'about' && <SettingsAbout settings={settings} onChange={onChange} />}
      </div>
    </div>
    </SettingsHiddenContext.Provider>
  )
}
