import { useMemo } from 'react'
import { can, canHibernate, type Capabilities } from '../lib/capabilities'
import type { ActiveModules } from '../lib/modules'
import { commandProfile, type LauncherCommandId, type LauncherContext } from '../lib/launcher'
import type { LayoutMode, NotchSettings } from '../lib/settings'
import type { PanelTarget } from '../lib/shell'
import { send } from '../lib/bridge'
import { toggleMic, useMic } from './use-mic'
import { applyProfile, useProfiles } from './use-profiles'
import { useQuietState } from './use-quiet'
import { useFocusState } from './use-focus'
import { QUIET_HOUR_MS } from '../lib/quiet'
import { startManual, stopManual } from '../lib/quiet-store'
import type { DeviceActions } from '../components/device-panel'
import type { useDevice } from './use-device'

interface Params {
  capabilities: Capabilities
  active: ActiveModules
  game: boolean
  /** modo em uso agora (o comando de layout leva aos outros) */
  layout: LayoutMode
  controls: ReturnType<typeof useDevice>['controls']
  settings: NotchSettings
  saveSettings: (next: NotchSettings) => void
  deviceActions: DeviceActions
  openPart: (target: PanelTarget) => void
  closePanel: () => void
}

// Launcher da aba Apps (> comando): o que decide quais comandos existem agora e o que cada um faz.
// Só usa o que já existe (botões da aba Note, menu rápido, partes do notch): nenhuma mensagem nova ao host
export function useLauncherCommands({ capabilities, active, game, layout, controls, settings, saveSettings, deviceActions, openPart, closePanel }: Params) {
  const mic = useMic() // o rótulo do comando do microfone segue o mudo de agora
  const manualQuiet = useQuietState().reasons.includes('manual') // "Desligar o silêncio" só existe com o silêncio manual ligado
  const { profiles } = useProfiles()
  const focusRunning = useFocusState() !== null
  const { focusMinutes, focusBreak } = settings
  const launcherContext = useMemo<LauncherContext>(
    () => ({ caps: capabilities, modules: active, game, layout, powerAvailable: controls?.powerMode != null, muted: Boolean(controls?.muted), micMuted: mic.muted === true, manualQuiet, focus: { minutes: focusMinutes, breakMinutes: focusBreak, running: focusRunning }, hibernate: canHibernate(capabilities), countdown: can(capabilities, 'powerCountdown'), profiles }),
    [capabilities, active, game, layout, controls?.powerMode, controls?.muted, mic.muted, manualQuiet, focusMinutes, focusBreak, focusRunning, profiles],
  )
  const runLauncherCommand = (id: LauncherCommandId) => {
    // Abrem outra parte do notch: o openPart troca a aba e o painel continua aberto
    switch (id) {
      case 'printer.open':
        return openPart('printer')
      case 'queue.open':
        return openPart('queue')
      case 'agents.open':
        return openPart('agents')
      case 'calendar.open':
        return openPart('calendar')
      case 'notes.open':
        return openPart('notes')
      case 'tasks.open':
        return openPart('tasks')
      case 'notices.open':
        return openPart('notices')
      case 'settings.open':
        return openPart({ settings: 'general' })
      case 'profiles.open':
        return openPart({ settings: 'profiles' })
    }
    // O resto age e fecha o painel (o painel aberto pelo teclado devolve o foco ao app de antes)
    closePanel()
    const profile = commandProfile(id)
    if (profile) return applyProfile(profile)
    switch (id) {
      case 'game.toggle':
        return send({ type: 'gameMode', on: !game })
      case 'layout.dock':
        return saveSettings({ ...settings, layout: 'dock' }) // o host muda a janela de lugar (igual ao "Virar dock/notch" do menu)
      case 'layout.notch':
        return saveSettings({ ...settings, layout: 'notch' })
      case 'layout.both':
        return saveSettings({ ...settings, layout: 'both' })
      case 'notch.reopen':
        return send({ type: 'maintenance', action: 'restart' })
      case 'power.efficiency':
        return deviceActions.powerMode('efficiency')
      case 'power.balanced':
        return deviceActions.powerMode('balanced')
      case 'power.performance':
        return deviceActions.powerMode('performance')
      case 'avell.office':
        return deviceActions.avell('Office')
      case 'avell.balance':
        return deviceActions.avell('Balance')
      case 'avell.turbo':
        return deviceActions.avell('Turbo')
      case 'windows.lock':
        return deviceActions.launch('lock')
      case 'windows.taskmgr':
        return deviceActions.launch('taskmgr')
      case 'windows.snip':
        return deviceActions.launch('snip')
      case 'windows.settings':
        return deviceActions.launch('settings')
      case 'quiet.hour':
        return startManual(QUIET_HOUR_MS / 60_000)
      case 'quiet.hold':
        return startManual(null)
      case 'quiet.off':
        return stopManual()
      case 'sound.mute':
        return deviceActions.mute(!controls?.muted)
      case 'mic.mute':
        return toggleMic()
      // Energia (só com ">"): Suspender e Hibernar na hora; os outros três pedem a contagem de 10 s ao host (cartão com Agora e Cancelar)
      case 'system.sleep':
        return deviceActions.launch('sleep')
      case 'system.hibernate':
        return deviceActions.launch('hibernate')
      case 'system.restart':
        return send({ type: 'powerAsk', action: 'restart' })
      case 'system.shutdown':
        return send({ type: 'powerAsk', action: 'shutdown' })
      case 'system.signout':
        return send({ type: 'powerAsk', action: 'signout' })
      case 'notch.quit':
        return send({ type: 'quit' })
    }
  }
  return { launcherContext, runLauncherCommand }
}
