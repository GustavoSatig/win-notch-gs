// Service worker do celular. Duas funções: (1) guardar a cópia do app (HTML, JS, CSS, ícones e manifesto da build) para a PWA abrir
// mesmo com o note de origem desligado; (2) receber o push "Claude precisa de você". O estado do PC é sempre ao vivo: nenhuma resposta
// de /api (nem de outro endereço) passa por aqui nem é guardada. O payload do push é só { t: 'claude', n, p, id? } (quantos pedidos, o
// projeto e, só quando há UM pedido de permissão, o id opaco dele); nunca traz ferramenta, alvo nem conversa: isso só aparece depois
// de abrir o app (com o token). O outro push é { t: 'clip' }: o PC deixou um texto para este celular copiar (botão no notch); o aviso diz só
// "Texto do PC" e nunca traz o texto nem o tamanho: o texto só chega pelo app, com o token, e uma vez.
// Parecido é { t: 'file' }: o PC deixou um arquivo para baixar; o aviso diz só "Arquivo do PC" (nunca o nome nem o tamanho): o arquivo só sai pelo app, com o token, uma vez.
// O terceiro é { t: 'done', p }: o Modo fino do notch avisa que uma sessão do Claude terminou. O aviso diz "Claude terminou" e, no máximo, o
// nome do projeto (p, até 40 caracteres); nunca resumo nem texto da sessão, e sem botões. Tocar nele só abre o painel (no note certo).
// O quarto é { t: 'test' }: o aviso de teste do cartão de Ajustes (só vai para quem declarou PUSH_LEVEL 2 ou mais); diz "Aviso de teste" e nada mais.
// Nível do service worker (PUSH_LEVEL): a página pergunta por MessageChannel { t: 'level' } e a ponte guarda o valor na inscrição (campo v), para só mandar
// ao aparelho os tipos de push que ele entende. 1 = sem resposta (versão antiga); 2 = entende o aviso de teste e recria a inscrição sozinho (pushsubscriptionchange);
// 3 = entende { t: 'clear', r }: o PC avisa que o pedido do aviso já foi respondido (por outro aparelho ou no PC) e nada mais espera. Quando este arquivo é trocado por uma versão de nível maior,
// ele mesmo entrega o nível novo à ponte ao ativar (reportLevel), sem esperar o app abrir.
// Destino do toque: o push do pedido leva `r` (id opaco do pedido mais recente) e o de "terminou" leva `s` (16 hex da sessão); os dois ficam em notification.data e vão na URL
// (#pedido=<r>, #sessao=<s>, com #nota=<id> nos outros notes) e na mensagem à página ({ t: 'pedido', r } / { t: 'done', s }). Fora do formato ou ausente = como antes.
// Texto do aviso: o push continua levando só ids opacos. Com `r` ou `s` e o ajuste "Mostrar o conteúdo nos avisos" ligado (padrão), o aviso de hoje sai na hora e este arquivo busca o
// texto na ponte (GET /api/notice, com o Bearer do note, prazo de 2,5 s). Resposta boa troca o aviso; resposta tardia (até 8 s no total) troca só se o mesmo aviso ainda está na bandeja
// (quem dispensou não o vê voltar). Ponte antiga, erro, 401/404 ou ajuste desligado = o texto de hoje. Todo push mostra um aviso, nunca fica sem. Comando perigoso ou cortado nunca leva Permitir.
// App aberto e visível: o aviso sai sem som e a página recebe { t: 'notice', kind, note?, r?|s?, title, line } para mostrar uma faixa (e fechar o aviso). 4 ou mais "terminou" viram um aviso só.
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
const CLIP_TITLE = 'Texto do PC'
const DONE_TITLE = 'Claude terminou'
const FILE_TITLE = 'Arquivo do PC'
const TEST_TITLE = 'Aviso de teste'
const DANGER_TITLE = 'Comando perigoso'
const DONE_ERROR_TITLE = 'Claude parou com erro'
const GONE_BODY = 'Já foi respondido'
/** O aviso de um pedido que o PC deu por respondido (push 'clear') quando não há outro aviso para ficar na bandeja */
const CLEARED_BODY = 'Respondido no PC'
/** Prazo da busca do texto do aviso: passou, sai o aviso de hoje (a resposta que chegar até NOTICE_TOTAL_MS ainda o troca) */
const NOTICE_TIMEOUT_MS = 2500
const NOTICE_TOTAL_MS = 8000
/** Quantas sessões terminadas na bandeja viram um aviso só, e quantos títulos ele lista */
const DONE_GROUP_FROM = 4
const DONE_GROUP_TITLES = 3
/** O que este service worker entende do push (ver o comentário do topo). Sobe a cada tipo novo de push */
const PUSH_LEVEL = 3

