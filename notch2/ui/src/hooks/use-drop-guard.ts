import { useEffect, useRef, useSyncExternalStore } from 'react'
import { canSendFiles, sendFiles } from '../lib/bridge'
import { carriesFiles, fileDropAllowed, FILE_DROP_SELECTOR } from '../lib/file-drop'
import { isElement, onSurfaceEvent } from '../lib/surface-docs'
import { usePhoneInfo } from './use-phone'

// Arquivo em cima da pílula ou do dock (quem tem data-file-drop) e solto lá: o realce "Soltar para mandar ao celular"
let fileOver = false
const overListeners = new Set<() => void>()
const setFileOver = (value: boolean) => {
  if (fileOver === value) return
  fileOver = value
  overListeners.forEach((listener) => listener())
}
const subscribeOver = (listener: () => void) => {
  overListeners.add(listener)
  return () => overListeners.delete(listener)
}

/** true enquanto um arquivo arrastado está em cima de uma área que aceita soltar (pílula ou dock) e o envio está liberado */
export function useFileDropOver(): boolean {
  return useSyncExternalStore(subscribeOver, () => fileOver)
}

// Arquivo solto na janela do notch: sem isto o WebView2 navega para o arquivo e a interface some.
// dragover e drop são cancelados na janela toda; o cursor mostra "não pode soltar", menos em cima da pílula ou do dock (data-file-drop)
// quando há ponte do celular, aparelho pareado e transporte que leva arquivo ao host: aí vira "copiar" e soltar manda ao celular.
// A interface só entrega o arquivo ao WebView2 (postMessageWithAdditionalObjects); o caminho é lido pelo host, nunca por aqui
export function useDropGuard(sendEnabled = true) {
  const phone = usePhoneInfo()
  const allowed = sendEnabled && fileDropAllowed({ canSend: canSendFiles(), bridgeOk: phone.available, devices: phone.state?.devices.length ?? 0, game: false })
  const allowedRef = useRef(allowed)
  useEffect(() => {
    allowedRef.current = allowed
    if (!allowed) setFileOver(false)
  }, [allowed])

  useEffect(() => {
    const zone = (event: DragEvent) => isElement(event.target) && event.target.closest(FILE_DROP_SELECTOR) !== null
    const over = (event: DragEvent) => {
      event.preventDefault()
      const accept = allowedRef.current && carriesFiles(event.dataTransfer?.types) && zone(event)
      if (event.dataTransfer) event.dataTransfer.dropEffect = accept ? 'copy' : 'none'
      setFileOver(accept)
    }
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setFileOver(false) // saiu da janela
    }
    const drop = (event: DragEvent) => {
      event.preventDefault()
      const accept = allowedRef.current && zone(event)
      setFileOver(false)
      const file = event.dataTransfer?.files?.[0]
      if (accept && file) sendFiles({ type: 'phoneSendFile' }, [file]) // só o primeiro: o host também usa só um
    }
    // na janela principal e na do dock ("Os dois"): arquivo solto em qualquer uma não pode navegar
    const offs = [onSurfaceEvent('dragover', over), onSurfaceEvent('dragleave', leave), onSurfaceEvent('drop', drop)]
    return () => {
      offs.forEach((off) => off())
      setFileOver(false)
    }
  }, [])
}
