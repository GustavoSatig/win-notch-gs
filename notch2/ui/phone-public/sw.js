// Service worker do celular. Sem cache (o estado do PC é sempre ao vivo e fica fora de qualquer cache): serve para a PWA ser
// instalável e para receber o push "Claude precisa de você". O payload do push é só { t: 'claude', n, p, id? } (quantos pedidos, o
// projeto e, só quando há UM pedido de permissão, o id opaco dele); nunca traz ferramenta, alvo nem conversa: isso só aparece depois
// de abrir o app (com o token).
// Painel de notes: este mesmo arquivo é registrado uma vez por note. O note do painel (o do endereço aberto) usa o escopo da raiz;
// os outros usam ./n/<id>/ (nenhuma página mora ali: o escopo só separa as inscrições e diz de qual note veio o aviso).
// Notes guardados pelo app (IndexedDB, mesma origem e mesmo nível de segurança do localStorage): { id, host, label, token } por note.
// O app grava a lista inteira a cada mudança (src/phone/sw-notes.ts, que repete DB_NAME, DB_VERSION e STORE); o note que sai do painel
// sai daqui junto. É dela que vêm o nome do note no título do aviso e o Bearer das respostas dadas pela própria notificação.
const DB_NAME = 'notch-phone'
const DB_VERSION = 1
const STORE = 'notes'
const ID_RE = /^[\w-]{1,64}$/
/** Endereço de note: `<máquina>.<tailnet>.ts.net[:8443]` ou, só em teste local, `127.0.0.1:<porta>` (o token só vai para um destes) */
const NOTE_HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.ts\.net(?::8443)?|127\.0\.0\.1:\d{1,5})$/
const ANSWER_TIMEOUT_MS = 8000
const TITLE = 'Claude precisa de você'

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

/** Um aviso por note: o de um PC não troca o do outro */
const notificationTag = () => (noteId() ? `claude-${noteId()}` : 'claude')

/** Notes que o app guardou (lista vazia se não há IndexedDB, banco ou dado: o aviso sai sem nome e sem ações) */
function readNotes() {
  return new Promise((resolve) => {
    try {
      const open = self.indexedDB.open(DB_NAME, DB_VERSION)
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE, { keyPath: 'id' })
      }
      open.onerror = () => resolve([])
      open.onsuccess = () => {
        const db = open.result
        const done = (list) => {
          db.close()
          resolve(list)
        }
        try {
          const all = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
          all.onsuccess = () => done(Array.isArray(all.result) ? all.result : [])
          all.onerror = () => done([])
        } catch {
          done([])
        }
      }
    } catch {
      resolve([])
    }
  })
}

/** O note deste registro: o do escopo ./n/<id>/ pelo id, o da raiz pelo endereço da própria página. null = o app ainda não o guardou */
async function thisNote() {
  const id = noteId()
  const host = new URL(self.registration.scope).host
  const found = (await readNotes()).find((n) => n && typeof n.host === 'string' && (id ? n.id === id : n.host === host))
  if (!found || !NOTE_HOST_RE.test(found.host)) return null
  return { host: found.host, label: typeof found.label === 'string' ? found.label.slice(0, 40) : '', token: typeof found.token === 'string' ? found.token : '' }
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
  const requestId = typeof data.id === 'string' && ID_RE.test(data.id) ? data.id : ''
  const body = count > 1 ? `${count} pedidos esperando você` : project ? `${project}: um pedido esperando você` : 'Um pedido esperando você'
  // userVisibleOnly: todo push mostra uma notificação; a mesma "tag" troca a anterior em vez de empilhar
  event.waitUntil(
    thisNote().then((note) => {
      // Permitir/Negar na própria notificação: um pedido de permissão só (a ponte só põe o id nesse caso) e o Bearer do note guardado
      const answerable = count === 1 && requestId !== '' && note !== null && note.token !== ''
      const options = { body, tag: notificationTag(), renotify: true, icon: './icon-192.png', data: { id: answerable ? requestId : '' } }
      if (answerable) options.actions = [{ action: 'allow', title: 'Permitir' }, { action: 'deny', title: 'Negar' }]
      return self.registration.showNotification(note && note.label ? `${note.label} · ${TITLE}` : TITLE, options)
    }),
  )
})

/** Responde o pedido direto da notificação (POST /api/claude/answer com o Bearer do note). Qualquer falha vira "Não deu: abra o app" */
async function answerFromNotification(decision, requestId) {
  const note = await thisNote()
  let sent = false
  if (note && note.token) {
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), ANSWER_TIMEOUT_MS)
    try {
      const scheme = note.host.startsWith('127.0.0.1:') ? 'http' : 'https'
      const res = await self.fetch(`${scheme}://${note.host}/api/claude/answer`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${note.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: requestId, decision }),
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: abort.signal,
      })
      sent = res.status === 200
    } catch {
      sent = false
    } finally {
      clearTimeout(timer)
    }
  }
  if (sent) return
  await self.registration.showNotification('Não deu: abra o app', {
    body: note && note.label ? `${note.label}: o pedido do Claude continua esperando você` : 'O pedido do Claude continua esperando você',
    tag: notificationTag(),
    renotify: true,
    icon: './icon-192.png',
    data: { id: '' },
  })
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const requestId = event.notification.data && event.notification.data.id
  if ((event.action === 'allow' || event.action === 'deny') && typeof requestId === 'string' && ID_RE.test(requestId)) {
    event.waitUntil(answerFromNotification(event.action, requestId))
    return
  }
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
