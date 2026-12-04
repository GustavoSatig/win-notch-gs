import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { RunningApp, StartupItem } from '../lib/background'

const KILL_TIMEOUT_MS = 10_000 // "Encerrando…" some se o app continuar na lista depois disso

// Ícones da tela (chaves "bg:"): o host manda cada um uma vez, então ficam guardados fora da tela
const iconCache = new Map<string, string>()
const requested = new Set<string>()
const iconListeners = new Set<() => void>()
onHostMessage((message) => {
  if (message.type === 'image' && message.key.startsWith('bg:')) {
    iconCache.set(message.key, message.data)
    for (const listener of iconListeners) listener()
  } else if (message.type === 'hello') {
    // interface recarregada: o host esquece os ícones já mandados
    iconCache.clear()
    requested.clear()
  }
})

function requestIcons(keys: (string | null)[]) {
  const missing = keys.filter((k): k is string => Boolean(k) && !requested.has(k!))
  if (!missing.length) return
  for (const k of missing) requested.add(k)
  send({ type: 'appIcons', keys: missing })
}

// Tela "Segundo plano": o host lê inicialização e processos só enquanto ela está aberta
export function useBackground() {
  const [startup, setStartup] = useState<StartupItem[] | null>(null)
  const [running, setRunning] = useState<RunningApp[] | null>(null)
  const [pending, setPending] = useState<ReadonlyMap<string, boolean>>(new Map())
  const [killing, setKilling] = useState<ReadonlySet<string>>(new Set())
  const [icons, setIcons] = useState<ReadonlyMap<string, string>>(() => new Map(iconCache))

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'bgStartup') {
          setStartup(message.items)
          setPending(new Map())
        } else if (message.type === 'bgRunning') {
          setRunning(message.apps)
          // saiu da lista: terminou de encerrar
          setKilling((prev) => {
            if (!prev.size) return prev
            const keys = new Set(message.apps.map((a) => a.key))
            return new Set([...prev].filter((k) => keys.has(k)))
          })
        }
      }),
    [],
  )
  useEffect(() => {
    const update = () => setIcons(new Map(iconCache))
    iconListeners.add(update)
    return () => {
      iconListeners.delete(update)
    }
  }, [])
  useEffect(() => {
    send({ type: 'bgWatch', on: true })
    return () => send({ type: 'bgWatch', on: false })
  }, [])

  useEffect(() => {
    requestIcons([...(startup ?? []).map((i) => i.icon), ...(running ?? []).map((a) => a.icon)])
  }, [startup, running])

  useEffect(() => {
    if (!killing.size) return
    const timer = window.setTimeout(() => setKilling(new Set()), KILL_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [killing])

  // Liga/desliga na hora; o host confirma com a lista lida de novo
  const toggle = useCallback((id: string, on: boolean) => {
    setPending((prev) => new Map(prev).set(id, on))
    send({ type: 'bgStartup', id, on })
  }, [])

  const kill = useCallback((key: string) => {
    setKilling((prev) => new Set(prev).add(key))
    send({ type: 'bgKill', key })
  }, [])

  return { startup, running, pending, killing, icons, toggle, kill }
}
