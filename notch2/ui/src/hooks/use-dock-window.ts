import { useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { registerSurfaceDoc } from '../lib/surface-docs'

// Modo "Os dois": a segunda janela (a do dock) é aberta pela própria página com window.open('', 'notch-dock', 'popup'); o host entrega a ela um
// WebView2 próprio (NewWindowRequested). A janela é uma só React: o dock é um portal para o documento dela, com o mesmo estado e o mesmo canal.
// Nome fixo e endereço vazio: com 'about:blank' a página recarregada não reencontraria a janela.

export const DOCK_WINDOW_NAME = 'notch-dock'
/** Espera máxima pelas folhas de estilo copiadas para a janela nova (o host só esconde a barra do Windows depois do dockWindowOpened) */
const STYLE_WAIT_MS = 3000

export interface DockWindow {
  win: Window
  doc: Document
  /** elemento (`#root`) onde o portal desenha */
  root: HTMLElement
}

// Copia os atributos de <html> (classe, estilo, data-motion...) e deixa a cópia seguindo a original
function mirrorRootAttributes(from: HTMLElement, to: HTMLElement): () => void {
  const copy = () => {
    for (const attr of [...to.attributes]) if (!from.hasAttribute(attr.name)) to.removeAttribute(attr.name)
    for (const attr of [...from.attributes]) to.setAttribute(attr.name, attr.value)
  }
  copy()
  const observer = new MutationObserver(copy)
  observer.observe(from, { attributes: true })
  return () => observer.disconnect()
}

/** Prepara a janela do dock: documento limpo, as mesmas folhas de estilo da página e um #root. Devolve também a promessa das folhas carregadas */
export function prepareDockDocument(win: Window): { handle: DockWindow; styles: Promise<void>; stopMirror: () => void } | null {
  try {
    const doc = win.document
    try {
      doc.open()
      doc.write('<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"></head><body></body></html>')
      doc.close()
    } catch {
      doc.head.replaceChildren()
      doc.body.replaceChildren()
    }
    const loads: Promise<void>[] = []
    for (const node of document.head.querySelectorAll('link[rel="stylesheet"], style')) {
      if (node instanceof HTMLLinkElement) {
        const link = doc.createElement('link')
        link.rel = 'stylesheet'
        loads.push(new Promise<void>((resolve) => { link.onload = () => resolve(); link.onerror = () => resolve() }))
        link.href = node.href // endereço absoluto: a janela em branco não tem a base da página
        doc.head.appendChild(link)
      } else {
        const style = doc.createElement('style')
        style.textContent = node.textContent
        doc.head.appendChild(style)
      }
    }
    const stopMirror = mirrorRootAttributes(document.documentElement, doc.documentElement)
    doc.body.className = document.body.className
    const root = doc.createElement('div')
    root.id = 'root'
    doc.body.appendChild(root)
    const styles = Promise.race([Promise.all(loads).then(() => undefined), new Promise<void>((resolve) => window.setTimeout(resolve, STYLE_WAIT_MS))])
    return { handle: { win, doc, root }, styles, stopMirror }
  } catch {
    return null
  }
}

function openDockDocument(): ReturnType<typeof prepareDockDocument> {
  try {
    const win = window.open('', DOCK_WINDOW_NAME, 'popup')
    return win ? prepareDockDocument(win) : null
  } catch {
    return null
  }
}

/**
 * Abre a janela do dock quando o host pede (`dockWindow ready`) e o modo "Os dois" está ligado; devolve null enquanto não há janela.
 * Responde `dockWindowOpened { ok }`: sem ok o host não esconde a barra do Windows (e volta para o Notch depois de 5 s)
 */
export function useDockWindow(enabled: boolean): DockWindow | null {
  const [hostReady, setHostReady] = useState(false) // o host criou a janela e espera a página abri-la (vale também se chegou antes do ajuste "Os dois")
  const [handle, setHandle] = useState<DockWindow | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'dockWindow') setHostReady(message.state === 'ready')
      }),
    [],
  )

  useEffect(() => {
    if (!enabled || !hostReady) return
    let alive = true
    const prepared = openDockDocument()
    if (!prepared) {
      send({ type: 'dockWindowOpened', ok: false })
      return
    }
    const stopMirror = prepared.stopMirror
    void prepared.styles.then(() => {
      if (alive) setHandle(prepared.handle)
    })
    return () => {
      alive = false
      stopMirror()
      setHandle(null)
    }
  }, [enabled, hostReady])

  // O documento da janela entra no registro (foco, campos, eventos) enquanto ela existe; o aviso sai depois do primeiro desenho do portal
  useEffect(() => {
    if (!handle) return
    const unregister = registerSurfaceDoc(handle.doc)
    send({ type: 'dockWindowOpened', ok: true })
    return unregister
  }, [handle])

  return enabled ? handle : null
}
