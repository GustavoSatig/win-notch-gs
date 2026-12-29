import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { parseDockTabs, type DockTabsWindow } from '../lib/dock-tabs'

const NONE: DockTabsWindow[] = []

// Abas do navegador (Opera GX) na prévia de um app do dock.
// Com `key` (a prévia daquele app abriu) pede a lista ao host uma única vez; a resposta vem em dockTabsList e só vale para a chave e o `seq` do pedido atual.
// Sem `key` (prévia fechada, outro app, ajuste desligado ou host sem a capacidade) nada fica guardado: os títulos só existem na tela enquanto a prévia está aberta.
// Ao fechar (ou trocar de app) a limpeza manda `key: ''`: o host cancela a leitura e esquece a lista.
export function useDockTabs(key: string | null): { windows: DockTabsWindow[]; open: (id: string) => void } {
  const [list, setList] = useState<{ key: string; windows: DockTabsWindow[] } | null>(null)
  const seq = useRef(0) // número do último pedido (o host devolve o mesmo número na resposta)
  const wanted = useRef<{ key: string; seq: number } | null>(null) // o pedido atual: resposta de outro par é descartada

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'dockTabsList') {
          const now = wanted.current
          if (now && now.key === message.key && now.seq === message.seq) setList({ key: message.key, windows: parseDockTabs(message.windows) })
        } else if (message.type === 'hello') setList(null) // o host esqueceu a lista ao reiniciar a interface
      }),
    [],
  )

  useEffect(() => {
    if (!key) return
    const mine = { key, seq: ++seq.current }
    wanted.current = mine
    send({ type: 'dockTabs', key: mine.key, seq: mine.seq })
    return () => {
      if (wanted.current === mine) wanted.current = null
      send({ type: 'dockTabs', key: '', seq: mine.seq }) // fechou ou trocou de app: o host cancela e esquece
      setList(null)
    }
  }, [key])

  const open = useCallback((id: string) => { if (key) send({ type: 'dockTabOpen', key, id }) }, [key])

  return { windows: key && list?.key === key && list.windows.length ? list.windows : NONE, open }
}
