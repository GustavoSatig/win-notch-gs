import { useEffect, useRef, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { ASK_KEY_FLASH_MS, acceptQuestionKey, questionKeyHints, questionKeysTarget, type QuestionKeyHints, type QuestionKeysTarget } from '../lib/ask-keys'
import { askKeysChannel, useAskKeysState } from './use-ask-keys'
import { useCardSettled } from './use-card-settled'

// Ctrl+Alt da esquerda + número escolhe a opção da pergunta do Claude; Ctrl+Alt+Enter envia a de várias escolhas. O host (ask-keys.ps1) só registra as teclas enquanto esta
// interface diz qual pergunta está na tela e avisa o aperto; aqui se confere de novo: o mesmo pedido, o passo, a opção, o cartão parado há 1,5 s e a trava de clique.

/** O que o cartão da pergunta (peeks.tsx) passa ao formulário; o painel não passa nada e fica sem teclas */
export interface QuestionKeysSource {
  id: string
  /** capacidade, ajuste ligado, cartão na tela e fora de chamada */
  on: boolean
  /** a trava de clique do cartão (350 ms) já passou */
  armed: boolean
  /** altura (px) que o formulário pode ter sem o cartão cortar nada */
  maxHeight: number
}

interface UseQuestionKeysInput {
  source: QuestionKeysSource | undefined
  step: number
  options: number
  multi: boolean
  /** quantas opções estão marcadas (várias escolhas) */
  picked: number
  /** a pergunta inteira está à vista */
  whole: boolean
  /** "Outra resposta" aberta, ou a resposta já saiu */
  blocked: boolean
  /** a opção `index` (de 0) foi escolhida: responde (escolha única) ou marca e desmarca (várias) */
  onOption: (index: number) => void
  onSend: () => void
}

/** Pede as teclas ao host e age no aperto. `flash` = a opção (de 0) acesa antes de responder */
export function useQuestionKeys({ source, step, options, multi, picked, whole, blocked, onOption, onSend }: UseQuestionKeysInput): { hints: QuestionKeyHints; flash: number | null } {
  const active = Boolean(source)
  const on = source?.on ?? false
  const id = source?.id ?? ''
  const settled = useCardSettled(on ? `${id}|${step}` : '')
  const target = questionKeysTarget({ on, id, step, options, multi, picked, whole, blocked, settled })
  const wantId = target?.id ?? null
  const allow = target?.allow ?? false
  const count = target?.options ?? 0

  useEffect(() => {
    if (active) askKeysChannel.set('question', wantId === null ? null : { id: wantId, allow, options: count })
  }, [active, wantId, allow, count])
  useEffect(() => {
    if (!active) return
    return () => askKeysChannel.set('question', null)
  }, [active])

  const hints = questionKeyHints(target, useAskKeysState())

  // Escolha única: a opção acende por um instante e só então responde. Trocar de passo, abrir "Outra resposta", responder no clique ou perder as teclas cancela
  const [lit, setLit] = useState<{ step: number; index: number } | null>(null)
  if (lit && (!target || lit.step !== target.step)) setLit(null) // ajuste durante a renderização
  const flash = lit && target && lit.step === target.step ? lit.index : null

  // O aperto: confere tudo de novo com o que a interface tem agora
  const live = useRef<{ target: QuestionKeysTarget | null; hints: QuestionKeyHints; armed: boolean; multi: boolean; flash: number | null; onOption: (index: number) => void; onSend: () => void }>({
    target: null,
    hints: { options: [], send: false },
    armed: false,
    multi: false,
    flash: null,
    onOption,
    onSend,
  })
  useEffect(() => {
    live.current = { target, hints, armed: source?.armed ?? false, multi, flash, onOption, onSend }
  })
  useEffect(() => {
    if (!active) return
    return onHostMessage((message) => {
      if (message.type !== 'askKey') return
      const now = live.current
      if (!now.target || now.flash !== null || !acceptQuestionKey(now.target, now.hints, now.armed, message)) return
      if (message.action === 'allow') now.onSend()
      else if (message.action !== 'option') return
      else if (now.multi) now.onOption(message.option - 1)
      else setLit({ step: now.target.step, index: message.option - 1 })
    })
  }, [active])
  useEffect(() => {
    if (flash === null) return
    const timer = window.setTimeout(() => {
      setLit(null)
      live.current.onOption(flash)
    }, ASK_KEY_FLASH_MS)
    return () => window.clearTimeout(timer)
  }, [flash])

  return { hints, flash }
}
