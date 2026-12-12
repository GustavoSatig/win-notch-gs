import { useCallback, useEffect, useRef, useState } from 'react'
import { PEEK_LEAVE_MS, PEEK_OPEN_MS, PEEK_SWITCH_MS, type DockApp, type DockThumbSlot } from '../lib/dock'

const PEEK_SETTLE_MS = 700 // prévia sem aviso de fim da animação: depois disto vale como parada (miniaturas)

// Prévia das janelas de um app do dock: app com o mouse parado em cima (chave e centro do ícone, px da janela).
// O mouse entrou (key) ou saiu (null) do ícone: abre depois de PEEK_OPEN_MS parado; com a prévia aberta troca de app em
// PEEK_SWITCH_MS; ao sair, fecha em PEEK_LEAVE_MS (entrar no cartão ou em outro app cancela)
export function useDockPeek() {
  const [peek, setPeek] = useState<{ key: string; x: number } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const blocked = useRef<string | null>(null) // app clicado: sem prévia até o mouse sair do ícone
  const peekKey = useRef<string | null>(null)
  const apps = useRef<DockApp[]>([])
  const cardNow = useRef<string | null>(null) // cartão na tela (a prévia não abre por cima de outro)

  // Os temporizadores leem sempre o estado de agora: chamado a cada render com os apps do dock e o cartão
  const track = useCallback((dockApps: DockApp[], card: string | null) => {
    apps.current = dockApps
    cardNow.current = card
  }, [])
  useEffect(() => {
    peekKey.current = peek ? peek.key : null
  })

  const onAppHover = useCallback((key: string | null, x: number) => {
    window.clearTimeout(timer.current)
    const app = key ? apps.current.find((a) => a.key === key) : undefined
    if (!key || !app || !app.windows.length || blocked.current === key) {
      if (key === null) blocked.current = null
      timer.current = window.setTimeout(() => setPeek(null), PEEK_LEAVE_MS)
      return
    }
    if (peekKey.current === key) {
      setPeek((p) => (p && p.x !== x ? { key, x } : p))
      return
    }
    const wait = peekKey.current ? PEEK_SWITCH_MS : PEEK_OPEN_MS
    timer.current = window.setTimeout(() => {
      // outro cartão na tela (menu, painel, aviso): a prévia não abre por cima
      if (cardNow.current && cardNow.current !== 'appPeek') return
      setPeek({ key, x })
    }, wait)
  }, [])
  // O mouse está no cartão da prévia: não fecha; saiu dele (para fora do dock, o handleLeave fecha; para um ícone, o onAppHover cancela)
  const enter = useCallback(() => window.clearTimeout(timer.current), [])
  const leave = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setPeek(null), PEEK_LEAVE_MS)
  }, [])
  /** Fecha a prévia já e cancela a que estava para abrir */
  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    setPeek(null)
  }, [])
  const block = useCallback((key: string) => {
    blocked.current = key
  }, [])
  const release = useCallback(() => {
    blocked.current = null
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  return { peek, setPeek, track, onAppHover, enter, leave, dismiss, block, release }
}

// Prévia parada: o cartão terminou de animar na forma de agora (app, centro, tamanho, janela). Só então as miniaturas são medidas.
// Mudou a forma: volta a "não parou" no mesmo quadro (as miniaturas saem antes de o cartão se mexer).
// shape = texto da forma ('' sem prévia); isPeekCard = o cartão na tela é a prévia
export function usePeekSettle(shape: string, isPeekCard: boolean, reportThumbs: (items: DockThumbSlot[]) => void) {
  const shapeNow = useRef(shape)
  const [seen, setSeen] = useState(shape)
  const [settledFor, setSettledFor] = useState('')
  if (seen !== shape) {
    setSeen(shape)
    setSettledFor('')
  }
  const markSettled = useCallback(() => setSettledFor(shapeNow.current), [])
  const settled = isPeekCard && shape !== '' && settledFor === shape
  useEffect(() => {
    shapeNow.current = shape
  })
  useEffect(() => {
    if (!shape) return
    const timer = window.setTimeout(markSettled, PEEK_SETTLE_MS) // o aviso de fim da animação costuma chegar antes
    return () => window.clearTimeout(timer)
  }, [shape, markSettled])
  // Prévia deixou de estar parada (outro app, outro cartão, fechou): nenhuma miniatura fica na tela
  useEffect(() => {
    if (!settled) reportThumbs([])
  }, [settled, reportThumbs])
  return { settled, markSettled }
}
