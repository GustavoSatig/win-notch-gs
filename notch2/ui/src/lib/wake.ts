import type { HostMessage, UiMessage } from '../contracts/messages'

/**
 * Acordar do sono do host (tela cheia, jogo): o host mostra o WebView2 de novo e manda `wake { id }`.
 * Esta função responde `awake { id }` no primeiro quadro desenhado depois dele (`nextFrame` = requestAnimationFrame),
 * que é a prova de que a interface voltou a desenhar. Devolve true se a mensagem era um `wake` válido.
 */
export function answerWake(message: HostMessage, reply: (message: UiMessage) => void, nextFrame: (callback: () => void) => void): boolean {
  if (message.type !== 'wake') return false
  const id = message.id
  if (typeof id !== 'number' || !Number.isFinite(id)) return false
  nextFrame(() => reply({ type: 'awake', id }))
  return true
}
