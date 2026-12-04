import type { SettingsPageProps } from './settings-parts'

// Ajustes › Neko: cores, brilho e humores. Encaixe da Fase R: a Fase T desenha o editor
export function SettingsNeko({ settings, onChange }: SettingsPageProps) {
  void settings
  void onChange
  return (
    <section className="card grid min-h-0 flex-1 place-items-center text-[11.5px] text-white/40">Cores e humores do Neko: em breve.</section>
  )
}
