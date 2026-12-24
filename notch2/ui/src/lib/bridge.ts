// Ponte com o host: mensagens JSON nos dois sentidos. Os tipos moram em contracts/messages.ts e o transporte em transport.ts
import type { HostMessage, UiMessage } from '../contracts/messages'
import { isMuted } from './quiet-store'
import { detectTransport, type SendOptions, type Transport } from './transport'

export type { HostMessage, UiMessage }

let transport = detectTransport()

// true quando roda dentro de um host (WebView2); false no navegador (npm run dev). O transporte `relay` (celular) não conta como host
export const isHosted = transport.kind !== 'none'

/** `options.confirm`: a pessoa confirmou na tela; no PC não muda nada, o celular manda junto (a ponte e o host exigem para ligar o Modo Jogo e esfriar a impressora) */
export function send(message: UiMessage, options?: SendOptions) {
  // Silêncio (jogo, chamada, manual, foco): o único lugar que cala o som. Quem pede o som não confere nada; o host só toca o que chega
  if (message.type === 'sound' && isMuted()) return
  transport.send(message, options)
}

/** O transporte leva arquivos soltos ao host? (só o WebView2; no Electron e no celular não) */
export function canSendFiles(): boolean {
  return typeof transport.sendFiles === 'function'
}

/** Manda uma mensagem junto com arquivos soltos (o host lê o caminho; a interface nunca o vê). Sem suporte no transporte, não faz nada */
export function sendFiles(message: UiMessage, files: File[]) {
  transport.sendFiles?.(message, files)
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
