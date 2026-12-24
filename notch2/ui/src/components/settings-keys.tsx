import { AppWindow, Bell, GalleryHorizontal, Hash, Keyboard, Layers, Mic, PanelsTopLeft, Shield, ShieldCheck, SlidersHorizontal, Volume2 } from 'lucide-react'
import { DescribedOption, Segmented, type SettingsPageProps } from './settings-parts'
import { OptionRow, Switch } from './option-row'
import { useWinKey } from '../hooks/use-win-key'
import { useAskKeysCap, useCan } from '../hooks/use-capabilities'
import { useModule } from '../hooks/use-modules'
import { useMicKey } from '../hooks/use-mic'
import { useAskKeysState } from '../hooks/use-ask-keys'
import type { WinKeySettings } from '../lib/settings'
import type { WinKeyReason } from '../lib/winkey'
import { MIC_HOTKEY_OPTIONS, micKeyStatus, type MicHotkey } from '../lib/mic'
import { askKeysStatus } from '../lib/ask-keys'

const PAUSE_REASON: Record<WinKeyReason, string> = {
  game: 'Modo Jogo',
  fullscreen: 'tela cheia',
  anticheat: 'anti-cheat aberto',
  noUi: 'notch carregando',
}

// Ajustes › Teclado: a tecla Win abre partes do notch no lugar do Menu Iniciar do Windows (esquerda) e os atalhos dela, mais o aviso das teclas de volume (direita).
// A página aparece com a tecla Win OU com o aviso de volume; sem a captura da Win ficam só as teclas de volume
export function SettingsKeys({ settings, onChange }: SettingsPageProps) {
  const { winKey } = settings
  const info = useWinKey()
  const canTray = useCan('tray') // Win+B abre a bandeja
  const canTasks = useCan('windowsView') // Win+Tab: visão de tarefas do notch
  const canDock = useCan('dock') // Win+1…9 abrem o app N do dock
  const canWin = useCan('winKey') // captura da tecla Win (as linhas dela somem sem ela)
  const canKeyOsd = useCan('keyOsd') // aviso próprio das teclas de volume (só no Windows com o gancho carregado)
  const canMicKey = useCan('micKey') // atalho do mudo do microfone (RegisterHotKey; só no Windows)
  const canAskKeys = useAskKeysCap() // atalhos do cartão do Claude (RegisterHotKey; só no Windows; chave ausente = não)
  const appsOn = useModule('apps') // sem o módulo Apps: a Win, Win+S e Win+B são do Windows
  const setKey = (patch: Partial<WinKeySettings>) => onChange({ ...settings, winKey: { ...winKey, ...patch } })

  // Estado em palavras: o host só liga a captura quando dá (jogo, tela cheia e anti-cheat pausam; sem a interface, a Win volta ao Windows)
  let status = 'Desligada: a Win abre o Iniciar do Windows'
  let tone = 'text-white/45'
  if (winKey.enabled) {
    if (info.state === 'on') {
      status = 'Ativa'
      tone = 'text-emerald-300'
    } else if (info.state === 'paused') {
      status = 'Pausada: ' + PAUSE_REASON[info.reason ?? 'noUi']
      tone = 'text-amber-300'
    } else if (info.state === 'error') {
      status = 'Sem resposta da interface: Win abre o Iniciar do Windows'
      tone = 'text-rose-300'
    } else {
      status = 'Ligando…'
    }
  }

  return (
    <div className={`grid min-h-0 flex-1 gap-3 ${canWin ? 'grid-cols-[1fr_1.15fr]' : 'grid-cols-1'}`}>
      {canWin && (
        <section aria-label="Tecla Win" className="card flex min-h-0 min-w-0 flex-col gap-2 py-2.5">
          <div className="flex flex-col gap-2 px-1.5">
            <div className="flex items-center gap-2">
              <span className={`grid size-[26px] shrink-0 place-items-center rounded-full ${winKey.enabled ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.07] text-white/60'}`}>
                <Keyboard size={15} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold text-white/90">Tecla Win abre o notch</p>
                <p data-setting="keys.state" className={`text-[10.5px] leading-snug ${tone}`}>
                  {status}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={winKey.enabled}
              data-setting="keys.enabled"
              onClick={() => setKey({ enabled: !winKey.enabled })}
              className={`flex h-9 w-full items-center justify-between rounded-full px-4 text-[12.5px] font-semibold transition active:scale-[0.98] ${
                winKey.enabled ? 'bg-emerald-400/20 text-emerald-200 hover:bg-emerald-400/30' : 'bg-white/[0.09] text-white/90 hover:bg-white/[0.16]'
              }`}
            >
              {winKey.enabled ? 'Ligada' : 'Desligada'}
              <Switch on={winKey.enabled} />
            </button>
          </div>
          <div>
            {canTasks && (
              <OptionRow
                compact
                icon={<PanelsTopLeft size={15} />}
                label="Win+Tab → visão de tarefas"
                detail="Grade das janelas abertas, com busca. Com jogo, tela cheia ou anti-cheat, é a do Windows."
                settingId="keys.tasks"
                on={winKey.tasks}
                disabled={false}
                onToggle={() => setKey({ tasks: !winKey.tasks })}
              />
            )}
            {canTasks && (
              <OptionRow
                compact
                icon={<GalleryHorizontal size={15} />}
                label="Alt+Tab → faixa de janelas"
                detail="Segure o Alt e ande com Tab; soltar traz a janela. Vale sem a tecla Win. Com jogo, tela cheia ou anti-cheat, é o do Windows."
                settingId="keys.altTab"
                on={winKey.altTab}
                disabled={false}
                onToggle={() => setKey({ altTab: !winKey.altTab })}
              />
            )}
            {canDock && (
              <OptionRow
                compact
                icon={<Hash size={15} />}
                label="Win+1…9 → dock"
                detail="No Modo Dock, abre o app N da barra, na ordem em que aparece."
                settingId="keys.digits"
                on={winKey.digits}
                disabled={false}
                onToggle={() => setKey({ digits: !winKey.digits })}
              />
            )}
            <OptionRow
              compact
              icon={<Shield size={15} />}
              label="Pausar com anti-cheat"
              detail="Com FACEIT ou Gamers Club aberto, a Win volta ao Windows."
              settingId="keys.anticheat"
              on={winKey.pauseAnticheat}
              disabled={false}
              onToggle={() => setKey({ pauseAnticheat: !winKey.pauseAnticheat })}
            />
          </div>
          <p className="mt-auto px-1.5 text-[11px] leading-snug text-white/50">
            {appsOn
              ? 'Win+L, Win+D, Win+E e os outros seguem do Windows. Ctrl+Esc: Iniciar do Windows.'
              : 'Módulo Apps desligado: a Win, Win+S e Win+B abrem o Windows; Win+N e Win+A seguem no notch.'}
          </p>
        </section>
      )}

      <section aria-label="Teclas do notch" className="card flex min-h-0 min-w-0 flex-col justify-between py-2.5">
        {canWin && appsOn && (
          <DescribedOption icon={<AppWindow size={15} />} label="Win+S → Apps" detail="Busca de apps; a Win sozinha também." settingId="keys.search" on={winKey.search} onToggle={() => setKey({ search: !winKey.search })} />
        )}
        {canWin && (
          <DescribedOption icon={<Bell size={15} />} label="Win+N → Avisos" detail="Abre os avisos do notch." settingId="keys.notices" on={winKey.notices} onToggle={() => setKey({ notices: !winKey.notices })} />
        )}
        {canWin && (
          <DescribedOption icon={<SlidersHorizontal size={15} />} label="Win+A → aba Controle" detail="Controles: som, brilho e rede." settingId="keys.quick" on={winKey.quick} onToggle={() => setKey({ quick: !winKey.quick })} />
        )}
        {canWin && appsOn && canTray && (
          <DescribedOption icon={<Layers size={15} />} label="Win+B → Bandeja" detail="Abre os ícones da bandeja." settingId="keys.tray" on={winKey.tray} onToggle={() => setKey({ tray: !winKey.tray })} />
        )}
        {canKeyOsd && (
          <DescribedOption
            icon={<Volume2 size={15} />}
            label="Teclas de volume"
            detail="Barra do notch no lugar do aviso do Windows; em jogo, volta ao Windows."
            settingId="keys.volume"
            on={settings.keyOsd}
            onToggle={() => onChange({ ...settings, keyOsd: !settings.keyOsd })}
          />
        )}
        {canMicKey && <MicKeyRow hotkey={settings.mic.hotkey} onPick={(hotkey) => onChange({ ...settings, mic: { hotkey } })} />}
        {canAskKeys && <AskKeysRow on={settings.askKeys} onToggle={() => onChange({ ...settings, askKeys: !settings.askKeys })} />}
      </section>
    </div>
  )
}

