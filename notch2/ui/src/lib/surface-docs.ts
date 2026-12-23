// Os documentos (janelas) em que a interface desenha: a página principal e, no modo "Os dois", a janela do dock.
// A página é uma só (um React, um estado), mas os elementos da janela do dock são de OUTRO documento: `instanceof HTMLElement` dá false
// para eles. Sem React aqui: o registro serve a hooks e a funções soltas

/** É um elemento DOM (de qualquer janela)? Usa nodeType, não instanceof */
export function isElement(value: unknown): value is HTMLElement {
  return typeof value === 'object' && value !== null && (value as { nodeType?: number }).nodeType === 1
}

const docs = new Set<Document>()
const subscribers = new Set<(doc: Document, added: boolean) => void>()
if (typeof document !== 'undefined') docs.add(document)

/** Registra o documento de uma janela (o da principal já está); devolve a função que o tira */
export function registerSurfaceDoc(doc: Document): () => void {
  if (docs.has(doc)) return () => {}
  docs.add(doc)
  subscribers.forEach((notify) => notify(doc, true))
  return () => {
    if (!docs.delete(doc)) return
    subscribers.forEach((notify) => notify(doc, false))
  }
}

export function surfaceDocs(): Document[] {
  return [...docs]
}

/** Alguma das janelas da interface tem o foco? */
export function anyFocus(): boolean {
  return [...docs].some((doc) => safe(() => doc.hasFocus(), false))
}

/** Elemento em foco na janela que tem o foco (ou null) */
export function activeElementAny(): Element | null {
  for (const doc of docs) if (safe(() => doc.hasFocus(), false) && doc.activeElement) return doc.activeElement
  return null
}

/** Primeiro elemento que casa com o seletor em qualquer das janelas (a página principal primeiro) */
export function queryAnyDoc<T extends Element = HTMLElement>(selector: string): T | null {
  for (const doc of docs) {
    const found = safe(() => doc.querySelector<T>(selector), null)
    if (found) return found
  }
  return null
}

/** Escuta um evento no window de cada documento registrado, inclusive os que entram depois; devolve a função que desliga tudo */
export function onSurfaceEvent<K extends keyof WindowEventMap>(type: K, handler: (event: WindowEventMap[K]) => void, options?: boolean | AddEventListenerOptions): () => void {
  const attached = new Map<Document, Window>()
  const attach = (doc: Document) => {
    const win = doc.defaultView
    if (!win || attached.has(doc)) return
    win.addEventListener(type, handler as EventListener, options)
    attached.set(doc, win)
  }
  const detach = (doc: Document) => {
    const win = attached.get(doc)
    if (!win) return
    safe(() => win.removeEventListener(type, handler as EventListener, options), undefined)
    attached.delete(doc)
  }
  const notify = (doc: Document, added: boolean) => (added ? attach(doc) : detach(doc))
  docs.forEach(attach)
  subscribers.add(notify)
  return () => {
    subscribers.delete(notify)
    ;[...attached.keys()].forEach(detach)
  }
}

// Janela fechada/destruída pelo host: acessar o documento pode lançar
function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch {
    return fallback
  }
}