// ---------- Cópia do app (app shell) ----------
// O build da PWA (vite.phone.config.ts + tools/sw-shell.mjs) troca as DUAS linhas abaixo: a versão é o hash do conteúdo do build
// (mudou qualquer arquivo = sw.js diferente = o navegador instala o novo) e a lista tem todo arquivo do build (menos este). Cada linha
// fica inteira numa linha só: o build as acha por ela. Sem build (teste, dev) valem os valores de aqui.
const SHELL_VERSION = 'dev'
const SHELL_FILES = ['./']
const SHELL_PREFIX = 'notch-shell-'
const SHELL_CACHE = SHELL_PREFIX + SHELL_VERSION
/** Sem cópia inteira, sem resposta da rede neste tempo a navegação abre da cópia que houver (a resposta que chegar depois ainda atualiza a cópia) */
const NAVIGATION_TIMEOUT_MS = 3000
/** Com a cópia aberta na hora, a conferência em segundo plano desiste da rede neste tempo (o aparelho pode estar sem sinal) */
const REVALIDATE_TIMEOUT_MS = 10000
/** Arquivo com hash do conteúdo no nome (assets/phone-Dd1vk3x1.js): o nome muda quando o conteúdo muda, então o cache do navegador vale sem conferir */
const HASHED_RE = /(^|\/)assets\/[^/]+-[A-Za-z0-9_-]{8}\.[A-Za-z0-9]+$/
/** O que um arquivo da build pode ser (o servidor da ponte só serve estas extensões); qualquer outra coisa nunca é guardada */
const STATIC_FILE_RE = /\.(?:js|css|png|svg|ico|woff2|webmanifest)$/
/** Busca na cópia: o endereço e o cabeçalho Vary não contam (a ponte serve o mesmo arquivo para todo mundo) */
const MATCH = { ignoreSearch: true, ignoreVary: true }
const TIMED_OUT = Symbol('timeout')

/** CacheStorage, ou null onde ele não existe (a cópia some, o resto segue como era) */
const cacheStorage = () => (self.caches && typeof self.caches.open === 'function' ? self.caches : null)

/** Endereço do documento do app neste escopo: a chave da cópia do HTML (abrir "/", "/index.html" ou "/?x" é o mesmo documento) */
const shellRoot = () => new URL('./', self.registration.scope).href

/** Caminho do pedido dentro do escopo ('' = a raiz, 'assets/x.js'); null = outra origem, fora do escopo ou endereço que não decodifica */
function scopedPath(url) {
  const scope = new URL(self.registration.scope)
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null
  try {
    return decodeURIComponent(url.pathname.slice(scope.pathname.length))
  } catch {
    return null
  }
}

/**
 * O que é este pedido para a cópia: 'shell' (navegar para o documento do app), 'asset' (arquivo estático da build) ou null (não é da
 * cópia: outro endereço, /api, o próprio sw.js, POST...). Só GET da própria origem; /api nunca, nem como arquivo.
 */
function classify(request) {
  if (request.method !== 'GET') return null
  let url
  try {
    url = new URL(request.url)
  } catch {
    return null
  }
  const rel = scopedPath(url)
  if (rel === null || /(^|\/)api(\/|$)/.test(rel) || rel === 'sw.js') return null
  if (request.mode === 'navigate') return rel === '' || rel === 'index.html' ? 'shell' : null
  return STATIC_FILE_RE.test(rel) ? 'asset' : null
}

/** Chave de um arquivo estático na cópia: o endereço sem consulta nem fragmento */
function assetKey(request) {
  const url = new URL(request.url)
  url.search = ''
  url.hash = ''
  return url.href
}

const CONNECT_SRC_RE = /(?:^|;)\s*connect-src\b/i
const cspOf = (response) => response.headers.get('Content-Security-Policy') || ''

/**
 * Resposta a guardar do documento do app (`copy` já é um clone: ninguém mais lê o corpo). O CSP do servidor só traz `connect-src`
 * (o que deixa a página chamar os outros notes da tailnet) depois que a ponte descobre o nome da máquina; se este HTML veio sem e a
 * cópia anterior tinha, guarda com o CSP da anterior. Sem isso, um HTML pego logo na partida da ponte tiraria os outros notes do app aberto da cópia.
 */
function withKnownCsp(copy, previous) {
  if (!previous || CONNECT_SRC_RE.test(cspOf(copy)) || !CONNECT_SRC_RE.test(cspOf(previous))) return copy
  const headers = new Headers(copy.headers)
  headers.set('Content-Security-Policy', cspOf(previous))
  return new Response(copy.body, { status: copy.status, statusText: copy.statusText, headers })
}

/** Guarda o documento do app (resposta que pode ser consumida: passe um clone) */
async function storeShell(cache, copy) {
  const key = shellRoot()
  await cache.put(key, withKnownCsp(copy, await cache.match(key, MATCH)))
}

/** Só resposta boa e direta vira cópia (erro de servidor, 404 e redirecionamento não) */
const usable = (response) => !!response && response.ok && !response.redirected

/** Espera `promise` (que nunca rejeita) por no máximo `ms` */
function withTimeout(promise, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(TIMED_OUT), ms)
    promise.then((value) => {
      clearTimeout(timer)
      resolve(value)
    })
  })
}

/** Chave de cada arquivo da build na cópia desta versão (a raiz é o HTML do app) */
const shellKeys = () => SHELL_FILES.map((file) => (new URL(file, self.registration.scope).href === shellRoot() ? shellRoot() : assetKey({ url: new URL(file, self.registration.scope).href })))

