import { QuickMenu } from './quick-menu'
import { send } from '../lib/bridge'
import { screenMenuLabel, screenMenuTitle } from '../lib/screens'
import type { NotchSettings } from '../lib/settings'
import type { useScreens } from '../hooks/use-screens'

interface Props {
  game: boolean
  focusRunning: boolean
  settings: NotchSettings
  saveSettings: (next: NotchSettings) => void
  startFocus: (minutes: number) => void
  stopFocus: () => void
  /** fecha o menu rápido */
  onClose: () => void
  onNote: () => void
  onSettings: () => void
  moved: boolean
  docked: boolean
  canLayout: boolean
  taskmgrItem: boolean
  taskmgrCompact: boolean
  screens: ReturnType<typeof useScreens>
}

// Menu do botão direito no cartão do notch: liga cada item do QuickMenu à ação (todo item que age fecha o menu)
export function QuickMenuCard({ game, focusRunning, settings, saveSettings, startFocus, stopFocus, onClose, onNote, onSettings, moved, docked, canLayout, taskmgrItem, taskmgrCompact, screens }: Props) {
  return (
    <QuickMenu
      game={game}
      focusRunning={focusRunning}
      focusMinutes={settings.focusMinutes}
      onFocus={() => {
        onClose()
        if (focusRunning) stopFocus()
        else startFocus(settings.focusMinutes)
      }}
      onGame={() => {
        onClose()
        send({ type: 'gameMode', on: !game })
      }}
      onNote={onNote}
      onSettings={onSettings}
      onCenter={
        moved
          ? () => {
              onClose()
              send({ type: 'resetPlace' })
            }
          : undefined
      }
      docked={docked}
      onLayout={
        canLayout
          ? () => {
              // Troca o modo: o host muda a janela de lugar e aplica a barra do Windows que o modo novo lembra
              onClose()
              saveSettings({ ...settings, layout: docked ? 'notch' : 'dock' })
            }
          : undefined
      }
      taskmgrCompact={taskmgrCompact}
      thin={settings.thin}
      onThin={() => {
        // Liga e desliga o Modo fino (só manual): o menu fecha e o notch vira linha, ou volta ao que era
        onClose()
        saveSettings({ ...settings, thin: !settings.thin })
      }}
      onTaskmgr={
        taskmgrItem
          ? () => {
              onClose()
              send({ type: 'launch', target: 'taskmgr' })
            }
          : undefined
      }
      screen={
        screens.multiple
          ? {
              label: screenMenuLabel(screens),
              title: screenMenuTitle(screens),
              onClick: () => {
                onClose()
                screens.moveNext()
              },
            }
          : undefined
      }
      onQuit={() => send({ type: 'quit' })}
    />
  )
}
