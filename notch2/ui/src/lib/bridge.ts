// Ponte com o host: mensagens JSON nos dois sentidos. Os tipos moram em contracts/messages.ts e o transporte em transport.ts
import type { HostMessage, UiMessage } from '../contracts/messages'
import { detectTransport } from './transport'

export type { HostMessage, UiMessage }

const transport = detectTransport()

// true quando roda dentro de um host (WebView2); false no navegador (npm run dev)
export const isHosted = transport.kind !== 'none'

export function send(message: UiMessage) {
  transport.send(message)
}

export function onHostMessage(listener: (message: HostMessage) => void) {
  return transport.subscribe(listener)
}
