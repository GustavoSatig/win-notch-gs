// Service worker do celular. Sem cache (o estado do PC é sempre ao vivo e fica fora de qualquer cache): serve para a PWA ser
// instalável e para receber o push "Claude precisa de você". O payload do push é só { t: 'claude', n, p } (quantos pedidos e o
// projeto); nunca traz ferramenta nem o que o Claude quer fazer: isso só aparece depois de abrir o app (com o token).
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})

/** Endereço aberto pelo toque na notificação: o único lugar que monta essa URL (a lista de pedidos do app) */
function notificationUrl() {
  return new URL('./#pedido', self.registration.scope).href
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const count = Number.isInteger(data.n) && data.n > 1 ? Math.min(data.n, 99) : 1
  const project = typeof data.p === 'string' ? data.p.slice(0, 40) : ''
  const body = count > 1 ? `${count} pedidos esperando você` : project ? `${project}: um pedido esperando você` : 'Um pedido esperando você'
  // userVisibleOnly: todo push mostra uma notificação; a mesma "tag" troca a anterior em vez de empilhar
  event.waitUntil(
    self.registration.showNotification('Claude precisa de você', {
      body,
      tag: 'claude',
      renotify: true,
      icon: './icon-192.png',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = notificationUrl()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
          client.postMessage({ t: 'pedido' }) // app aberto: lê a lista na hora
          return client.focus()
        }
      }
      return self.clients.openWindow(target)
    }),
  )
})