const MIC_TONE = { ok: 'text-emerald-300', warn: 'text-amber-300', bad: 'text-rose-300', off: 'text-white/45' } as const

// Mudo do microfone: a combinação que liga e desliga o microfone do Windows inteiro. A linha é uma só (cabe no cartão sem rolar); o estado em palavras e o lembrete do Teams
// (que tem o mudo próprio) ficam na dica da linha, e o texto só aparece embaixo quando há o que resolver (conflito ou pausa)
function MicKeyRow({ hotkey, onPick }: { hotkey: MicHotkey; onPick: (hotkey: MicHotkey) => void }) {
  const info = useMicKey()
  const status = micKeyStatus(hotkey, info.state, info.reason)
  const needsAttention = status.tone === 'bad' || status.tone === 'warn'
  return (
    <div data-setting="keys.mic" title={`Mudo do microfone: ${status.text}. O Teams tem o mudo dele: os dois precisam estar ligados para te ouvirem.`} className="flex flex-col gap-1 px-1.5">
      <div className="flex items-center gap-2.5">
        <span className="grid size-[22px] shrink-0 place-items-center text-white/55">
          <Mic size={15} />
        </span>
        <span className="shrink-0 truncate text-[12.5px] font-medium text-white/90">Mudo</span>
        <div className="flex min-w-0 flex-1 justify-end">
          <Segmented fit options={MIC_HOTKEY_OPTIONS} value={hotkey} onChange={onPick} />
        </div>
      </div>
      <p data-mic-key-state={info.state} className={`pl-[32px] text-[11px] leading-snug ${MIC_TONE[status.tone]} ${needsAttention ? '' : 'sr-only'}`}>
        {status.text}
      </p>
    </div>
  )
}

// Atalhos do cartão do Claude (permissão e pergunta): ligados por padrão. Só valem com o cartão na tela; um conflito (outro programa usa a combinação) ou uma pausa aparece no lugar da explicação
function AskKeysRow({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const info = useAskKeysState()
  const status = askKeysStatus(on, info)
  const attention = on && (status.tone === 'bad' || status.tone === 'warn')
  return (
    <div data-ask-keys-state={on ? info.state : 'off'} className={attention ? (status.tone === 'bad' ? '[&_p]:text-rose-300' : '[&_p]:text-amber-300') : undefined}>
      <DescribedOption
        icon={<ShieldCheck size={15} />}
        label="Atalhos do pedido do Claude"
        detail={attention ? status.text : 'Ctrl+Alt+Enter permite, Ctrl+Alt+Backspace nega. Pergunta: Ctrl+Alt da esquerda + número.'}
        settingId="keys.askKeys"
        on={on}
        onToggle={onToggle}
      />
    </div>
  )
}
