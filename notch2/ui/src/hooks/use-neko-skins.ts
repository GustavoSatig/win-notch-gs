import { useEffect, useMemo, useState } from 'react'
import { onHostMessage, send, type HostMessage } from '../lib/bridge'
import { buildCatalog, type NekoCatalog } from '../lib/neko-skins'

type NekoSkinsMessage = Extract<HostMessage, { type: 'nekoSkins' }>

// Bichos e enfeites importados: o host lê a pasta neko/ (e manda de novo quando um arquivo muda); a validação é a do parseSkin/parseAccessory
export function useNekoSkins(): NekoCatalog {
  const [message, setMessage] = useState<NekoSkinsMessage | null>(null)

  useEffect(() => {
    const off = onHostMessage((m) => {
      if (m.type === 'nekoSkins') setMessage(m)
    })
    send({ type: 'nekoSkins' }) // pede a primeira leitura
    return off
  }, [])

  return useMemo(() => buildCatalog(message), [message])
}

/** Relê a pasta neko/ (botão "Recarregar") */
export function reloadNekoSkins() {
  send({ type: 'nekoSkins' })
}

/** Cria a pasta neko/ e abre no gerenciador de arquivos (botão "Abrir pasta") */
export function openNekoSkinsFolder() {
  send({ type: 'nekoSkinsFolder' })
}
