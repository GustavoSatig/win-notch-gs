// O canal único dos atalhos do cartão do Claude. Duas partes da interface sabem o que está na tela: o cartão de permissão (use-ask-keys.ts) e o da pergunta (use-question-keys.ts).
// Se cada uma falasse com o host, o "nada na tela" de uma soltaria as teclas da outra. Aqui as duas guardam o que querem e sai uma mensagem só, no fim do ciclo e só se mudou.
// Puro (o envio e o relógio vêm de fora): roda também no node --test (tools/testes/atalho-pedido.test.mjs)

/** Quem pede as teclas */
export type AskKeysOwner = 'permission' | 'question'

/** O que o host deve registrar. `options` maior que 0 = pergunta: os números até ali, e `allow` quer dizer "pode enviar" */
export interface AskKeysWant {
  id: string
  allow: boolean
  options?: number
}

/** A mensagem askKeys (contracts/messages.ts); `options` só vai na pergunta */
export type AskKeysMessage = { type: 'askKeys'; id: string | null; allow: boolean; options?: number }

export interface AskKeysChannel {
  /** null = este dono não tem nada na tela */
  set: (owner: AskKeysOwner, want: AskKeysWant | null) => void
}

const same = (a: AskKeysWant | null, b: AskKeysWant | null) => a?.id === b?.id && a?.allow === b?.allow && (a?.options ?? 0) === (b?.options ?? 0)

export function createAskKeysChannel(send: (message: AskKeysMessage) => void, schedule: (run: () => void) => void = queueMicrotask): AskKeysChannel {
  const wants: Record<AskKeysOwner, AskKeysWant | null> = { permission: null, question: null }
  let last: AskKeysWant | null = null
  let waiting = false
  const flush = () => {
    waiting = false
    // A permissão ganha: ela é sempre a da tela de agora, e a pergunta ainda pode ser a do cartão que está saindo (a animação de saída guarda o cartão antigo)
    const next = wants.permission ?? wants.question
    if (same(next, last)) return
    last = next
    if (!next) send({ type: 'askKeys', id: null, allow: false })
    else send({ type: 'askKeys', id: next.id, allow: next.allow, ...(next.options ? { options: next.options } : null) })
  }
  return {
    set(owner, want) {
      wants[owner] = want
      if (waiting) return
      waiting = true
      schedule(flush)
    },
  }
}
