import { SettingsPhoneMirror } from './settings-phone-mirror'
import { SettingsPhoneScreen } from './settings-phone-screen'
import { SettingsPhoneTouchpad } from './settings-phone-touchpad'
import { SettingsTabs, type SettingsPageProps } from './settings-parts'
import { usePhoneInfo } from '../hooks/use-phone'
import type { SettingsPage } from '../lib/settings-pages'

// Ajustes › Celular › Tela: o que o celular pode fazer no PC (ver e controlar a tela, touchpad e teclado, notch inteiro).
// As quatro linhas ficam sempre à vista (apagadas com a ponte desligada). Só lê o estado da ponte (usePhoneInfo): o QR e o phoneWatch são da aba Conexão.
// Textos de apoio com entrelinha de 13 px e blocos mais juntos para as duas colunas caberem na altura da página sem rolar
const COMPACT = 'flex flex-col gap-1.5 px-1.5 [&_p]:leading-[13px] [&>div]:gap-0.5'

export function SettingsPhoneRemote({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const viewers = usePhoneInfo().state?.mirrorViewers ?? 0
  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
      <section className="card flex min-h-0 min-w-0 flex-col gap-1.5 py-2">
        <div className="flex items-center px-1.5">
          <SettingsTabs page="phoneRemote" onNavigate={onNavigate} />
        </div>
        <div className={COMPACT}>
          <SettingsPhoneScreen settings={settings} onChange={onChange} />
        </div>
      </section>

      <section className="card flex min-h-0 min-w-0 flex-col py-2">
        <div className={COMPACT}>
          <SettingsPhoneTouchpad settings={settings} onChange={onChange} />
          <SettingsPhoneMirror settings={settings} onChange={onChange} viewers={viewers} />
        </div>
      </section>
    </div>
  )
}