/**
 * A cópia do HTML, mas só se a cópia da versão estiver INTEIRA (o HTML e todos os arquivos da build). Cópia faltando pedaço (instalação
 * interrompida, armazenamento limpo pelo sistema) não abre na hora: mostraria um app sem seus arquivos. Devolve null nesse caso.
 */
async function completeShell(cache) {
  if (typeof cache.keys !== 'function') return null
  const have = new Set((await cache.keys()).map((request) => request.url))
  if (!shellKeys().every((key) => have.has(key))) return null
  return (await cache.match(shellRoot(), MATCH)) || null
}

/** Mesmo corpo? (compara o texto: o HTML do app é pequeno) */
async function sameBody(a, b) {
  const [x, y] = await Promise.all([a.text(), b.text()])
  return x === y
}

/**
 * Conferência em segundo plano depois de abrir da cópia: busca o HTML na rede. Corpo IGUAL ao da cópia = mesma versão: só o cabeçalho
 * (CSP, com o connect-src) pode ter mudado, e a cópia o recebe. Corpo DIFERENTE = versão nova do app: NÃO entra na cópia (misturaria o HTML
 * novo com os arquivos velhos); pede ao navegador que confira o sw.js, que instala a versão nova inteira e assume (e a página recarrega sozinha).
 * Sem rede, com erro ou sem resposta: nada muda (a cópia continua valendo).
 */
async function revalidateShell(event, cache, current) {
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(REVALIDATE_TIMEOUT_MS) : undefined
  const fresh = await self.fetch(event.request, signal ? { signal } : undefined).catch(() => null)
  if (!usable(fresh)) return
  if (await sameBody(fresh.clone(), current)) await storeShell(cache, fresh)
  else if (self.registration && typeof self.registration.update === 'function') await self.registration.update().catch(() => {})
}

/**
 * Abrir o app: com a cópia inteira, abre dela NA HORA (sem esperar a rede) e confere a rede em segundo plano (revalidateShell).
 * Sem cópia inteira, é a rede primeiro (networkFirst).
 */
async function shellResponse(event) {
  const cache = await cacheStorage().open(SHELL_CACHE)
  const cached = await completeShell(cache)
  if (!cached) return networkFirst(event, cache)
  event.waitUntil(revalidateShell(event, cache, cached.clone()).catch(() => {}))
  return cached
}

/**
 * Rede primeiro (a cópia é atualizada a cada resposta boa). Sem rede, com erro da ponte (502 do serve com o PC no ar e
 * a ponte fora, 404...) ou sem resposta em 3 s, abre da cópia que houver; a resposta que chegar depois do prazo ainda atualiza a cópia.
 */
async function networkFirst(event, cache) {
  const network = self.fetch(event.request).then(
    (response) => response,
    () => null,
  )
  const first = await withTimeout(network, NAVIGATION_TIMEOUT_MS)
  if (first !== TIMED_OUT && usable(first)) {
    event.waitUntil(storeShell(cache, first.clone()).catch(() => {}))
    return first
  }
  const cached = await cache.match(shellRoot(), MATCH)
  if (first === TIMED_OUT) {
    if (cached) {
      event.waitUntil(network.then((late) => (usable(late) ? storeShell(cache, late) : undefined)).catch(() => {}))
      return cached
    }
    const late = await network // sem cópia não há o que fazer: espera a rede
    if (usable(late)) event.waitUntil(storeShell(cache, late.clone()).catch(() => {}))
    return late || Response.error()
  }
  return cached || first || Response.error()
}

/** Arquivo da build: a cópia primeiro (o nome leva o hash do conteúdo); o que não está nela vem da rede e entra para a próxima vez */
async function assetResponse(event) {
  const cache = await cacheStorage().open(SHELL_CACHE)
  const key = assetKey(event.request)
  const hit = await cache.match(key, MATCH)
  if (hit) return hit
  const response = await self.fetch(event.request)
  if (usable(response) && response.type !== 'opaque') event.waitUntil(cache.put(key, response.clone()).catch(() => {}))
  return response
}

/** Instalação: baixa a build inteira para a cópia da versão. Qualquer arquivo que falhe derruba a instalação (a versão velha, com a cópia dela inteira, continua valendo) */
async function precacheShell() {
  const storage = cacheStorage()
  if (!storage) return
  const cache = await storage.open(SHELL_CACHE)
  await Promise.all(
    SHELL_FILES.map(async (file) => {
      const url = new URL(file, self.registration.scope).href
      // Arquivo com hash no nome pode vir do cache do navegador (imutável: a primeira abertura não baixa o JS duas vezes); o resto sempre do servidor
      const response = await self.fetch(HASHED_RE.test(new URL(url).pathname) ? new Request(url) : new Request(url, { cache: 'reload' }))
      if (!usable(response)) throw new Error('arquivo do app indisponível')
      if (url === shellRoot()) await storeShell(cache, response)
      else await cache.put(assetKey({ url }), response)
    }),
  )
}

