import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { ContainerAction, DockerState } from '../lib/docker'

// Docker instalado? (a entrada da aba Note só aparece se tiver docker.exe)
export function useDockerInstalled() {
  const [installed, setInstalled] = useState(false)
  useEffect(() => {
    const off = onHostMessage((message) => {
      if (message.type === 'dockerInstalled') setInstalled(message.installed)
    })
    send({ type: 'dockerCheck' })
    return off
  }, [])
  return installed
}

// Tela "Docker": o host lê engine, containers e imagens só enquanto ela está aberta
export function useDocker() {
  const [state, setState] = useState<DockerState | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'docker') return
        const { type: _type, ...rest } = message
        void _type
        setState({
          ...rest,
          containers: Array.isArray(rest.containers) ? rest.containers : [],
          images: Array.isArray(rest.images) ? rest.images : [],
          busy: Array.isArray(rest.busy) ? rest.busy : [],
        })
      }),
    [],
  )
  useEffect(() => {
    send({ type: 'dockerWatch', on: true })
    return () => send({ type: 'dockerWatch', on: false })
  }, [])

  // Ação: marca o container como ocupado na hora; o host confirma
  const act = useCallback((id: string, action: ContainerAction) => {
    setState((s) => s && { ...s, busy: s.busy.includes(id) ? s.busy : [...s.busy, id] })
    send({ type: 'dockerAction', id, action })
  }, [])
  const logs = useCallback((id: string) => send({ type: 'dockerLogs', id }), [])
  // Abre a URL do container no navegador (o host confere de novo: só localhost e porta publicada dele)
  const open = useCallback((id: string, url: string) => send({ type: 'dockerOpen', id, url }), [])

  return { state, act, logs, open }
}
