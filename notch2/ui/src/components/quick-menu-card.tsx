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
  /** abre o menu "Desligar e mais" no lugar dele (centrado: o menu rápido não tem um botão de onde sair) */
  onPower: () => void
  moved: boolean
  docked: boolean
  /** em "Os dois": a janela em que o menu abriu (ausente nos outros modos) */
  layoutAt?: 'notch' | 'dock'
  canLayout: boolean
  screens: ReturnType<typeof useScreens>
}

// Menu do botão direito no cartão do notch: liga cada item do QuickMenu à ação (todo item que age fecha o menu)
export function QuickMenuCard({ game, focusRunning, settings, saveSettings, startFocus, stopFocus, onClose, onPower, moved, docked, layoutAt, canLayout, screens }: Props) {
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
      onCenter={
        moved
          ? () => {
              onClose()
              send({ type: 'resetPlace' })
            }
          : undefined
      }
      docked={docked}
      layoutAt={layoutAt}
      onLayout={
        canLayout
          ? () => {
              // Troca o modo: o host muda a janela de lugar e aplica a barra do Windows que o modo novo lembra
              onClose()
              saveSettings({ ...settings, layout: layoutAt ?? (docked ? 'notch' : 'dock') })
            }
          : undefined
      }
      thin={settings.thin}
      onThin={() => {
        // Liga e desliga o Modo fino (só manual): o menu fecha e o notch vira linha, ou volta ao que era
        onClose()
        saveSettings({ ...settings, thin: !settings.thin })
      }}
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
      onPower={onPower}
    />
  )
}
