import { useCallback, useEffect, useState } from 'react'
import { requestAppIcons } from '../lib/app-icons'
import { onHostMessage, send } from '../lib/bridge'
import { ALT_TAB_CLOSED, ALT_TAB_FAILSAFE_MS, ALT_TAB_SHOW_MS, reduceAltTab, type AltTabState } from '../lib/alt-tab'

/**
 * Faixa do Alt+Tab do notch: o host manda `altTab` (abre com a lista, move a marcada, fecha) e decide tudo.
 * Responde `altTabAck` assim que a faixa abre (sem resposta em 1 s o host devolve o Alt+Tab ao Windows) e só mostra
 * a faixa 120 ms depois, para um Alt+Tab rápido não piscar. `visible` = cartão na tela agora.
 */
export function useAltTab() {
  const [state, setState] = useState<AltTabState>(ALT_TAB_CLOSED)
  const [shown, setShown] = useState(false)
  /** muda a cada abertura: os temporizadores recomeçam mesmo se o host abrir de novo sem fechar antes */
  const [session, setSession] = useState(0)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'altTab') {
          if (message.open === true) {
            send({ type: 'altTabAck' })
            setShown(false)
            setSession((n) => n + 1)
          } else if (message.open === false) {
            setShown(false)
          }
          setState((prev) => reduceAltTab(prev, message))
        } else if (message.type === 'hello') {
          // o host reiniciou: a sessão antiga não existe mais
          setShown(false)
          setState(ALT_TAB_CLOSED)
        }
      }),
    [],
  )

  // Ícones já na abertura: quando a faixa aparece (120 ms depois) eles costumam ter chegado
  const open = state.open
  const items = state.items
  useEffect(() => {
    if (open) requestAppIcons(items.map((item) => item.icon))
  }, [open, items])

  // Atraso para aparecer (120 ms com o Alt segurado) e seguro de fechar sozinha
  useEffect(() => {
    if (!open) return
    const show = window.setTimeout(() => setShown(true), ALT_TAB_SHOW_MS)
    const failsafe = window.setTimeout(() => {
      setShown(false)
      setState(ALT_TAB_CLOSED)
    }, ALT_TAB_FAILSAFE_MS)
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(failsafe)
    }
  }, [open, session])

  /** Clique num cartão: o host traz a janela do índice (da lista que mandou) à frente e fecha a faixa */
  const pick = useCallback((index: number) => {
    send({ type: 'altTabPick', index })
    setShown(false)
    setState(ALT_TAB_CLOSED)
  }, [])

  return { state, visible: open && shown, pick }
}
