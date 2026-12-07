// @ts-check
'use strict'
// Ponte entre a interface (página notch://app/) e o processo principal.
// A interface enxerga só window.notchHost.send / subscribe (lib/transport.ts, adaptador "electron").

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('notchHost', {
  /** interface -> host */
  send: (/** @type {unknown} */ message) => ipcRenderer.send('notch:ui', message),
  /** host -> interface; devolve a função que cancela */
  subscribe: (/** @type {(message: unknown) => void} */ listener) => {
    const handler = (/** @type {unknown} */ _event, /** @type {unknown} */ message) => listener(message)
    ipcRenderer.on('notch:host', handler)
    return () => { ipcRenderer.removeListener('notch:host', handler) }
  },
})
