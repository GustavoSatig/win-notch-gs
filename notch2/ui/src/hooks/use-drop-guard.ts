import { useEffect } from 'react'

// Arquivo solto na janela do notch: sem isto o WebView2 navega para o arquivo e a interface some.
// dragover e drop são cancelados na janela toda; o cursor mostra "não pode soltar" (soltar aqui nunca faz nada)
export function useDropGuard() {
  useEffect(() => {
    const over = (event: DragEvent) => {
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
    }
    const drop = (event: DragEvent) => event.preventDefault()
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [])
}
