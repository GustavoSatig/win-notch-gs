// Registro do service worker do note do painel (escopo da raiz) e troca de versão. A PWA abre da cópia guardada no celular quando o note de
// origem está desligado (phone-public/sw.js); build nova no note = sw.js com outro hash = o navegador instala o novo, que assume na hora
// (skipWaiting) e, quando o app já estava sob o service worker velho, a página recarrega UMA vez para usar a cópia nova.
// Lógica com tudo injetado (testada em tools/testes/celular-offline.test.mjs).

/** O que a troca de versão usa do navegador (os testes passam falsos) */
export interface UpdateEnv {
  sw: Pick<ServiceWorkerContainer, 'addEventListener' | 'controller'>
  doc: Pick<Document, 'addEventListener' | 'visibilityState'>
  reload: () => void
}

/**
 * Recarrega a página uma vez quando outro service worker assume o controle. Não recarrega na 1ª instalação (não havia controlador: a página
 * já é a certa) nem com a tela à vista (quem está pareando ou respondendo um pedido perderia o que digitou): espera a tela ir para o segundo plano.
 * Devolve quem cancela a escuta.
 */
export function reloadOnUpdate({ sw, doc, reload }: UpdateEnv): () => void {
  const hadController = sw.controller !== null
  let pending = false
  let done = false
  const go = () => {
    if (done) return
    done = true
    reload()
  }
  const onChange = () => {
    if (!hadController || done) return
    if (doc.visibilityState === 'hidden') go()
    else pending = true
  }
  const onVisibility = () => {
    if (pending && doc.visibilityState === 'hidden') go()
  }
  sw.addEventListener('controllerchange', onChange)
  doc.addEventListener('visibilitychange', onVisibility)
  return () => {
    done = true
  }
}

/** O service worker de cada note fora do painel (escopo ./n/<id>/, só do aviso) não recebe o `update()` da raiz: pede um a um, sem esperar nem falhar por isso */
const NOTE_SCOPE_RE = /\/n\/[a-z0-9]{6,16}\/$/
export function updateNoteWorkers(nav: Pick<Navigator, 'serviceWorker'>, root: Pick<ServiceWorkerRegistration, 'scope'>): void {
  const container = nav.serviceWorker as Partial<ServiceWorkerContainer>
  if (typeof container.getRegistrations !== 'function') return
  container
    .getRegistrations()
    .then((all) => {
      for (const reg of all) {
        try {
          const scope = new URL(reg.scope)
          if (scope.origin === new URL(root.scope).origin && NOTE_SCOPE_RE.test(scope.pathname)) reg.update().catch(() => {})
        } catch {
          // escopo estranho: ignora
        }
      }
    })
    .catch(() => {})
}

/** Registra `./sw.js` e confere se há versão nova toda vez que a tela volta (o app instalado pode ficar dias aberto). Sem service worker: nada */
export function registerShell(nav: Navigator = navigator, doc: Document = document, reload: () => void = () => window.location.reload()): void {
  if (!('serviceWorker' in nav)) return
  reloadOnUpdate({ sw: nav.serviceWorker, doc, reload })
  nav.serviceWorker
    .register('./sw.js')
    .then((registration) => {
      doc.addEventListener('visibilitychange', () => {
        if (doc.visibilityState === 'visible') {
          registration.update().catch(() => {})
          updateNoteWorkers(nav, registration)
        }
      })
    })
    .catch(() => {})
}
