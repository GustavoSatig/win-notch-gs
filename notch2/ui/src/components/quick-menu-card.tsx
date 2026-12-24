import { QuickMenu } from './quick-menu'
import { send } from '../lib/bridge'
import { screenMenuLabel, screenMenuTitle } from '../lib/screens'
import type { NotchSettings } from '../lib/settings'
import type { useScreens } from '../hooks/use-screens'
import { useQuietState } from '../hooks/use-quiet'
import { useFocusState } from '../hooks/use-focus'
import { startFocus, stopFocus } from '../lib/focus-store'
import { QUIET_HOUR_MS } from '../lib/quiet'
import { startManual, stopManual } from '../lib/quiet-store'

interface Props {
  game: boolean
  settings: NotchSettings
  saveSettings: (next: NotchSettings) => void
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
export function QuickMenuCard({ game, settings, saveSettings, onClose, onPower, moved, docked, layoutAt, canLayout, screens }: Props) {
  const manual = useQuietState().reasons.includes('manual')
  const focus = useFocusState()
  return (
    <QuickMenu
      game={game}
      focusPhase={focus?.phase ?? null}
      focusMinutes={settings.focusMinutes}
      onFocus={() => {
        onClose()
        if (focus) stopFocus()
        else startFocus(settings.focusMinutes, settings.focusBreak)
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
      silent={manual}
      onSilence={() => {
        // 1 clique = 1 hora; de novo desliga (o menu fecha, como em todo item que age)
        onClose()
        if (manual) stopManual()
        else startManual(QUIET_HOUR_MS / 60_000)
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
