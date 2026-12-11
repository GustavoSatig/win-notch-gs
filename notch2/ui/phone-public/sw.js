// Service worker mínimo: só existe para a PWA ser instalável. Não guarda nada em cache (o estado do PC é sempre ao vivo e fica fora de qualquer cache).
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
