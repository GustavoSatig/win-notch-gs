// Ponte com o host: mensagens JSON nos dois sentidos. Os tipos moram em contracts/messages.ts e o transporte em transport.ts
import type { HostMessage, UiMessage } from '../contracts/messages'
import { detectTransport, type Transport } from './transport'

export type { HostMessage, UiMessage }

let transport = detectTransport()

// true quando roda dentro de um host (WebView2); false no navegador (npm run dev). O transporte `relay` (celular) não conta como host
export const isHosted = transport.kind !== 'none'

export function send(message: UiMessage) {
  transport.send(message)
}

export function onHostMessage(listener: (message: HostMessage) => void) {
  return transport.subscribe(listener)
}

/**
 * Troca o transporte (o celular instala o `relay` do note aberto, phone/mirror-transport.ts). Só vale para o que assinar DEPOIS:
 * quem já assinou continua no transporte antigo. Devolve a função que restaura o anterior. No PC e no Linux nunca é chamada.
 */
export function installTransport(next: Transport): () => void {
  const before = transport
  transport = next
  return () => {
    if (transport === next) transport = before
  }
}
