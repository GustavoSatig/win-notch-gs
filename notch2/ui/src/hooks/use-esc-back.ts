import { useEffect } from 'react'
import { isEditableTarget } from '../lib/central'

// Esc numa tela de detalhe (Rede, Som, Bluetooth...) volta para a principal em vez de fechar o notch inteiro; o 2º Esc fecha.
// Com um campo de texto em foco o campo cuida (ex.: senha do Wi-Fi). Captura + stopImmediatePropagation, como o PanelSheet:
// o Esc que fecha o notch (use-panel-close) é um ouvinte comum e não chega a rodar
export function useEscBack(active: boolean, onBack: () => void) {
  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (isEditableTarget(document.activeElement)) return
      // folha aberta (PanelSheet): ela fecha primeiro e o próximo Esc volta a tela (os dois ouvintes são de captura: sem isto vale o mais antigo)
      if (document.querySelector('[data-panel-sheet]')) return
      event.stopImmediatePropagation()
      onBack()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [active, onBack])
}
