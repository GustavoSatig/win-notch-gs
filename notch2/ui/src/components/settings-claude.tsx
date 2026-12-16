import { Bell, MousePointerClick, SendHorizontal } from 'lucide-react'
import { IntegrationCard, VscodeTerminalBlock } from './integration-card'
import { OptionRow } from './option-row'
import { SettingsTabs, type SettingsPageProps } from './settings-parts'
import { useIntegration } from '../hooks/use-integration'
import { useModule } from '../hooks/use-modules'
import type { SettingsPage } from '../lib/settings-pages'
import type { UsageApi } from '../hooks/use-usage'

// Ajustes › Claude: saúde da integração com o Claude Code (esquerda) e como o notch conversa com o Claude Code e o Claude Desktop (direita)
// Abas no topo do cartão da esquerda: Integração | Uso da IA. A linha "Status line" tem o botão Instalar/Remover (a aba Uso da IA só aponta para cá)
export function SettingsClaude({ settings, onChange, onNavigate, usage }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void; usage: UsageApi }) {
  const integration = useIntegration()
  const desktopOn = useModule('claudeDesktop') // módulo desligado ou app ausente: a opção não faz nada
  const queueOn = useModule('queue')
  const installed = usage.status?.state === 'ours' || usage.status?.state === 'chained'
  const canInstall = usage.status?.state === 'none' || usage.status?.state === 'other'
  const statusLineAction =
    installed || canInstall ? (
      <button
        type="button"
        onClick={() => usage.install(installed)}
        className={`h-[18px] shrink-0 rounded-full px-2 text-[11px] leading-none font-semibold transition active:scale-95 ${
          installed ? 'bg-white/[0.08] text-white/70 hover:bg-white/[0.14]' : 'bg-emerald-400/20 text-emerald-200 hover:bg-emerald-400/30'
        }`}
      >
        {installed ? 'Remover' : 'Instalar'}
      </button>
    ) : undefined

  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
      <IntegrationCard api={integration} tabs={<SettingsTabs page="claude" onNavigate={onNavigate} />} statusLineAction={statusLineAction} />
      {/* três linhas compactas embaixo do bloco do terminal: entrelinha de 13 px no texto dele e linhas densas para tudo caber sem rolar */}
      <section className="card flex min-h-0 min-w-0 flex-col gap-2 py-2 [&_p]:leading-[13px]">
        <VscodeTerminalBlock api={integration} />
        <div className="mt-auto">
          <OptionRow
            compact
            dense
            icon={<Bell size={15} />}
            label="Som do Claude"
            settingId="claude.sound"
            detail="Som do Windows quando o Claude termina, pede algo ou o foco acaba (mudo no Modo Jogo)."
            on={settings.sound}
            disabled={false}
            onToggle={() => onChange({ ...settings, sound: !settings.sound })}
          />
          <OptionRow
            compact
            dense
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
            dense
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
