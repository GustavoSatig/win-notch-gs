import { useCallback, useEffect, useState, type RefObject } from 'react'

// Tela cheia deitada do visualizador da tela do PC: põe o elemento em tela cheia (API do navegador) e trava o celular na horizontal para o quadro do PC
// ocupar o aparelho todo. O pedido tem de vir de um toque. Sem a API (iPhone só faz tela cheia de vídeo) o botão nem aparece. Se o navegador não deixar
// travar a orientação, a tela cheia vale igual e o celular gira na mão. Ao sair, por qualquer caminho, destrava.

interface OrientationApi {
  lock?: (orientation: 'landscape') => Promise<void>
  unlock?: () => void
}

const orientation = (): OrientationApi | undefined => (typeof screen === 'undefined' ? undefined : (screen.orientation as unknown as OrientationApi | undefined))

/** O navegador deixa pôr um elemento em tela cheia (Chrome no Android sim) */
export function canImmersive(): boolean {
  return typeof document !== 'undefined' && document.fullscreenEnabled === true
}

function unlockOrientation() {
  try {
    orientation()?.unlock?.()
  } catch {
    /* nada travado */
  }
}

/** `on` = o elemento está em tela cheia agora; `enter` (a partir de um toque) entra e deita; `leave` sai. Ao desmontar, sai sozinho */
export function useImmersive(rootRef: RefObject<HTMLElement | null>) {
  const [on, setOn] = useState(false)

  useEffect(() => {
    const el = rootRef.current
    const onChange = () => {
      const active = el !== null && document.fullscreenElement === el
      setOn(active)
      if (!active) unlockOrientation()
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (el !== null && document.fullscreenElement === el) void document.exitFullscreen().catch(() => {})
      unlockOrientation()
    }
  }, [rootRef])

  const enter = useCallback(async (): Promise<boolean> => {
    const el = rootRef.current
    if (!el || !canImmersive()) return false
    try {
      await el.requestFullscreen({ navigationUI: 'hide' })
    } catch {
      return false
    }
    try {
      await orientation()?.lock?.('landscape')
    } catch {
      /* o navegador não deixa travar: a tela cheia vale e o celular gira na mão */
    }
    return true
  }, [rootRef])

  const leave = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }, [])

  return { on, enter, leave }
}
