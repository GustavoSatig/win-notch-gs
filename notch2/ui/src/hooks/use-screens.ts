import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { DEFAULT_SCREENS, type ScreensState } from '../lib/screens'

// Telas conectadas (o host manda ao iniciar e quando a tela do notch muda); moveNext = vai para a próxima
export function useScreens() {
  const [state, setState] = useState<ScreensState>(DEFAULT_SCREENS)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'screens') setState({ screens: message.screens ?? [], next: message.next ?? null })
      }),
    [],
  )
  const moveNext = useCallback(() => send({ type: 'screenMove', key: state.next ?? undefined }), [state.next])
  return { ...state, multiple: state.screens.length > 1, moveNext }
}
