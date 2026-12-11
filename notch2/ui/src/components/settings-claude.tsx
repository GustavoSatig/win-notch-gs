import { MousePointerClick, SendHorizontal } from 'lucide-react'
import { IntegrationCard, VscodeTerminalBlock } from './integration-card'
import { OptionRow } from './option-row'
import { SettingsTabs, type SettingsPageProps } from './settings-parts'
import { useIntegration } from '../hooks/use-integration'
import { useModule } from '../hooks/use-modules'
import type { SettingsPage } from '../lib/settings-pages'

// Ajustes › Claude: saúde da integração com o Claude Code (esquerda) e como o notch conversa com o Claude Code e o Claude Desktop (direita)
// Abas no topo do cartão da esquerda: Integração | Uso da IA
export function SettingsClaude({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const integration = useIntegration()
  const desktopOn = useModule('claudeDesktop') // módulo desligado ou app ausente: a opção não faz nada
  const queueOn = useModule('queue')

  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
      <IntegrationCard api={integration} tabs={<SettingsTabs page="claude" onNavigate={onNavigate} />} />
      <section className="card flex min-h-0 min-w-0 flex-col gap-2 py-2.5">
        <VscodeTerminalBlock api={integration} />
        <div className="mt-auto">
          <OptionRow
            compact
            icon={<MousePointerClick size={15} />}
            label="Responder no Claude Desktop"
            settingId="claude.desktopClick"
            detail="Quando o Claude Desktop faz uma pergunta, a opção que você escolhe no notch é clicada dentro do app. Desligado, o notch só abre o app."
            on={settings.desktopClick && desktopOn}
            disabled={!desktopOn}
            onToggle={() => onChange({ ...settings, desktopClick: !settings.desktopClick })}
          />
          <OptionRow
            compact
            icon={<SendHorizontal size={15} />}
            label="Oferecer a fila ao terminar"
            settingId="claude.autoQueue"
            detail="O notch pergunta se roda o próximo item da fila da sessão que terminou. Sim continua o Claude; Não, ou sem resposta em 90 s, ela para e o item fica na fila."
            on={settings.autoQueue && queueOn}
            disabled={!queueOn}
            onToggle={() => onChange({ ...settings, autoQueue: !settings.autoQueue })}
          />
        </div>
      </section>
    </div>
  )
}
