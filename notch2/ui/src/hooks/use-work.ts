import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { EMPTY_WORK, parseWorkMessage, type WorkMark, type WorkState } from '../lib/work'

// Aba Trabalho (no nível do notch.tsx): estado que o host manda na mensagem work.
// visible = a aba escolhida e o painel aberto; enabled = módulo Trabalho ligado e disponível.
// Com a aba à mostra, o host consulta o que está velho na hora (workWatch on); ao sair, volta ao ritmo normal.
export function useWork(visible: boolean, enabled: boolean) {
  const [state, setState] = useState<WorkState>(EMPTY_WORK)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'work') setState(parseWorkMessage(message))
      }),
    [],
  )

  const watching = visible && enabled && state.configured // sem config a aba nem aparece
  useEffect(() => {
    if (!watching) return
    send({ type: 'workWatch', on: true })
    return () => send({ type: 'workWatch', on: false })
  }, [watching])

  const refresh = useCallback(() => send({ type: 'workRefresh' }), [])
  // O host confere de novo: a URL tem de ser um dos links do item na última leitura
  const open = useCallback((id: string, url: string) => send({ type: 'workOpen', id, url }), [])
  const copy = useCallback((id: string, url: string) => send({ type: 'workCopy', id, url }), [])
  // Copia o comando de login (help do erro)
  const copyHelp = useCallback(() => send({ type: 'workCopy', help: true }), [])
  const mark = useCallback((id: string, status: WorkMark) => send({ type: 'workMark', id, status }), [])

  return { state: enabled ? state : EMPTY_WORK, refresh, open, copy, copyHelp, mark }
}

export type WorkApi = ReturnType<typeof useWork>