/** Ativação: apaga a cópia das versões antigas (cada versão tem a sua, nunca se misturam) */
async function dropOldShells() {
  const storage = cacheStorage()
  if (!storage || typeof storage.keys !== 'function') return
  for (const name of await storage.keys()) if (name.startsWith(SHELL_PREFIX) && name !== SHELL_CACHE) await storage.delete(name)
}

// Só o registro do note do painel (escopo da raiz) guarda cópia e atende os pedidos do app; os registros ./n/<id>/ são só do aviso.
// skipWaiting só depois da cópia pronta: versão nova entra em vigor na hora, sem esperar o app fechar, e uma instalação que falha não troca nada
self.addEventListener('install', (event) => {
  if (noteId()) return self.skipWaiting()
  event.waitUntil(precacheShell().then(() => self.skipWaiting()))
})
self.addEventListener('activate', (event) => {
  const ready = (noteId() ? Promise.resolve() : dropOldShells()).then(() => self.clients.claim())
  event.waitUntil(ready)
  // entrega o nível novo à ponte DEPOIS de assumir, fora do waitUntil: a ativação (e com ela os pedidos do app) não espera a rede
  ready.then(() => reportLevel()).catch(() => {})
})
self.addEventListener('fetch', (event) => {
  // Compartilhar do Android: o ÚNICO POST que passa por aqui é `./compartilhar` (Share Target); o que veio fica no IndexedDB `notch-share` e a página abre
  if (!noteId() && isShareRequest(event.request)) return event.respondWith(receiveShare(event.request))
  if (noteId() || !cacheStorage()) return
  const kind = classify(event.request)
  if (kind) event.respondWith(kind === 'shell' ? shellResponse(event) : assetResponse(event))
})

// ---------- Compartilhar do Android (Share Target) ----------
// O manifesto manda o POST multipart de ./compartilhar. Aqui só se guarda { at, title, text, url, files: File[] } (um registro, store `pending` do banco
// `notch-share`: nomes repetidos de src/phone/share-logic.ts) e responde 303 para a página, que escolhe o note e manda. Nada sai daqui para a rede.
const SHARE_DB = 'notch-share'
const SHARE_STORE = 'pending'
const SHARE_KEY = 'one'
const SHARE_FILES_MAX = 10
const SHARE_TEXT_MAX = 8000

function isShareRequest(request) {
  if (request.method !== 'POST') return false
  try {
    return scopedPath(new URL(request.url)) === 'compartilhar'
  } catch {
    return false
  }
}

function putShare(record) {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('sem IndexedDB'))
    const open = indexedDB.open(SHARE_DB, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(SHARE_STORE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(SHARE_STORE, 'readwrite')
      tx.objectStore(SHARE_STORE).put(record, SHARE_KEY)
      tx.oncomplete = () => (db.close(), resolve(undefined))
      tx.onerror = tx.onabort = () => (db.close(), reject(tx.error))
    }
  })
}

const shareText = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '')

async function receiveShare(request) {
  const back = (hash) => Response.redirect(new URL('./#' + hash, self.registration.scope).href, 303)
  try {
    const form = await request.formData()
    const files = form.getAll('files').filter((f) => typeof File !== 'undefined' && f instanceof File).slice(0, SHARE_FILES_MAX)
    await putShare({ at: Date.now(), title: shareText(form.get('title'), 500), text: shareText(form.get('text'), SHARE_TEXT_MAX), url: shareText(form.get('url'), 2100), files })
    return back('compartilhar')
  } catch {
    return back('compartilhar=erro')
  }
}

/** Id do note deste registro, tirado do escopo ./n/<id>/ ('' = o note do painel, escopo da raiz) */
function noteId() {
  const match = /\/n\/([a-z0-9]{6,16})\/$/.exec(new URL(self.registration.scope).pathname)
  return match ? match[1] : ''
}

/** Raiz do painel: o próprio escopo, ou dois níveis acima dele quando o escopo é de um note (./n/<id>/) */
function panelRoot() {
  return noteId() ? new URL('../../', self.registration.scope).href : self.registration.scope
}

/**
 * Endereço aberto pelo toque na notificação: o único lugar que monta essa URL (o painel, já no note certo; na lista de pedidos, ou na faixa
 * do texto do PC quando o aviso é de texto, ou na do arquivo do PC quando é de arquivo). `part` é 'pedido', 'area', 'arquivo' ou, no aviso de "terminou", '' (só o painel, sem abrir pedido, texto nem arquivo).
 */
function notificationUrl(part, value = '') {
  const id = noteId()
  if (part === '') return new URL(id ? `./#nota=${id}` : './', panelRoot()).href
  const piece = value ? `${part}=${value}` : part // pedido=<id do pedido> · sessao=<16 hex da sessão>
  return new URL(id ? `./#nota=${id}&${piece}` : `./#${piece}`, panelRoot()).href
}

/** Id de pedido ou chave de sessão que veio no push/aviso: só no formato da ponte (opacos); outra coisa vale como ausente */
const noticeRequestId = (value) => (typeof value === 'string' && ID_RE.test(value) ? value : '')
const noticeSessionKey = (value) => (typeof value === 'string' && /^[0-9a-f]{16}$/.test(value) ? value : '')

