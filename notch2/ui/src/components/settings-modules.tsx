import { useContext } from 'react'
import { Switch } from './option-row'
import { SettingsTabs, type SettingsPageProps } from './settings-parts'
import { CapabilitiesContext } from '../hooks/use-capabilities'
import { MODULES, missingReason, moduleAvailable, type ModuleInfo } from '../lib/modules'
import type { ModuleId } from '../lib/settings'
import type { SettingsPage } from '../lib/settings-pages'

// Ajustes › Geral › Módulos: liga e desliga partes inteiras do notch. Desligado = o host nem lê (sem vigia, sem timer) e a tela some.
// Os 13 em duas colunas de 7 linhas; as abas Geral | Módulos ocupam a primeira vaga da coluna da esquerda (7 + 7 = 14 vagas).
// A linha é clicável por inteiro; o que o módulo é e o que desligar tira ficam na dica dela (em duas colunas o texto não cabe à vista)
export function SettingsModules({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const capabilities = useContext(CapabilitiesContext)
  const toggle = (id: ModuleId) => onChange({ ...settings, modules: { ...settings.modules, [id]: !settings.modules[id] } })
  const rows = Math.ceil((MODULES.length + 1) / 2) // a coluna da esquerda enche primeiro

  return (
    <section className="card flex min-h-0 min-w-0 flex-1 flex-col py-2">
      <div className="grid min-h-0 flex-1 grid-flow-col grid-cols-2 gap-x-2" style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
        <div className="flex items-center px-1.5">
          <SettingsTabs page="modules" onNavigate={onNavigate} />
        </div>
        {MODULES.map((info) => (
          <ModuleRow key={info.id} info={info} on={settings.modules[info.id]} available={moduleAvailable(info, capabilities)} reason={missingReason(info, settings.packs)} onToggle={() => toggle(info.id)} />
        ))}
      </div>
    </section>
  )
}

function ModuleRow({ info, on, available, reason, onToggle }: { info: ModuleInfo; on: boolean; available: boolean; reason: string | undefined; onToggle: () => void }) {
  const Icon = info.icon
  const shown = on && available
  return (
    <button
      type="button"
      role="switch"
      aria-checked={shown}
      disabled={!available}
      data-setting={`modules.${info.id}`}
      onClick={onToggle}
      title={available ? `${info.detail}\n${info.off}` : `Indisponível: ${reason ?? 'este computador não tem o recurso'}`}
      className="flex min-h-0 w-full items-center gap-2.5 rounded-xl px-1.5 text-left transition enabled:hover:bg-white/[0.05] focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none disabled:opacity-45"
    >
      <span className="grid size-5 shrink-0 place-items-center text-white/55">
        <Icon size={15} />
      </span>
      <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-white/90">{info.label}</span>
      {!available && <span className="shrink-0 text-[10.5px] text-amber-200/70">indisponível</span>}
      <Switch on={shown} />
    </button>
  )
}
