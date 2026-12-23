import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { send } from '../lib/bridge'

// A janela em que o componente está desenhado: a principal ou, no modo "Os dois", a janela do dock (portal em outro documento).
// Quem mede a janela (largura, altura) lê daqui, nunca de `window` direto: o `window` do módulo é sempre o da página principal
export const SurfaceWindowContext = createContext<Window | null>(null)

export function useSurfaceWindow(): Window {
  return useContext(SurfaceWindowContext) ?? window
}

/** Em qual janela o componente está desenhado: 'dock' = a segunda janela de "Os dois"; 'notch' = a principal (única nos outros modos) */
export function useSurfaceId(): 'notch' | 'dock' {
  return useSurfaceWindow() === window ? 'notch' : 'dock'
}

/** Liga ou desliga o teclado do host na janela em que o componente está (a do dock, em "Os dois": só ela perde o NOACTIVATE) */
export function useKeyboardSender(): (on: boolean) => void {
  const id = useSurfaceId()
  return useCallback((on: boolean) => send({ type: 'keyboard', on, ...(id === 'dock' ? { surface: 'dock' as const } : null) }), [id])
}

/** Tamanho da janela em que o componente está, refeito quando ela muda de tamanho (P/M/G, outra tela) */
export function useSurfaceView(): { w: number; h: number } {
  return useWindowView(useSurfaceWindow())
}

/** Tamanho de uma janela, refeito quando ela muda de tamanho */
export function useWindowView(win: Window): { w: number; h: number } {
  const [size, setSize] = useState(() => ({ w: win.innerWidth, h: win.innerHeight }))
  useEffect(() => {
    const onResize = () => setSize((prev) => (prev.w === win.innerWidth && prev.h === win.innerHeight ? prev : { w: win.innerWidth, h: win.innerHeight }))
    onResize()
    win.addEventListener('resize', onResize)
    return () => win.removeEventListener('resize', onResize)
  }, [win])
  return size
}