/** Um aviso por note: o de um PC não troca o do outro */
const notificationTag = () => (noteId() ? `claude-${noteId()}` : 'claude')
/** O aviso de texto do PC tem a própria tag por note: um texto novo troca o anterior sem apagar o aviso do Claude */
const clipTag = () => (noteId() ? `clip-${noteId()}` : 'clip')
/** O aviso de "terminou" também: não apaga o pedido do Claude que ainda espera */
const doneTag = () => (noteId() ? `done-${noteId()}` : 'done')
/** E o de arquivo do PC: um arquivo novo troca o aviso do anterior */
const fileTag = () => (noteId() ? `file-${noteId()}` : 'file')
/** Cada sessão que terminou tem o seu aviso (a chave opaca `s` entra na tag); o aviso que junta várias tem tag própria */
const doneSessionTag = (key) => (noteId() ? `done-${noteId()}-${key}` : `done-${key}`)
const doneGroupTag = () => (noteId() ? `done-${noteId()}-todas` : 'done-todas')
/** O aviso de teste tem a própria tag: repetir o teste troca o anterior */
const testTag = () => (noteId() ? `test-${noteId()}` : 'test')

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
  return {
    host: found.host,
    label: typeof found.label === 'string' ? found.label.slice(0, 40) : '',
    token: typeof found.token === 'string' ? found.token : '',
    // ajustes do aparelho para este note (src/phone/sw-notes.ts): wantPush === false = ele desligou os avisos (não recriar inscrição); noticeText === false = sem texto nos avisos
    wantPush: found.wantPush === false ? false : found.wantPush === true ? true : undefined,
    noticeText: found.noticeText !== false,
  }
}

// A página pergunta o nível do service worker (src/phone/panel-push.ts): resposta pela porta que ela mandou, sem dado nenhum
self.addEventListener('message', (event) => {
  const data = event.data
  if (data && data.t === 'level' && event.ports && event.ports[0]) event.ports[0].postMessage({ level: PUSH_LEVEL })
})

/** Chamada à ponte do note com o Bearer dele (só para endereço de note validado, sem seguir redirecionamento, sem cookie, com prazo) */
async function bridgeFetch(note, path, init = {}, timeoutMs = ANSWER_TIMEOUT_MS) {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  try {
    const scheme = note.host.startsWith('127.0.0.1:') ? 'http' : 'https'
    return await self.fetch(`${scheme}://${note.host}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${note.token}`, ...(init.headers || {}) },
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: abort.signal,
    })
  } finally {
    clearTimeout(timer)
  }
}

/** Base64 URL (chave VAPID da ponte) em bytes; null se não for */
function keyBytes(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]{20,200}$/.test(text)) return null
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0))
}

/**
 * O navegador trocou ou encerrou a inscrição de push (o Chrome faz isso de tempos em tempos): cria outra com a mesma chave VAPID e entrega à ponte.
 * Só se o aparelho não desligou os avisos deste note. Qualquer falha fica quieta: a próxima abertura do app (syncPush) refaz.
 */
