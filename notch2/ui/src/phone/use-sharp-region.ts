import { useCallback, useEffect, useRef, useState } from 'react'
import { screenView } from './screen-api'
import { needsNewRegion, SHARP_DEBOUNCE_MS, visibleRegion, type Region, type Size, type View } from './screen-logic'
import type { NoteTarget } from './phone-api'

// Zoom nítido na tela do PC: com o zoom em 1,5× ou mais, o visualizador pede à ponte (POST /api/screen/view) só o pedaço que está à vista, e o PC manda esse pedaço
// em resolução alta (registro JPGR da corrente). O pedaço é mostrado por cima do quadro inteiro, na mesma transformação (a posição vem do cabeçalho do registro).
// Abaixo de 1,5× volta ao quadro inteiro. O pedido sai 250 ms depois de o zoom ou o arrasto parar. As coordenadas do controle não mudam: só o quadro de baixo conta.
// Ponte antiga (sem a rota, 404 ou 405): o recurso se desliga sozinho e fica como antes.

export interface SharpRegion {
  url: string
  rect: Region
}

export interface SharpGeometry {
  box: Size
  shown: Size
}

export function useSharpRegion(note: NoteTarget, view: View, geometry: SharpGeometry | null, active: boolean) {
  const [region, setRegion] = useState<SharpRegion | null>(null)
  // O que a ponte tem: `undefined` = não sei (começo ou corrente reaberta), `null` = quadro inteiro, ou o pedaço pedido
  const requested = useRef<Region | null | undefined>(null)
  const supported = useRef(true)
  const urlRef = useRef<string | null>(null)
  const noteRef = useRef(note)
  useEffect(() => {
    noteRef.current = note
  })

  const clearImage = useCallback(() => {
    const old = urlRef.current
    urlRef.current = null
    setRegion(null)
    if (old) window.setTimeout(() => URL.revokeObjectURL(old), 1000)
  }, [])

  /** Chegou um JPGR: mostra se o pedaço ainda é desejado (zoom em 1,5× ou mais); devolve se foi mostrado */
  const accept = useCallback((rect: Region, data: Uint8Array): boolean => {
    if (!requested.current) return false
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type: 'image/jpeg' }))
    const old = urlRef.current
    urlRef.current = url
    setRegion({ url, rect })
    if (old) window.setTimeout(() => URL.revokeObjectURL(old), 1000)
    return true
  }, [])

  /** A ponte já voltou ao quadro inteiro por conta própria (trocou de tela): esquece o pedaço sem pedir nada */
  const reset = useCallback(() => {
    requested.current = null
    clearImage()
  }, [clearImage])

  // Sem a corrente (plano B, aba escondida) a ponte não manda pedaço e não se sabe o que ela guardou: ao voltar, o primeiro ajuste diz o que vale
  useEffect(() => {
    if (active) return
    requested.current = undefined
  }, [active])

  /** Manda o pedido à ponte; se não chegar, desfaz o que se achava que ela tinha */
  const send = useCallback(
    async (body: { full: true } | Region, previous: Region | null | undefined) => {
      const mine = 'full' in body ? null : body
      const status = await screenView(noteRef.current, body)
      if (status === 204) return
      if (status === 404 || status === 405) {
        supported.current = false // ponte antiga: fica como antes (quadro inteiro)
        requested.current = null
        clearImage()
        return
      }
      // não chegou (rede, 429, 409...): o próximo ajuste tenta de novo, a menos que já tenha vindo outro pedido
      if (requested.current === mine) requested.current = previous
    },
    [clearImage],
  )

  useEffect(() => {
    if (!active || !supported.current) return
    const id = window.setTimeout(() => {
      const desired = geometry ? visibleRegion(view, geometry.box, geometry.shown) : null
      const current = requested.current
      if (!desired) {
        if (current === null) return // já está no quadro inteiro
        requested.current = null
        clearImage()
        void send({ full: true }, current)
        return
      }
      if (!needsNewRegion(current, desired)) return
      requested.current = desired
      void send(desired, current)
    }, SHARP_DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [view, geometry, active, clearImage, send])

  // Ao sair do visualizador solta a URL
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    },
    [],
  )

  // sem a corrente o pedaço antigo não vale (some já; ao voltar o primeiro ajuste apaga ou troca a imagem guardada)
  return { region: active ? region : null, accept, reset }
}
