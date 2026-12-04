import type { SettingsPageProps } from './settings-parts'
import type { UsageApi } from '../hooks/use-usage'

// Ajustes › Uso da IA: status line do Claude Code e avisos. Encaixe da Fase R: a Fase S desenha
export function SettingsUsage({ settings, onChange, usage }: SettingsPageProps & { usage: UsageApi }) {
  void settings
  void onChange
  void usage
  return (
    <section className="card grid min-h-0 flex-1 place-items-center text-[11.5px] text-white/40">Uso da IA e avisos: em breve.</section>
  )
}
