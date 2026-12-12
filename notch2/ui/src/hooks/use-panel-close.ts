import { useEffect, type RefObject } from 'react'
import { onHostMessage } from '../lib/bridge'

const BLUR_CLOSE_MS = 200 // painel aberto pelo teclado: tempo sem foco até fechar

// Quando o painel (ou um menu) fecha sem o mouse sair: Esc, troca de modo (Notch <-> Dock) e perda de foco do painel aberto pelo teclado.
// heldOpen = painel aberto pelo teclado (tecla Win)
export function usePanelClose(closePanel: () => void, heldOpen: RefObject<boolean>) {
  // Esc recolhe o notch (e fecha o menu)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      closePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closePanel])

  // Trocou de modo (Notch <-> Dock) com o painel ou um menu aberto: fecha na hora (a primeira posição que chega não conta)
  useEffect(() => {
    let last: string | undefined
    return onHostMessage((message) => {
      if (message.type !== 'placement') return
      const layout = message.layout === 'dock' ? 'dock' : 'notch'
      if (last !== undefined && layout !== last) closePanel()
      last = layout
    })
  }, [closePanel])

  // Painel aberto pelo teclado: a janela perdeu o foco (clicou em outro app, Alt+Tab) e não voltou em 200 ms: fecha
  useEffect(() => {
    let timer: number | undefined
    const onBlur = () => {
      if (!heldOpen.current) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (heldOpen.current && !document.hasFocus()) closePanel()
      }, BLUR_CLOSE_MS)
    }
    const onFocus = () => window.clearTimeout(timer)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
    }
  }, [closePanel, heldOpen])
}
