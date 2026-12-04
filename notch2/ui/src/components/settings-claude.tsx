import { MousePointerClick, SendHorizontal } from 'lucide-react'
import { DescribedOption, type SettingsPageProps } from './settings-parts'

// Ajustes › Claude: como o notch conversa com o Claude Code e o Claude Desktop
export function SettingsClaude({ settings, onChange }: SettingsPageProps) {
  return (
    <section className="card flex min-h-0 min-w-0 flex-1 flex-col justify-around py-2.5">
      <DescribedOption
        icon={<MousePointerClick size={15} />}
        label="Responder no Claude Desktop"
        settingId="claude.desktopClick"
        detail="Quando o Claude Desktop faz uma pergunta, a opção que você escolhe no notch é clicada dentro do app. Desligado, o notch só abre o app."
        on={settings.desktopClick}
        onToggle={() => onChange({ ...settings, desktopClick: !settings.desktopClick })}
      />
      <DescribedOption
        icon={<SendHorizontal size={15} />}
        label="Oferecer a fila quando a sessão termina"
        settingId="claude.autoQueue"
        detail="O notch pergunta se roda o próximo item da fila da sessão que terminou. Sim continua o Claude; Não, ou sem resposta em 90 s, ela para e o item fica na fila."
        on={settings.autoQueue}
        onToggle={() => onChange({ ...settings, autoQueue: !settings.autoQueue })}
      />
    </section>
  )
}
