import { useContext } from 'react'
import { Switch } from './option-row'
import type { SettingsPageProps } from './settings-parts'
import { CapabilitiesContext } from '../hooks/use-capabilities'
import { MODULES, moduleAvailable, type ModuleInfo } from '../lib/modules'
import type { ModuleId } from '../lib/settings'

// Ajustes › Módulos: liga e desliga partes inteiras do notch. Desligado = o host nem lê (sem vigia, sem timer) e a tela some.
// Cada linha é clicável por inteiro (17 px: as 13 cabem no cartão); o que desligar tira fica na dica da linha
export function SettingsModules({ settings, onChange }: SettingsPageProps) {
  const capabilities = useContext(CapabilitiesContext)
  const toggle = (id: ModuleId) => onChange({ ...settings, modules: { ...settings.modules, [id]: !settings.modules[id] } })

  return (
    <section className="card flex min-h-0 min-w-0 flex-1 flex-col justify-around py-1">
      {MODULES.map((info) => (
        <ModuleRow key={info.id} info={info} on={settings.modules[info.id]} available={moduleAvailable(info, capabilities)} onToggle={() => toggle(info.id)} />
      ))}
    </section>
  )
}

function ModuleRow({ info, on, available, onToggle }: { info: ModuleInfo; on: boolean; available: boolean; onToggle: () => void }) {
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
      title={available ? info.off : `Indisponível: ${info.missing ?? 'este computador não tem o recurso'}`}
      className="flex h-[17px] w-full shrink-0 items-center gap-2.5 rounded-xl px-1.5 text-left transition enabled:hover:bg-white/[0.05] focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none disabled:opacity-45"
    >
      <span className="grid size-5 shrink-0 place-items-center text-white/55">
        <Icon size={15} />
      </span>
      <span className="w-[100px] shrink-0 truncate text-[12.5px] font-medium text-white/90">{info.label}</span>
      <span className="min-w-0 flex-1 truncate text-[11px] text-white/50">{available ? info.detail : `Indisponível: ${info.missing ?? 'recurso ausente'}`}</span>
      <Switch on={shown} />
    </button>
  )
}
