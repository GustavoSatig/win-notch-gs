import type { HostMessage, UiMessage } from '../contracts/messages'

// Transporte da ponte: o canal por onde a interface troca mensagens JSON com o host.
// Hoje há o WebView2 (host PowerShell no Windows) e o Electron (host Linux, notch2/linux). O `none` cobre o navegador (npm run dev, preview headless sem host).
// O resto do código fala só com lib/bridge.ts (send e onHostMessage) e não sabe qual transporte está por baixo.
/** Opções de um envio. `confirm`: a pessoa confirmou na tela (ligar o Modo Jogo, esfriar a impressora); só o transporte `relay` (celular) leva isso ao PC, os outros ignoram */
export interface SendOptions {
  confirm?: boolean
}

export interface Transport {
  kind: 'webview2' | 'electron' | 'tauri' | 'relay' | 'none'
  /** interface -> host */
  send(message: UiMessage, options?: SendOptions): void
  /** host -> interface; devolve a função que cancela a assinatura */
  subscribe(listener: (message: HostMessage) => void): () => void
  /** interface -> host com arquivos soltos junto (só o WebView2: o host lê o caminho de cada arquivo; a interface nunca o vê) */
  sendFiles?(message: UiMessage, files: File[]): void
}

interface WebViewBridge {
  postMessage(message: unknown): void
  postMessageWithAdditionalObjects?(message: unknown, additionalObjects: ArrayLike<unknown>): void
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void
}

// WebView2: window.chrome.webview.postMessage(obj) para o host; o host responde com PostWebMessageAsJson (evento 'message', objeto em event.data)
function webview2(webview: WebViewBridge): Transport {
  const withFiles = webview.postMessageWithAdditionalObjects
  return {
    kind: 'webview2',
    send: (message) => webview.postMessage(message),
    // postMessageWithAdditionalObjects(obj, [File]): o host recebe os arquivos em AdditionalObjects (CoreWebView2File.Path)
    sendFiles: typeof withFiles === 'function' ? (message, files) => withFiles.call(webview, message, files) : undefined,
    subscribe: (listener) => {
      const handler = (event: MessageEvent) => listener(event.data as HostMessage)
      webview.addEventListener('message', handler)
      return () => webview.removeEventListener('message', handler)
    },
  }
}

// Electron (host Linux, notch2/linux): o preload expõe window.notchHost com send(objeto) e subscribe(ouvinte) -> cancelar.
// O host entrega objetos (não texto JSON) pelo canal 'notch:host' do ipcRenderer.
interface ElectronBridge {
  send(message: unknown): void
  subscribe(listener: (message: unknown) => void): () => void
}

function electron(bridge: ElectronBridge): Transport {
  return {
    kind: 'electron',
    send: (message) => bridge.send(message),
    subscribe: (listener) => bridge.subscribe((message) => listener(message as HostMessage)),
  }
}

// Sem host: manda para o console (só no modo dev) e nunca recebe nada
const none: Transport = {
  kind: 'none',
  send: (message) => {
    if (import.meta.env.DEV) console.debug('[bridge] ->', message)
  },
  subscribe: () => () => {},
}

// Contrato de um adaptador Tauri (ainda não existe; o shell Tauri/Linux é uma fase futura):
//   interface -> host: invoke('notch_message', { message })  (comando Rust que entrega o JSON ao núcleo do host)
//   host -> interface: listen('notch://host-message', (event) => listener(event.payload as HostMessage))
//   detecção: '__TAURI_INTERNALS__' in window
// Tem que devolver um Transport com kind 'tauri' e o mesmo formato de mensagens de contracts/messages.ts.
// Não instalar Rust/Tauri enquanto o Smart App Control bloquear executáveis sem assinatura.

/** Escolhe o transporte pelo ambiente onde a interface está rodando (chamado uma vez, ao carregar a ponte) */
export function detectTransport(): Transport {
  const webview = (window as unknown as { chrome?: { webview?: WebViewBridge } }).chrome?.webview
  if (webview) return webview2(webview)
  const notchHost = (window as unknown as { notchHost?: ElectronBridge }).notchHost
  if (notchHost) return electron(notchHost)
  return none
}
