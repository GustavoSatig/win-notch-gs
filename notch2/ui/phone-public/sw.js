// Service worker do celular. Sem cache (o estado do PC é sempre ao vivo e fica fora de qualquer cache): serve para a PWA ser
// instalável e para receber o push "Claude precisa de você". O payload do push é só { t: 'claude', n, p } (quantos pedidos e o
// projeto); nunca traz ferramenta nem o que o Claude quer fazer: isso só aparece depois de abrir o app (com o token).
// Painel de notes: este mesmo arquivo é registrado uma vez por note. O note do painel (o do endereço aberto) usa o escopo da raiz;
// os outros usam ./n/<id>/ (nenhuma página mora ali: o escopo só separa as inscrições e diz de qual note veio o aviso).
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})

/** Id do note deste registro, tirado do escopo ./n/<id>/ ('' = o note do painel, escopo da raiz) */
function noteId() {
  const match = /\/n\/([a-z0-9]{6,16})\/$/.exec(new URL(self.registration.scope).pathname)
  return match ? match[1] : ''
}

/** Raiz do painel: o próprio escopo, ou dois níveis acima dele quando o escopo é de um note (./n/<id>/) */
function panelRoot() {
  return noteId() ? new URL('../../', self.registration.scope).href : self.registration.scope
}

/** Endereço aberto pelo toque na notificação: o único lugar que monta essa URL (o painel, já no note certo e na lista de pedidos) */
function notificationUrl() {
  const id = noteId()
  return new URL(id ? `./#nota=${id}&pedido` : './#pedido', panelRoot()).href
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
      tag: noteId() ? `claude-${noteId()}` : 'claude', // um aviso por note: o de um PC não troca o do outro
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
        if (client.url.startsWith(panelRoot()) && 'focus' in client) {
          client.postMessage(noteId() ? { t: 'pedido', note: noteId() } : { t: 'pedido' }) // app aberto: abre o note certo e lê a lista na hora
          return client.focus()
        }
      }
      return self.clients.openWindow(target)
    }),
  )
})
