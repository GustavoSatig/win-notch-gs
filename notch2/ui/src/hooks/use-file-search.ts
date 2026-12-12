import { useEffect, useMemo, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import {
  FILE_SEARCH_DEBOUNCE_MS,
  FILE_SEARCH_MIN_CHARS,
  FILE_SEARCH_TIMEOUT_MS,
  fileSearchChars,
  fileSearchText,
  fileTextsRelated,
  parseFileResults,
  type FileItem,
  type FileResults,
} from '../lib/file-search'

/**
 * Em que pé está a busca de arquivos:
 * idle (nada digitado) | short (menos de 2 letras) | waiting (digitou, a pergunta ainda não saiu: 200 ms) | searching (o host está procurando)
 * | ok | empty | unavailable (serviço Windows Search parado) | error
 */
export type FilePhase = 'idle' | 'short' | 'waiting' | 'searching' | 'ok' | 'empty' | 'unavailable' | 'error'

// Número da pergunta, crescente na página inteira: só a resposta do último número vale (a de uma pergunta velha é descartada)
let lastSeq = 0
const nextSeq = () => ++lastSeq

interface Asked {
  seq: number
  text: string
}

/** A última resposta aceita, o texto a que ela responde e a hora em que chegou (as datas relativas contam a partir dela) */
interface Answer extends FileResults {
  text: string
  at: number
}

export interface FileSearch {
  phase: FilePhase
  items: FileItem[]
  /** a lista é do texto anterior (esmaecida): enquanto o novo resultado não chega, nada abre */
  stale: boolean
  /** ms de época da chegada do resultado (referência das datas relativas) */
  at: number
  open: (id: string) => void
  reveal: (id: string) => void
}

/**
 * Busca de arquivos (prefixo "/" da aba Apps). `active` = o prefixo está na busca; `text` = o que vem depois dele.
 * Ao ativar manda `fileSearch` com texto vazio (o host esquenta a conexão com o índice); depois, 200 ms depois da última tecla e com 2+ letras,
 * manda `fileSearch { seq, text }` e só aceita a resposta do `seq` mais novo. Ao sair do prefixo manda o vazio de novo (cancela o que estiver pendente).
 */
export function useFileSearch(active: boolean, rawText: string): FileSearch {
  const text = fileSearchText(rawText)
  const enough = fileSearchChars(text) >= FILE_SEARCH_MIN_CHARS
  const sentText = useRef(new Map<number, string>()) // seq -> texto perguntado (para a resposta saber a que texto responde)
  const [asked, setAsked] = useState<Asked | null>(null)
  const [answer, setAnswer] = useState<Answer | null>(null)

  // Respostas do host: só a do seq mais novo vale
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'fileResults') return
        const result = parseFileResults(message)
        if (!result || result.seq !== lastSeq) return
        setAnswer({ ...result, text: sentText.current.get(result.seq) ?? '', at: Date.now() })
      }),
    [],
  )

  // Entrar no prefixo esquenta a conexão; sair cancela o que estiver pendente e esquece o resultado (o host também esquece os ids)
  useEffect(() => {
    if (!active) return
    const memory = sentText.current
    send({ type: 'fileSearch', seq: nextSeq(), text: '' })
    return () => {
      send({ type: 'fileSearch', seq: nextSeq(), text: '' })
      memory.clear()
      setAsked(null)
      setAnswer(null)
    }
  }, [active])

  // Pergunta ao host 200 ms depois da última tecla
  useEffect(() => {
    if (!active || !enough) return
    const timer = window.setTimeout(() => {
      const next = nextSeq()
      sentText.current.set(next, text)
      setAsked({ seq: next, text })
      send({ type: 'fileSearch', seq: next, text })
    }, FILE_SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [active, enough, text])

  // O host não respondeu: não deixa "Procurando…" para sempre
  useEffect(() => {
    if (!asked) return
    const timer = window.setTimeout(() => {
      setAnswer((current) => (current && current.seq === asked.seq ? current : { seq: asked.seq, state: 'error', items: [], text: asked.text, at: Date.now() }))
    }, FILE_SEARCH_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [asked])

  const answered = answer !== null && asked !== null && answer.seq === asked.seq
  let phase: FilePhase
  if (!active || text === '') phase = 'idle'
  else if (!enough) phase = 'short'
  else if (!asked || asked.text !== text) phase = 'waiting'
  else if (!answered) phase = 'searching'
  else phase = answer.state

  // Esperando o resultado novo, a lista do texto anterior fica à vista (esmaecida) se um texto continua o outro
  const waiting = phase === 'waiting' || phase === 'searching'
  const showOld = waiting && answer !== null && fileTextsRelated(answer.text, text)
  const items = phase === 'ok' ? (answer?.items ?? []) : showOld ? (answer?.items ?? []) : []

  const actions = useMemo(
    () => ({
      open: (id: string) => send({ type: 'fileOpen', id, action: 'open' }),
      reveal: (id: string) => send({ type: 'fileOpen', id, action: 'reveal' }),
    }),
    [],
  )
  return { phase, items, stale: showOld && items.length > 0, at: answer?.at ?? 0, ...actions }
}
