import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { pushNotice } from '../lib/notices'
import { EMPTY_PRINTER, noticeText, noticeTitle, parsePrinterMessage, rememberSeen, shouldPeek, type PrinterNotice, type PrinterState } from '../lib/printer'

const ALERT_MS = 15_000 // tempo do aviso na tela
const SEEN_KEY = 'notch.printer.seen' // ids dos avisos já dados (o host guarda o último aviso: recarregar a interface não repete)

function loadSeen(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
function saveSeen(ids: string[]) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids))
  } catch {
    // sem espaço: fica sem lembrar (o host ainda manda um aviso por episódio)
  }
}

// Impressora 3D (no nível do notch.tsx): estado que o host manda na mensagem printer e os avisos
// ("aquecida e parada" e "impressão terminou"): central de avisos + som + cartão por ALERT_MS.
// No Modo Jogo só vai para a central; ao sair, se ainda valer, o cartão aparece uma vez.
// enabled = módulo Impressora ligado e disponível
export function usePrinter(enabled: boolean, game: boolean) {
  const [state, setState] = useState<PrinterState>(EMPTY_PRINTER)
  const [alert, setAlert] = useState<PrinterNotice | null>(null)
  const pending = useRef<PrinterNotice | null>(null) // aviso que chegou no Modo Jogo
  const timer = useRef<number | undefined>(undefined)
  const gameRef = useRef(game)
  const enabledRef = useRef(enabled)
  const stateRef = useRef(state)
  useEffect(() => {
    gameRef.current = game
    enabledRef.current = enabled
    stateRef.current = state
  }, [game, enabled, state])

  const show = useCallback((notice: PrinterNotice) => {
    send({ type: 'sound', kind: notice.kind === 'hotIdle' ? 'attention' : 'done' })
    window.clearTimeout(timer.current)
    setAlert(notice)
    timer.current = window.setTimeout(() => setAlert(null), ALERT_MS)
  }, [])

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'printer') return
        const next = parsePrinterMessage(message)
        setState(next)
        const notice = next.notice
        if (!enabledRef.current || !notice) return
        const seen = loadSeen()
        if (seen.includes(notice.id)) return
        saveSeen(rememberSeen(seen, notice.id))
        const hot = notice.kind === 'hotIdle'
        pushNotice({
          id: `printer:${notice.id}`,
          source: 'printer',
          priority: hot ? 'high' : 'normal',
          title: noticeTitle(notice, next.name),
          text: noticeText(notice),
          actions: [],
          at: Date.parse(notice.at) || Date.now(),
          color: hot ? '#FCD34D' : '#4ADE80',
        })
        if (gameRef.current) {
          pending.current = notice
          return
        }
        if (shouldPeek(notice, Date.now(), false)) show(notice)
      }),
    [show],
  )

  // Saiu do Modo Jogo: o aviso que ficou na fila aparece se ainda valer (aquecida: ainda aquecida e parada; terminou: recente)
  useEffect(() => {
    if (game || !pending.current) return
    const notice = pending.current
    pending.current = null
    const s = stateRef.current
    const stillValid = notice.kind === 'hotIdle' ? s.hotSince !== null : shouldPeek(notice, Date.now(), false)
    if (enabled && stillValid) show(notice)
  }, [game, enabled, show])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    setAlert(null)
  }, [])
  // Tela Note › Impressora aberta (on) ou fechada: com ela aberta o host lê a cada 5 s
  const watch = useCallback((on: boolean) => send({ type: 'printerWatch', on }), [])
  const refresh = useCallback(() => send({ type: 'printerAction', action: 'refresh' }), [])
  // Só depois da confirmação na tela: o host confere de novo e recusa imprimindo
  const cool = useCallback(() => send({ type: 'printerAction', action: 'cool', confirm: true }), [])
  const copyTemplate = useCallback(() => send({ type: 'printerAction', action: 'copyTemplate' }), [])
  const openFolder = useCallback(() => send({ type: 'maintenance', action: 'openData' }), [])

  return { state: enabled ? state : EMPTY_PRINTER, alert: enabled && !game ? alert : null, dismiss, actions: { watch, refresh, cool, copyTemplate, openFolder } }
}

export type PrinterApi = ReturnType<typeof usePrinter>
