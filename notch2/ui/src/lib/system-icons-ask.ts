import { send } from './bridge'

// Pede ao host o estado das unidades e do microfone/câmera (mensagem sysIcons). Vários pedidos no mesmo instante viram um só
let askQueued = false

export function requestSystemIcons() {
  if (askQueued) return
  askQueued = true
  queueMicrotask(() => {
    askQueued = false
    send({ type: 'sysIcons' })
  })
}
