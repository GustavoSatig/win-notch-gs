import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { SurfaceWindowContext } from '../hooks/use-surface-window'
import type { DockWindow } from '../hooks/use-dock-window'

// Desenha os filhos na janela do dock ("Os dois"): um portal para o #root do documento dela. É a mesma árvore React (mesmo estado, mesmo canal
// com o host); só o DOM fica em outra janela, e quem mede a janela lê dela pelo contexto (use-surface-window.ts)
export function DockSurface({ win, children }: { win: DockWindow; children: ReactNode }) {
  return createPortal(<SurfaceWindowContext.Provider value={win.win}>{children}</SurfaceWindowContext.Provider>, win.root)
}
