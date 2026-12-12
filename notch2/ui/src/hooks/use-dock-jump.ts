import { useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { parseDockJumpItems, type DockJumpItem } from '../lib/dock'

const NONE: DockJumpItem[] = []

// "Recentes" do menu do botão direito num app do dock (jump list do Windows).
// Com `key` (o menu daquele app está aberto) pede a lista ao host; a resposta vem em dockJumpList e só vale para essa chave.
// Sem `key` (menu fechado, outro app ou host sem a capacidade), nada fica guardado: os nomes só existem na tela enquanto o menu está aberto
export function useDockJump(key: string | null): DockJumpItem[] {
  const [list, setList] = useState<{ key: string; items: DockJumpItem[] } | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'dockJumpList') setList({ key: message.key, items: parseDockJumpItems(message.items) })
        else if (message.type === 'hello') setList(null) // o host esqueceu a lista ao reiniciar a interface
      }),
    [],
  )

  useEffect(() => {
    if (!key) return
    send({ type: 'dockJump', key })
    return () => setList(null) // trocou de app ou fechou o menu: a lista antiga some (a próxima abertura lê de novo)
  }, [key])

  return key && list?.key === key && list.items.length ? list.items : NONE
}
