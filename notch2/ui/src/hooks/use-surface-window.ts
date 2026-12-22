import { createContext, useContext, useEffect, useState } from 'react'

// A janela em que o componente está desenhado: a principal ou, no modo "Os dois", a janela do dock (portal em outro documento).
// Quem mede a janela (largura, altura) lê daqui, nunca de `window` direto: o `window` do módulo é sempre o da página principal
export const SurfaceWindowContext = createContext<Window | null>(null)

export function useSurfaceWindow(): Window {
  return useContext(SurfaceWindowContext) ?? window
}

/** Tamanho da janela em que o componente está, refeito quando ela muda de tamanho (P/M/G, outra tela) */
export function useSurfaceView(): { w: number; h: number } {
  const win = useSurfaceWindow()
  const [size, setSize] = useState(() => ({ w: win.innerWidth, h: win.innerHeight }))
  useEffect(() => {
    const onResize = () => setSize((prev) => (prev.w === win.innerWidth && prev.h === win.innerHeight ? prev : { w: win.innerWidth, h: win.innerHeight }))
    onResize()
    win.addEventListener('resize', onResize)
    return () => win.removeEventListener('resize', onResize)
  }, [win])
  return size
}
