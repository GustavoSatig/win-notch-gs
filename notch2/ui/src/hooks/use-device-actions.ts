import { useMemo } from 'react'
import type { DeviceActions } from '../components/device-panel'
import type { useDevice } from './use-device'
import { send } from '../lib/bridge'

// Ações da aba Note (brilho, som, rádios, energia, atalhos do Windows); patch atualiza na hora o que o host só confirma depois
export function useDeviceActions(patch: ReturnType<typeof useDevice>['patch']) {
  return useMemo<DeviceActions>(
    () => ({
      brightness: (value) => send({ type: 'brightness', value }),
      volume: (value) => send({ type: 'volume', value }),
      mute: (on) => {
        patch({ muted: on })
        send({ type: 'mute', on })
      },
      radio: (kind, on) => {
        send({ type: 'radio', kind, on })
      },
      gameMode: (on) => send({ type: 'gameMode', on }),
      avell: (mode) => send({ type: 'avell', mode }),
      powerMode: (mode) => {
        patch({ powerMode: mode })
        send({ type: 'powerMode', mode })
      },
      launch: (target) => send({ type: 'launch', target }),
      keyboardLayout: (id) => {
        patch((c) => ({ keyboard: c.keyboard ? { ...c.keyboard, current: id } : null }))
        send({ type: 'kbLayout', id })
      },
    }),
    [patch],
  )
}