async function renewSubscription(event) {
  const note = await thisNote()
  if (!note || !note.token || note.wantPush === false) return
  try {
    let sub = event.newSubscription || null
    if (!sub) {
      let key = event.oldSubscription && event.oldSubscription.options ? event.oldSubscription.options.applicationServerKey : null
      if (!key) {
        const res = await bridgeFetch(note, '/api/push/key')
        const body = res.status === 200 ? await res.json() : null
        key = body ? keyBytes(body.key) : null
      }
      if (!key) return
      sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    }
    const json = sub.toJSON()
    await bridgeFetch(note, '/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys, v: PUSH_LEVEL }) })
  } catch {
    // sem rede ou sem a ponte agora: o app refaz ao abrir
  }
}
self.addEventListener('pushsubscriptionchange', (event) => event.waitUntil(renewSubscription(event)))

/**
 * Versão nova deste arquivo (nível maior): a inscrição que a ponte já tem deste aparelho passa a declarar o nível novo, sem esperar o app abrir (é o nível que decide se a ponte manda
 * os pushes mais novos). Só mexe em inscrição que a ponte dá como ligada ('on', não 'lost') e só para subir o nível; sem token, sem inscrição, com os avisos desligados ou sem a ponte: nada.
 */
async function reportLevel() {
  const note = await thisNote()
  if (!note || !note.token || note.wantPush === false) return
  try {
    const sub = await self.registration.pushManager.getSubscription()
    if (!sub) return
    const res = await bridgeFetch(note, '/api/push/status')
    const status = res.status === 200 ? await res.json() : null
    if (!status || status.state !== 'on' || !Number.isInteger(status.level) || status.level >= PUSH_LEVEL) return
    const json = sub.toJSON()
    await bridgeFetch(note, '/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys, v: PUSH_LEVEL }) })
  } catch {
    // sem rede ou sem a ponte agora: o app entrega o nível ao abrir
  }
}

// ---------- Texto do aviso (GET /api/notice) ----------
// O texto vem da ponte, com o Bearer do note, só depois do push (que leva ids opacos) e só vai para o aviso: nada dele é guardado aqui, e nada vai a log.

/** Uma linha só: controle e quebra viram espaço, espaços repetidos viram um, corta em `max` com reticências */
function oneLine(value, max) {
  const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim() : ''
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** Confere o corpo de /api/notice (a ponte pode ser de outra versão); fora do formato = null */
function parseNoticeBody(json) {
  if (!json || typeof json !== 'object') return null
  if (json.kind === 'request') {
    if (json.state === 'gone') return { kind: 'request', state: 'gone' }
    const request = json.request
    const title = oneLine(json.title, 60)
    if (json.state !== 'open' || !request || typeof request !== 'object' || !title) return null
    return {
      kind: 'request',
      state: 'open',
      n: Number.isInteger(json.n) && json.n > 1 ? Math.min(json.n, 99) : 1,
      title,
      line: oneLine(json.line, 140),
      id: typeof request.id === 'string' ? request.id : '',
      permission: request.kind === 'permission',
      danger: !!request.danger,
      cut: request.cut === true,
    }
  }
  if (json.kind === 'session') {
    if (json.state === 'gone') return { kind: 'session', state: 'gone' }
    if (json.state !== 'open') return null
    return { kind: 'session', state: 'open', project: oneLine(json.project, 40), title: oneLine(json.title, 100), summary: oneLine(json.summary, 220), error: json.error === true, working: json.working === true }
  }
  return null
}

/** Busca o texto do aviso (param 'r' = pedido, 's' = sessão). Nunca rejeita: qualquer falha (rede, prazo, 401, 404 de ponte antiga, corpo ruim) vira null */
async function fetchNoticeBody(note, param, value) {
  try {
    const res = await bridgeFetch(note, `/api/notice?${param}=${encodeURIComponent(value)}`, {}, NOTICE_TOTAL_MS)
    return res.status === 200 ? parseNoticeBody(await res.json()) : null
  } catch {
    return null
  }
}

/** Janelas do app abertas e visíveis agora (de qualquer note do painel). Sem elas, ou com erro, lista vazia */
async function visiblePages() {
  try {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    return windows.filter((client) => client.visibilityState === 'visible' && client.url.startsWith(panelRoot()))
  } catch {
    return []
  }
}

const withLabel = (note, heading) => (note && note.label ? `${note.label} · ${heading}` : heading)

/** Mostra um aviso { heading, options }. `quiet` = sem som e sem tocar de novo (app aberto, ou troca de um aviso que já está na bandeja) */
function showPlan(note, plan, quiet) {
  const options = quiet ? { ...plan.options, silent: true, renotify: false } : plan.options
  return self.registration.showNotification(withLabel(note, plan.heading), options)
}

/** App aberto: a página mostra a faixa do aviso (e depois o fecha). Mensagem `{ t: 'notice', kind, note?, r?|s?, title, line }` */
function tellPages(pages, field, key, plan) {
  const message = { t: 'notice', kind: field === 'r' ? 'request' : 'session', title: plan.heading, line: typeof plan.options.body === 'string' ? plan.options.body : '' }
  if (noteId()) message.note = noteId()
  if (key) message[field] = key
  for (const page of pages) {
    try {
      page.postMessage(message)
    } catch {
      // página que fechou agora: sem faixa
    }
  }
}

/** O aviso desta tag ainda está na bandeja e é do mesmo pedido/sessão (`field` = 'r' ou 's')? Quem o dispensou não o vê voltar */
async function stillShown(tag, field, key) {
  try {
    const list = await self.registration.getNotifications({ tag })
    return list.some((n) => n.data && n.data[field] === key)
  } catch {
    return false
  }
}

/**
 * Mostra o aviso de um push. `today(note)` = o aviso de hoje { heading, options }; `upgrade(note, notice)` = o aviso com o texto da ponte, ou null (usa o de hoje).
 * O de hoje sai na hora quando não há o que buscar (ajuste desligado, sem `r`/`s`, note sem token); com busca, espera até NOTICE_TIMEOUT_MS pelo texto. Sem resposta
 * nesse prazo sai o de hoje e a resposta que chegar até NOTICE_TOTAL_MS troca o mesmo aviso em silêncio, se ele ainda está na bandeja. Sempre sai um aviso.
 */
async function presentPush({ field, key, tag, today, upgrade, after }) {
  const note = await thisNote()
  const pages = await visiblePages()
  const quiet = pages.length > 0
  const search = key !== '' && note !== null && note.token !== '' && note.noticeText
  const lookup = search ? fetchNoticeBody(note, field, key) : Promise.resolve(null)
  const first = search ? await withTimeout(lookup, NOTICE_TIMEOUT_MS) : null
  const build = (notice) => {
    if (!notice || notice === TIMED_OUT) return null
    try {
      return upgrade(note, notice)
    } catch {
      return null
    }
  }
  const settle = async () => {
    if (!after) return
    try {
      await after(note)
    } catch {
      // sem bandeja para consultar: os avisos ficam como estão
    }
  }
  const plan = build(first) || today(note)
  try {
    await showPlan(note, plan, quiet)
  } catch {
    await showPlan(note, today(note), quiet) // o aviso com texto foi recusado pelo navegador: sai o de hoje (todo push mostra um aviso)
  }
  if (quiet) tellPages(pages, field, key, plan)
  await settle()
  if (first !== TIMED_OUT) return
  const late = build(await lookup)
  if (!late || !(await stillShown(tag, field, key))) return
  await showPlan(note, late, true)
  if (quiet) tellPages(pages, field, key, late)
  await settle()
}

/**
 * Push 'clear' ({ t: 'clear', r }): o pedido `r` já foi respondido. Todo push precisa mostrar um aviso, então:
 *  · há outro aviso deste registro na bandeja: o aviso do pedido é só fechado;
 *  · era o único: é trocado, em silêncio, por "Respondido no PC" sem botões (tocar nele abre o app);
 *  · o aviso do pedido já não estava lá: sai "Respondido no PC", em silêncio.
 * O aviso do pedido é o desta tag cujo `r` (ou `id`) é o pedido do push.
 */
async function clearRequestNotice(requestId) {
  const note = await thisNote()
  const tag = notificationTag()
  let shown = []
  try {
    shown = await self.registration.getNotifications()
  } catch {
    shown = []
  }
  const mine = requestId ? shown.filter((n) => n.tag === tag && n.data && (n.data.r === requestId || n.data.id === requestId)) : []
  const others = shown.filter((n) => !mine.includes(n))
  if (mine.length > 0 && others.length > 0) {
    for (const n of mine) n.close()
    return
  }
  await self.registration.showNotification(withLabel(note, TITLE), { body: CLEARED_BODY, tag, renotify: false, silent: true, icon: './icon-192.png', data: requestId ? { id: '', r: requestId } : { id: '' } })
}

const DONE_NO_TITLE = 'Uma sessão acabou'

/**
 * Vários "Claude terminou" na bandeja (DONE_GROUP_FROM ou mais, contando o que um aviso junto já somava) viram um só, com os títulos dos mais novos.
 * O aviso junto é mudo e não tem destino de sessão: tocar abre o painel.
 */
async function collapseDone(note) {
  const shown = (await self.registration.getNotifications()).filter((n) => n.data && n.data.kind === 'done')
  if (shown.length < 2) return
  let total = 0
  const titles = []
  for (const n of shown.slice().reverse()) {
    // o mais novo primeiro; num aviso junto cada linha é um título, no de uma sessão só a primeira (o resto é o resumo)
    const grouped = Number.isInteger(n.data.g) && n.data.g > 1
    total += grouped ? n.data.g : 1
    const lines = String(n.body || '').split('\n')
    for (const line of grouped ? lines : lines.slice(0, 1)) {
      const title = oneLine(line, 60)
      if (title && title !== DONE_NO_TITLE && !titles.includes(title) && titles.length < DONE_GROUP_TITLES) titles.push(title)
    }
  }
  if (total < DONE_GROUP_FROM) return
  const count = Math.min(total, 99)
  await self.registration.showNotification(withLabel(note, `${count} sessões terminaram`), {
    body: titles.join('\n') || 'Toque para abrir o painel',
    tag: doneGroupTag(),
    renotify: false,
    silent: true,
    icon: './icon-192.png',
    data: { kind: 'done', g: count },
  })
  for (const n of shown) if (n.tag !== doneGroupTag()) n.close()
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  if (!data || typeof data !== 'object') data = {} // payload "null" ou texto solto: vale como vazio (o aviso sai do mesmo jeito)
  if (data.t === 'clip') {
    event.waitUntil(
      thisNote().then((note) =>
        self.registration.showNotification(note && note.label ? `${note.label} · ${CLIP_TITLE}` : CLIP_TITLE, { body: 'Toque para copiar', tag: clipTag(), renotify: true, icon: './icon-192.png', data: { kind: 'clip' } }),
      ),
    )
    return
  }
  if (data.t === 'test') {
    // aviso de teste do cartão de Ajustes: só confirma que o aviso chega (sem projeto, pedido nem texto de sessão)
    event.waitUntil(
      thisNote().then((note) =>
        self.registration.showNotification(note && note.label ? `${note.label} · ${TEST_TITLE}` : TEST_TITLE, { body: 'Os avisos deste note estão chegando', tag: testTag(), renotify: true, icon: './icon-192.png', data: { kind: 'test' } }),
      ),
    )
    return
  }
  if (data.t === 'clear') {
    // o PC diz que o pedido do aviso já foi respondido e nada mais espera: só id opaco, nenhum texto
    event.waitUntil(clearRequestNotice(noticeRequestId(data.r)))
    return
  }
  if (data.t === 'file') {
    // o PC deixou um arquivo para baixar: o aviso diz só "Arquivo do PC"; nome, tamanho e o arquivo só chegam pelo app, com o token
    event.waitUntil(
      thisNote().then((note) =>
        self.registration.showNotification(note && note.label ? `${note.label} · ${FILE_TITLE}` : FILE_TITLE, { body: 'Toque para baixar', tag: fileTag(), renotify: true, icon: './icon-192.png', data: { kind: 'file' } }),
      ),
    )
    return
  }
  if (data.t === 'done') {
    // só o nome do projeto (sem caracteres de controle, até 40); o resto do payload nunca entra no aviso
    const project = typeof data.p === 'string' ? data.p.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) : ''
    const sessionKey = noticeSessionKey(data.s) // chave opaca da sessão: o toque abre o resumo dela
    const tag = sessionKey ? doneSessionTag(sessionKey) : doneTag() // cada sessão tem o seu aviso (sem chave, o de sempre: um só por note)
    const options = { body: project || DONE_NO_TITLE, tag, renotify: true, icon: './icon-192.png', data: sessionKey ? { kind: 'done', s: sessionKey } : { kind: 'done' } }
    event.waitUntil(
      presentPush({
        field: 's',
        key: sessionKey,
        tag,
        today: () => ({ heading: DONE_TITLE, options }),
        // com texto: o título da sessão e a primeira linha do resumo; com erro, só o título. Sessão que sumiu ou já voltou a trabalhar = o de hoje
        upgrade: (_note, notice) => {
          if (notice.kind !== 'session' || notice.state !== 'open' || notice.working) return null
          const title = notice.title || notice.project || project
          const body = notice.error ? title : [title, oneLine(notice.summary, 120)].filter(Boolean).join('\n')
          return { heading: notice.error ? DONE_ERROR_TITLE : DONE_TITLE, options: { ...options, body: body || options.body } }
        },
        after: collapseDone,
      }),
    )
    return
  }
  const count = Number.isInteger(data.n) && data.n > 1 ? Math.min(data.n, 99) : 1
  const project = typeof data.p === 'string' ? data.p.slice(0, 40) : ''
  const requestId = noticeRequestId(data.id)
  const latestId = noticeRequestId(data.r) // pedido mais recente: para onde o toque leva
  const body = count > 1 ? `${count} pedidos esperando você` : project ? `${project}: um pedido esperando você` : 'Um pedido esperando você'
  const tag = notificationTag()
  const buttons = [{ action: 'allow', title: 'Permitir' }, { action: 'deny', title: 'Negar' }]
  // userVisibleOnly: todo push mostra uma notificação; a mesma "tag" troca a anterior em vez de empilhar
  event.waitUntil(
    presentPush({
      field: 'r',
      key: latestId,
      tag,
      today: (note) => {
        // Permitir/Negar na própria notificação: um pedido de permissão só (a ponte só põe o id nesse caso) e o Bearer do note guardado
        const answerable = count === 1 && requestId !== '' && note !== null && note.token !== ''
        const options = { body, tag, renotify: true, icon: './icon-192.png', data: latestId ? { id: answerable ? requestId : '', r: latestId } : { id: answerable ? requestId : '' } }
        if (answerable) options.actions = buttons
        return { heading: TITLE, options }
      },
      // com texto: o que o pedido faz. Já respondido = o de hoje, mudo, dizendo isso. Permitir/Negar só no pedido de permissão que é o único, igual ao push e sem perigo nem corte
      upgrade: (note, notice) => {
        if (notice.kind !== 'request') return null
        const data = { id: '', r: latestId }
        if (notice.state === 'gone') return { heading: TITLE, options: { body: GONE_BODY, tag, renotify: false, silent: true, icon: './icon-192.png', data } }
        const single = notice.n === 1
        const answerable = single && count === 1 && requestId !== '' && notice.id === requestId && notice.permission && !notice.danger && !notice.cut && note.token !== ''
        if (answerable) data.id = requestId
        const options = { body: notice.line || body, tag, renotify: true, icon: './icon-192.png', data }
        if (answerable) options.actions = buttons
        return { heading: single && notice.danger ? DANGER_TITLE : notice.title, options }
      },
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
    data: { id: '', r: requestId }, // tocar nele abre o pedido que ficou esperando
  })
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const requestId = event.notification.data && event.notification.data.id
  const kind = event.notification.data && event.notification.data.kind
  if (kind !== 'done' && kind !== 'test' && (event.action === 'allow' || event.action === 'deny') && typeof requestId === 'string' && ID_RE.test(requestId)) {
    event.waitUntil(answerFromNotification(event.action, requestId))
    return
  }
  const message = kind === 'clip' ? 'area' : kind === 'file' ? 'arquivo' : kind === 'done' || kind === 'test' ? 'done' : 'pedido'
  const shown = event.notification.data || {}
  const latestId = message === 'pedido' ? noticeRequestId(shown.r) : ''
  const sessionKey = message === 'done' && kind === 'done' ? noticeSessionKey(shown.s) : ''
  const target = message === 'done' ? (sessionKey ? notificationUrl('sessao', sessionKey) : notificationUrl('')) : notificationUrl(message, latestId)
  const toPage = { t: message }
  if (noteId()) toPage.note = noteId()
  if (latestId) toPage.r = latestId
  if (sessionKey) toPage.s = sessionKey
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url.startsWith(panelRoot()) && 'focus' in client) {
          client.postMessage(toPage) // app aberto: abre o note certo, vai ao pedido (ou à sessão, ou ao texto do PC) na hora
          return client.focus()
        }
      }
      return self.clients.openWindow(target)
    }),
  )
})
