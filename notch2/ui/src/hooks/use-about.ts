import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { AboutInfo, MaintenanceAction } from '../lib/about'
import { optimisticAbout } from '../lib/about-update'

// Última resposta do host: a página mostra isto na hora e troca quando a nova chega
let lastAbout: AboutInfo | null = null

// Dados do Ajustes › Sobre: pede ao abrir a página; o host manda de novo quando algo muda (git conferido, versão nova achada, atualização acabou)
export function useAbout() {
  const [about, setAbout] = useState<AboutInfo | null>(lastAbout)

  useEffect(() => {
    const off = onHostMessage((message) => {
      if (message.type === 'about') {
        lastAbout = message
        setAbout(message)
      }
    })
    send({ type: 'maintenance', action: 'about' })
    return off
  }, [])

  const run = useCallback((action: MaintenanceAction) => {
    // atualizar e procurar versão nova: mostra "atualizando" / "procurando" na hora, sem esperar o host
    setAbout((current) => (current ? optimisticAbout(current, action) : current))
    send({ type: 'maintenance', action })
  }, [])

  return { about, run }
}
