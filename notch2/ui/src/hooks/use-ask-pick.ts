import { useCallback, useState } from 'react'
import type { PermissionRequest } from '../lib/claude'
import { currentAsk } from '../lib/ask'
import { settleChoice, stepAsk, type AskChoice } from '../lib/card-stack'

// O pedido do Claude que o cartão mostra quando há mais de um: o escolhido nas setas (guardado pelo id, não pela posição).
// Trocar de pedido muda o id, e com ele o campo do motivo, a trava de clique (350 ms) e os 1,5 s do atalho recomeçam sozinhos.
// Pedido que sumiu (respondido aqui, no painel ou no terminal): vale o que ocupou o lugar dele na fila
export function useAskPick(requests: readonly PermissionRequest[]) {
  const [saved, setChoice] = useState<AskChoice | null>(null)
  const choice = settleChoice(requests, saved)
  if (choice !== saved) setChoice(choice) // a lista mudou: a escolha passa a ser o pedido que ficou na tela
  const ask = currentAsk(requests, choice)
  const index = ask ? requests.indexOf(ask) : 0
  const step = useCallback(
    (dir: -1 | 1) => {
      const at = currentAsk(requests, choice)
      const next = stepAsk(requests, at?.id, dir)
      if (next) setChoice({ id: next.id, index: requests.indexOf(next) })
    },
    [requests, choice],
  )
  return { ask, index, count: requests.length, step }
}
