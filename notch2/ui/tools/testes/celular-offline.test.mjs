// Celular › Abrir com o note desligado: cópia do app no service worker (phone-public/sw.js), versão por hash do build (tools/sw-shell.mjs),
// último estado visto de cada note (src/phone/panel-seen.ts) e troca de versão (src/phone/sw-update.ts).
// Rodar (em notch2/ui): node --test tools/testes/celular-offline.test.mjs
import './ts.mjs'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const shellBuild = await import('../sw-shell.mjs')
const seenLib = await import('../../src/phone/panel-seen.ts')
const update = await import('../../src/phone/sw-update.ts')
const logic = await import('../../src/phone/phone-logic.ts')

const SW_SOURCE = readFileSync(fileURLToPath(new URL('../../phone-public/sw.js', import.meta.url)), 'utf8')
const ORIGIN = 'https://avell.tail1234.ts.net'
const CSP_BASE = "default-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
const CSP_NOTES = CSP_BASE + "; connect-src 'self' https://*.tail1234.ts.net https://*.tail1234.ts.net:8443"
const VERSION = 'abc123def456'
const FILES = ['assets/phone-A1.css', 'assets/phone-B2.js', 'icon-192.png', 'icon-512.png', 'index.html', 'manifest.webmanifest']

// ---------- ajudantes: CacheStorage, fetch e eventos de mentira ----------

/** CacheStorage de mentira que se comporta como o de verdade: put lê o corpo na hora, match devolve uma resposta nova a cada vez */
function fakeCaches() {
  const stores = new Map()
  const norm = (request, ignoreSearch) => {
    const url = new URL(typeof request === 'string' ? request : request.url)
    if (ignoreSearch) url.search = ''
    return url.href
  }
  return {
    stores,
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map())
      const map = stores.get(name)
      return {
        async match(request, options = {}) {
          const wanted = norm(request, options.ignoreSearch)
          for (const [key, saved] of map) if (norm(key, options.ignoreSearch) === wanted) return new Response(saved.body, { status: saved.status, statusText: saved.statusText, headers: saved.headers })
          return undefined
        },
        async put(request, response) {
          map.set(norm(request, false), { body: Buffer.from(await response.arrayBuffer()), status: response.status, statusText: response.statusText, headers: [...response.headers] })
        },
        async keys() {
          return [...map.keys()].map((url) => new Request(url))
        },
        async delete(request) {
          return map.delete(norm(request, false))
        },
      }
    },
    async keys() {
      return [...stores.keys()]
    },
    async delete(name) {
      return stores.delete(name)
    },
  }
}

const html = (body, csp = CSP_NOTES) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp } })
const js = (body) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/javascript' } })

/** Carrega o sw.js de verdade, já com a versão e a lista de arquivos do build trocadas, num escopo dado */
function loadShell({ scope = ORIGIN + '/', version = VERSION, files = FILES, fetch, caches = fakeCaches() } = {}) {
  const handlers = {}
  const calls = { skipWaiting: 0, claim: 0, update: 0 }
  const self = {
    addEventListener: (type, fn) => (handlers[type] = fn),
    skipWaiting: () => void calls.skipWaiting++,
    clients: { claim: () => void calls.claim++, matchAll: async () => [], openWindow: async () => {} },
    registration: { scope, showNotification: async () => {}, update: async () => void calls.update++ },
    fetch,
    caches,
  }
  new Function('self', shellBuild.injectShell(SW_SOURCE, version, files))(self)
  const cacheName = `notch-shell-${version}`
  /** Dispara um pedido e devolve { responded: a resposta dada ao app (ou null se o sw.js não atendeu), waits: o que ainda gravava } */
  const request = async (url, { method = 'GET', mode = 'cors' } = {}) => {
    const event = { request: { url, method, mode }, responded: null, waits: [], respondWith: (p) => (event.responded = Promise.resolve(p)), waitUntil: (p) => void event.waits.push(p) }
    handlers.fetch(event)
    const response = event.responded ? await event.responded : null
    await Promise.all(event.waits)
    return response
  }
  const lifecycle = async (type) => {
    let waited
    handlers[type]({ waitUntil: (p) => (waited = p) })
    await waited
  }
  const cachedUrls = async () => [...(caches.stores.get(cacheName)?.keys() ?? [])].sort()
  return { self, handlers, calls, caches, cacheName, request, lifecycle, cachedUrls }
}

const text = async (response) => (response ? response.text() : null)
const flush = () => new Promise((resolve) => setImmediate(resolve))

// ---------- cópia do app: sem cópia inteira, rede primeiro; cache sem rede; nunca /api ----------
// (Estes testes partem de uma cópia que só tem o HTML, ou seja, incompleta: o app não abre dela na hora. A cópia inteira é a seção seguinte.)

test('cópia do app: com rede, abre o app pela rede e guarda a cópia na hora', async () => {
  const sw = loadShell({ fetch: async () => html('NOVO') })
  const res = await sw.request(ORIGIN + '/', { mode: 'navigate' })
  assert.equal(await text(res), 'NOVO')
  assert.deepEqual(await sw.cachedUrls(), [ORIGIN + '/'])
  // abrir "/index.html" ou "/?x=1" é o mesmo documento: a chave da cópia é a raiz
  const other = await sw.request(ORIGIN + '/index.html?x=1', { mode: 'navigate' })
  assert.equal(await text(other), 'NOVO')
  assert.deepEqual(await sw.cachedUrls(), [ORIGIN + '/'])
})

test('cópia do app: sem rede (ou com o DNS falhando) abre da cópia guardada, com o CSP dela', async () => {
  let online = true
  const sw = loadShell({ fetch: async () => (online ? html('VERSAO-1') : Promise.reject(new TypeError('Failed to fetch'))) })
  await sw.request(ORIGIN + '/', { mode: 'navigate' })
  online = false
  const res = await sw.request(ORIGIN + '/', { mode: 'navigate' })
  assert.equal(await text(res), 'VERSAO-1')
  assert.equal(res.headers.get('content-security-policy'), CSP_NOTES, 'o CSP guardado deixa a página chamar os outros notes da tailnet (connect-src)')
  assert.match(res.headers.get('content-security-policy'), /connect-src 'self' https:\/\/\*\.tail1234\.ts\.net https:\/\/\*\.tail1234\.ts\.net:8443/)
})

test('cópia do app: erro da ponte (502 do serve com o PC no ar, 404) também abre da cópia; sem cópia mostra o erro que veio', async () => {
  let reply = () => html('BOA')
  const sw = loadShell({ fetch: async () => reply() })
  await sw.request(ORIGIN + '/', { mode: 'navigate' })
  for (const status of [502, 500, 404]) {
    reply = () => new Response('erro', { status })
    assert.equal(await text(await sw.request(ORIGIN + '/', { mode: 'navigate' })), 'BOA', `status ${status}`)
  }
  // erro não vira cópia: a boa continua lá
  assert.equal((await sw.caches.stores.get(sw.cacheName).get(ORIGIN + '/')).status, 200)
  // sem cópia nenhuma: a resposta de erro vai para o app (é o que o navegador mostraria sem service worker)
  const bare = loadShell({ fetch: async () => new Response('erro', { status: 502 }) })
  assert.equal((await bare.request(ORIGIN + '/', { mode: 'navigate' })).status, 502)
  assert.deepEqual(await bare.cachedUrls(), [])
  // sem cópia e sem rede: erro de rede, igual ao navegador sem service worker
  const dead = loadShell({ fetch: async () => Promise.reject(new TypeError('x')) })
  assert.equal((await dead.request(ORIGIN + '/', { mode: 'navigate' })).type, 'error')
})

test('cópia do app: sem resposta em 3 s abre da cópia, e a resposta que chegar depois ainda atualiza a cópia', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    let release
    let slow = false
    const sw = loadShell({ fetch: () => (slow ? new Promise((resolve) => (release = resolve)) : Promise.resolve(html('ANTIGA'))) })
    await sw.request(ORIGIN + '/', { mode: 'navigate' })
    slow = true
    const event = { request: { url: ORIGIN + '/', method: 'GET', mode: 'navigate' }, responded: null, waits: [], respondWith: (p) => (event.responded = Promise.resolve(p)), waitUntil: (p) => void event.waits.push(p) }
    sw.handlers.fetch(event)
    await flush()
    mock.timers.tick(2900)
    await flush()
    let settled = false
    event.responded.then(() => (settled = true))
    await flush()
    assert.equal(settled, false, 'antes dos 3 s ainda espera a rede')
    mock.timers.tick(100)
    assert.equal(await text(await event.responded), 'ANTIGA', 'passou de 3 s: cópia')
    release(html('NOVA'))
    await Promise.all(event.waits)
    assert.equal(sw.caches.stores.get(sw.cacheName).get(ORIGIN + '/').body.toString(), 'NOVA', 'a cópia ficou com a resposta que chegou atrasada')
    // sem cópia, 3 s não adianta: espera a rede
    const first = loadShell({ fetch: () => new Promise((resolve) => (release = resolve)) })
    const pending = first.request(ORIGIN + '/', { mode: 'navigate' })
    await flush()
    mock.timers.tick(5000)
    release(html('DEMOROU'))
    assert.equal(await text(await pending), 'DEMOROU')
  } finally {
    mock.timers.reset()
  }
})

test('cópia do app: o CSP guardado não perde o connect-src quando o HTML novo vem sem ele (ponte recém-aberta, nome da máquina ainda desconhecido)', async () => {
  let reply = html('V1', CSP_NOTES)
  const sw = loadShell({ fetch: async () => reply.clone() })
  await sw.request(ORIGIN + '/', { mode: 'navigate' })
  // a rede responde HTML sem connect-src: o app desse momento recebe o que a ponte mandou, a cópia guarda o CSP bom e o HTML novo
  reply = html('V2', CSP_BASE)
  const live = await sw.request(ORIGIN + '/', { mode: 'navigate' })
  assert.equal(live.headers.get('content-security-policy'), CSP_BASE)
  sw.self.fetch = async () => Promise.reject(new TypeError('x'))
  const offline = await sw.request(ORIGIN + '/', { mode: 'navigate' })
  assert.equal(await text(offline), 'V2')
  assert.equal(offline.headers.get('content-security-policy'), CSP_NOTES)
  // connect-src novo (outra tailnet) vale: não fica preso ao antigo
  const other = CSP_BASE + "; connect-src 'self' https://*.tail9999.ts.net https://*.tail9999.ts.net:8443"
  sw.self.fetch = async () => html('V3', other)
  await sw.request(ORIGIN + '/', { mode: 'navigate' })
  sw.self.fetch = async () => Promise.reject(new TypeError('x'))
  assert.equal((await sw.request(ORIGIN + '/', { mode: 'navigate' })).headers.get('content-security-policy'), other)
  // primeira cópia já sem connect-src: guarda como veio (o próximo HTML bom conserta)
  const fresh = loadShell({ fetch: async () => html('X', CSP_BASE) })
  await fresh.request(ORIGIN + '/', { mode: 'navigate' })
  fresh.self.fetch = async () => Promise.reject(new TypeError('x'))
  assert.equal((await fresh.request(ORIGIN + '/', { mode: 'navigate' })).headers.get('content-security-policy'), CSP_BASE)
})

test('cópia do app: arquivos da build saem da cópia primeiro; o que falta vem da rede e entra para a próxima vez', async () => {
  let online = true
  let fetches = 0
  const sw = loadShell({ fetch: async () => (fetches++, online ? js('codigo') : Promise.reject(new TypeError('x'))) })
  const first = await sw.request(ORIGIN + '/assets/phone-B2.js')
  assert.equal(await text(first), 'codigo')
  assert.deepEqual(await sw.cachedUrls(), [ORIGIN + '/assets/phone-B2.js'])
  online = false
  assert.equal(await text(await sw.request(ORIGIN + '/assets/phone-B2.js')), 'codigo', 'sem rede, da cópia')
  const before = fetches
  online = true
  await sw.request(ORIGIN + '/assets/phone-B2.js')
  assert.equal(fetches, before, 'tem na cópia: nem vai à rede')
  // extensões do build; ícone e manifesto também
  for (const file of ['/manifest.webmanifest', '/icon-192.png', '/assets/phone-A1.css']) assert.ok(await sw.request(ORIGIN + file), file)
  assert.equal((await sw.cachedUrls()).length, 4)
  // arquivo que a rede nega não vira cópia
  const sw404 = loadShell({ fetch: async () => new Response('x', { status: 404 }) })
  assert.equal((await sw404.request(ORIGIN + '/assets/sumiu.js')).status, 404)
  assert.deepEqual(await sw404.cachedUrls(), [])
})

test('cópia do app: nunca guarda nem toca em /api, POST, outro endereço, o sw.js e o que não é arquivo do build', async () => {
  const seen = []
  const sw = loadShell({ fetch: async (request) => (seen.push(request.url), html('QUALQUER', CSP_NOTES)) })
  const untouched = [
    [ORIGIN + '/api/state', {}],
    [ORIGIN + '/api/state', { mode: 'navigate' }],
    [ORIGIN + '/api/pc', {}],
    [ORIGIN + '/api/claude/answer', { method: 'POST' }],
    [ORIGIN + '/api/push/subscribe', { method: 'DELETE' }],
    [ORIGIN + '/api/x.js', {}],
    [ORIGIN + '/api/', { mode: 'navigate' }],
    [ORIGIN + '/%61pi/state', {}],
    [ORIGIN + '/n/abcd1234/api/state', {}],
    [ORIGIN + '/sw.js', {}],
    [ORIGIN + '/', { method: 'POST', mode: 'navigate' }],
    [ORIGIN + '/outra-pagina', { mode: 'navigate' }],
    [ORIGIN + '/dados', {}],
    ['https://thinkpad.tail1234.ts.net/api/state', {}],
    ['https://thinkpad.tail1234.ts.net:8443/api/state', {}],
    ['https://thinkpad.tail1234.ts.net/assets/x.js', {}],
    ['http://127.0.0.1:47631/api/state', {}],
  ]
  for (const [url, options] of untouched) {
    assert.equal(await sw.request(url, options), null, `${options.method ?? 'GET'} ${url} não é da cópia`)
  }
  assert.deepEqual(seen, [], 'nada foi buscado em nome do app')
  assert.deepEqual([...sw.caches.stores.keys()], [], 'nenhuma cópia criada')
  // depois de tudo que é da cópia, nenhuma chave com /api
  await sw.request(ORIGIN + '/', { mode: 'navigate' })
  await sw.request(ORIGIN + '/assets/phone-B2.js')
  for (const url of await sw.cachedUrls()) assert.doesNotMatch(url, /\/api(\/|$)/)
})

test('cópia do app: o registro de outro note (escopo ./n/<id>/) e o ambiente sem CacheStorage não guardam nem atendem nada', async () => {
  const other = loadShell({ scope: ORIGIN + '/n/abcd1234/', fetch: async () => html('X') })
  assert.equal(await other.request(ORIGIN + '/', { mode: 'navigate' }), null)
  assert.equal(await other.request(ORIGIN + '/n/abcd1234/assets/x.js'), null)
  await other.handlers.install({ waitUntil: () => {} })
  assert.equal(other.calls.skipWaiting, 1, 'instala e assume como antes (só o aviso)')
  assert.deepEqual([...other.caches.stores.keys()], [], 'não baixou nem guardou a build')
  await other.lifecycle('activate')
  assert.equal(other.calls.claim, 1)
  const bare = loadShell({ fetch: async () => html('X'), caches: undefined })
  bare.self.caches = undefined
  assert.equal(await bare.request(ORIGIN + '/', { mode: 'navigate' }), null, 'sem CacheStorage o pedido segue sem service worker')
})

// ---------- cópia do app inteira: abre na hora, confere a rede em segundo plano ----------

const BUILD = ['assets/phone-A1.css', 'assets/phone-B2.js', 'icon-192.png', 'icon-512.png', 'index.html', 'manifest.webmanifest']
/** Rede de mentira de uma build: o HTML da versão e os outros arquivos com o corpo "codigo" */
const build = (index, csp) => async (request) => (request.url.endsWith('/') || request.url.endsWith('index.html') ? html(index, csp) : js('codigo'))
const navigate = (sw, url = ORIGIN + '/') => {
  const event = { request: { url, method: 'GET', mode: 'navigate' }, responded: null, waits: [], respondWith: (p) => (event.responded = Promise.resolve(p)), waitUntil: (p) => void event.waits.push(p) }
  sw.handlers.fetch(event)
  return event
}
/** Instala a versão (cópia inteira) e devolve o service worker pronto para abrir o app */
async function installed(fetch, extra = {}) {
  const sw = loadShell({ fetch, ...extra })
  await sw.lifecycle('install')
  return sw
}

test('cópia inteira: abre da cópia na hora, mesmo com a rede pendurada sem responder', async () => {
  const sw = await installed(build('V1'))
  sw.self.fetch = () => new Promise(() => {}) // a rede nunca responde
  const event = navigate(sw)
  const res = await event.responded
  assert.equal(await text(res), 'V1', 'não esperou a rede (nem os 3 s de antes)')
  assert.equal(res.headers.get('content-security-policy'), CSP_NOTES)
  // "/index.html" e "/?x=1" também
  assert.equal(await text(await navigate(sw, ORIGIN + '/index.html?x=1').responded), 'V1')
})

test('cópia inteira: a rede é conferida em segundo plano; HTML igual atualiza só o CSP (o connect-src bom não se perde)', async () => {
  const sw = await installed(build('V1', CSP_NOTES))
  const other = CSP_BASE + "; connect-src 'self' https://*.tail9999.ts.net https://*.tail9999.ts.net:8443"
  sw.self.fetch = async () => html('V1', other)
  const event = navigate(sw)
  assert.equal(await text(await event.responded), 'V1')
  await Promise.all(event.waits)
  assert.equal(sw.calls.update, 0, 'mesma versão: não precisa conferir o sw.js')
  sw.self.fetch = () => new Promise(() => {})
  assert.equal((await navigate(sw).responded).headers.get('content-security-policy'), other, 'a cópia ficou com o CSP novo')
  // HTML igual mas sem connect-src (ponte recém-aberta): fica o CSP bom
  sw.self.fetch = async () => html('V1', CSP_BASE)
  const second = navigate(sw)
  await second.responded
  await Promise.all(second.waits)
  sw.self.fetch = () => new Promise(() => {})
  assert.equal((await navigate(sw).responded).headers.get('content-security-policy'), other)
})

test('cópia inteira: HTML de OUTRA versão não entra na cópia (não mistura com os arquivos velhos) e pede ao navegador o sw.js novo', async () => {
  const sw = await installed(build('V1'))
  sw.self.fetch = async () => html('V2-NOVA')
  const event = navigate(sw)
  assert.equal(await text(await event.responded), 'V1', 'o app abre da cópia, sem esperar')
  await Promise.all(event.waits)
  assert.equal(sw.calls.update, 1, 'registration.update(): o navegador baixa o sw.js novo, que instala a versão nova inteira')
  assert.equal(sw.caches.stores.get(sw.cacheName).get(ORIGIN + '/').body.toString(), 'V1', 'a cópia segue inteira e da mesma versão')
  // update() que falha não derruba nada
  sw.self.registration.update = async () => Promise.reject(new TypeError('sem rede'))
  const again = navigate(sw)
  assert.equal(await text(await again.responded), 'V1')
  await Promise.all(again.waits)
})

test('cópia inteira: rede com erro, 404, 502 ou sem rede não muda a cópia nem pede atualização', async () => {
  const sw = await installed(build('V1'))
  for (const fetch of [async () => Promise.reject(new TypeError('x')), async () => new Response('erro', { status: 502 }), async () => new Response('nao', { status: 404 }), async () => Response.redirect(ORIGIN + '/outra', 302)]) {
    sw.self.fetch = fetch
    const event = navigate(sw)
    assert.equal(await text(await event.responded), 'V1')
    await Promise.all(event.waits)
  }
  assert.equal(sw.calls.update, 0)
  assert.equal(sw.caches.stores.get(sw.cacheName).get(ORIGIN + '/').body.toString(), 'V1')
})

test('cópia incompleta: sem o HTML ou sem algum arquivo da build NÃO abre da cópia; vai pela rede como antes', async () => {
  for (const missing of [ORIGIN + '/', ORIGIN + '/assets/phone-B2.js', ORIGIN + '/icon-512.png']) {
    const sw = await installed(build('ANTIGA'))
    sw.caches.stores.get(sw.cacheName).delete(missing)
    sw.self.fetch = async () => html('DA-REDE')
    const event = navigate(sw)
    assert.equal(await text(await event.responded), 'DA-REDE', 'faltando ' + missing + ': rede primeiro')
    await Promise.all(event.waits)
    if (missing !== ORIGIN + '/') assert.equal(sw.caches.stores.get(sw.cacheName).get(ORIGIN + '/').body.toString(), 'DA-REDE', 'e a resposta boa atualiza a cópia')
  }
  // incompleta e sem rede: abre do que houver (HTML guardado)
  const sw = await installed(build('ANTIGA'))
  sw.caches.stores.get(sw.cacheName).delete(ORIGIN + '/icon-192.png')
  sw.self.fetch = async () => Promise.reject(new TypeError('x'))
  assert.equal(await text(await navigate(sw).responded), 'ANTIGA')
  // sem cópia nenhuma: rede, como hoje (e só então a cópia nasce)
  const bare = loadShell({ fetch: async () => html('DA-REDE') })
  assert.equal(await text(await bare.request(ORIGIN + '/', { mode: 'navigate' })), 'DA-REDE')
  assert.equal(bare.calls.update, 0)
})

test('versão nova assume sem mistura: instala a build nova inteira, só então apaga a velha, e passa a abrir da nova', async () => {
  const caches = fakeCaches()
  const v1 = await installed(build('HTML-V1'), { caches, version: '111111111111' })
  await v1.lifecycle('activate')
  // a rede já tem a versão 2; a v1 (ainda aberta) abre da cópia dela e pede o sw.js novo
  const v2files = FILES
  const v1open = navigate(v1)
  v1.self.fetch = build('HTML-V2')
  assert.equal(await text(await v1open.responded), 'HTML-V1')
  await Promise.all(v1open.waits)
  assert.equal(v1.calls.update, 1)
  assert.equal(v1.caches.stores.get('notch-shell-111111111111').get(ORIGIN + '/').body.toString(), 'HTML-V1')
  // o navegador instala o sw.js novo: baixa tudo, assume, apaga a cópia velha
  const v2 = loadShell({ fetch: build('HTML-V2'), caches, version: '222222222222', files: v2files })
  await v2.lifecycle('install')
  assert.equal(v2.calls.skipWaiting, 1)
  assert.ok(caches.stores.has('notch-shell-111111111111') && caches.stores.has('notch-shell-222222222222'), 'durante a instalação cada versão tem a sua cópia')
  await v2.lifecycle('activate')
  assert.deepEqual([...caches.stores.keys()], ['notch-shell-222222222222'])
  v2.self.fetch = () => new Promise(() => {})
  assert.equal(await text(await navigate(v2).responded), 'HTML-V2', 'agora abre da versão nova, na hora')
  // instalação da versão nova que falha no meio: a velha continua inteira
  const caches2 = fakeCaches()
  const a = await installed(build('A'), { caches: caches2, version: 'aaaaaaaaaaaa' })
  const b = loadShell({ fetch: async (request) => (request.url.endsWith('B2.js') ? new Response('x', { status: 500 }) : html('B')), caches: caches2, version: 'bbbbbbbbbbbb' })
  await assert.rejects(b.lifecycle('install'))
  a.self.fetch = () => new Promise(() => {})
  assert.equal(await text(await navigate(a).responded), 'A')
})

test('instalação: arquivo com hash no nome pode vir do cache do navegador (imutável); o resto sempre do servidor', async () => {
  const requested = []
  const files = ['assets/phone-Dd1vk3x1.js', 'assets/phone-B_-12345.css', 'assets/semhash.js', 'icon-192.png', 'index.html', 'manifest.webmanifest']
  const sw = loadShell({ files, fetch: async (request) => (requested.push([new URL(request.url).pathname, request.cache]), request.url.endsWith('.js') || request.url.endsWith('.css') ? js('c') : html('INDEX')) })
  await sw.lifecycle('install')
  const modes = Object.fromEntries(requested)
  assert.equal(modes['/assets/phone-Dd1vk3x1.js'], 'default')
  assert.equal(modes['/assets/phone-B_-12345.css'], 'default')
  for (const path of ['/', '/assets/semhash.js', '/icon-192.png', '/manifest.webmanifest']) assert.equal(modes[path], 'reload', path)
})

// ---------- instalação, versão e limpeza ----------

test('versão: a instalação baixa a build inteira (sem cache do navegador), só então assume; arquivo que falha derruba a instalação', async () => {
  const requested = []
  const fetch = async (request) => {
    requested.push({ url: request.url, cache: request.cache })
    return request.url.endsWith('.js') ? js('codigo') : html('INDEX')
  }
  const sw = loadShell({ fetch })
  await sw.lifecycle('install')
  assert.equal(sw.calls.skipWaiting, 1)
  assert.deepEqual(await sw.cachedUrls(), [ORIGIN + '/', ...FILES.filter((f) => f !== 'index.html').map((f) => `${ORIGIN}/${f}`)].sort())
  assert.ok(requested.length === FILES.length && requested.every((r) => r.cache === 'reload'), 'pede ao servidor, não ao cache HTTP')
  assert.ok(requested.every((r) => !r.url.includes('/api')))
  // um arquivo da lista falha: a instalação rejeita e skipWaiting não é chamado (a versão velha continua com a cópia dela)
  const broken = loadShell({ fetch: async (request) => (request.url.endsWith('B2.js') ? new Response('x', { status: 404 }) : html('x')) })
  await assert.rejects(broken.lifecycle('install'))
  assert.equal(broken.calls.skipWaiting, 0)
  const offline = loadShell({ fetch: async () => Promise.reject(new TypeError('x')) })
  await assert.rejects(offline.lifecycle('install'))
  assert.equal(offline.calls.skipWaiting, 0)
})

test('versão: ao ativar, apaga a cópia das versões antigas, guarda a atual e as caches de outros nomes, e assume as páginas', async () => {
  const caches = fakeCaches()
  await caches.open('notch-shell-111111111111')
  await caches.open('notch-shell-222222222222')
  await caches.open('outra-coisa')
  const sw = loadShell({ fetch: async () => html('x'), caches })
  await sw.lifecycle('install')
  await sw.lifecycle('activate')
  assert.deepEqual([...caches.stores.keys()].sort(), ['notch-shell-' + VERSION, 'outra-coisa'].sort())
  assert.equal(sw.calls.claim, 1)
})

test('versão: o sw.js do build leva as duas linhas trocadas; o hash muda com qualquer byte e a lista não tem o próprio sw.js', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sw-shell-'))
  try {
    mkdirSync(join(dir, 'assets'))
    for (const [file, content] of Object.entries({ 'index.html': '<html>', 'sw.js': 'x', 'manifest.webmanifest': '{}', 'icon-192.png': 'p', 'assets/phone-A.js': 'a', 'assets/phone-A.css': 'c' })) writeFileSync(join(dir, file), content)
    const files = shellBuild.listBuildFiles(dir)
    assert.deepEqual(files, ['assets/phone-A.css', 'assets/phone-A.js', 'icon-192.png', 'index.html', 'manifest.webmanifest'])
    assert.deepEqual(shellBuild.shellFiles(files), ['./', './assets/phone-A.css', './assets/phone-A.js', './icon-192.png', './manifest.webmanifest'])
    const v1 = shellBuild.shellVersion(dir, files)
    assert.match(v1, /^[a-f0-9]{12}$/)
    assert.equal(shellBuild.shellVersion(dir, files), v1, 'mesma build, mesma versão')
    writeFileSync(join(dir, 'sw.js'), 'outro sw')
    assert.equal(shellBuild.shellVersion(dir, shellBuild.listBuildFiles(dir)), v1, 'o sw.js não entra no hash')
    writeFileSync(join(dir, 'assets/phone-A.js'), 'b')
    const v2 = shellBuild.shellVersion(dir, files)
    assert.notEqual(v2, v1, 'um byte diferente, versão nova')
    const out = shellBuild.injectShell(SW_SOURCE, v2, files)
    assert.match(out, new RegExp(`^const SHELL_VERSION = '${v2}'$`, 'm'))
    assert.match(out, /^const SHELL_FILES = \["\.\/","\.\/assets\/phone-A\.css"/m)
    assert.equal(out.split('\n').length, SW_SOURCE.split('\n').length, 'só trocou as duas linhas')
    assert.doesNotMatch(out, /SHELL_VERSION = 'dev'/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  assert.throws(() => shellBuild.injectShell('sem as linhas', VERSION, FILES))
  assert.throws(() => shellBuild.injectShell(SW_SOURCE, 'ruim', FILES))
  // CRLF no Avell: as duas linhas continuam achadas e o fim de linha fica
  const crlf = shellBuild.injectShell(SW_SOURCE.replace(/\n/g, '\r\n'), VERSION, FILES)
  assert.match(crlf, /^const SHELL_VERSION = 'abc123def456'\r$/m)
})

test('versão: o sw.js e o build usam os mesmos nomes (versão e lista de arquivos nas linhas que o build procura)', () => {
  assert.match(SW_SOURCE, /^const SHELL_VERSION = '[^']*'$/m)
  assert.match(SW_SOURCE, /^const SHELL_FILES = \[.*\]$/m)
  const config = readFileSync(fileURLToPath(new URL('../../vite.phone.config.ts', import.meta.url)), 'utf8')
  assert.ok(config.includes('injectShell') && config.includes('shellVersion') && config.includes('listBuildFiles'))
})

// ---------- último estado visto ----------

const SENTINEL = 'SEGREDO'
const stateData = (o = {}) => ({
  pc: { name: 'AVELL' },
  notch: { alive: true },
  gameMode: false,
  claude: {
    sessions: [
      { project: SENTINEL + '-projeto', state: 'waiting', title: SENTINEL + '-titulo' },
      { project: 'b', state: 'working', title: '' },
      { project: 'c', state: 'working', title: '' },
      { project: 'd', state: 'done', title: '' },
    ],
    requests: [{ id: 'p1', project: 'b', conversation: SENTINEL + '-conversa', tool: 'Bash', title: SENTINEL + '-pedido', target: SENTINEL + ' rm -rf', kind: 'permission', questions: [], origin: 'x', createdAt: 'x', answerable: true }],
  },
  ...o,
})
const NOW = Date.parse('2026-12-12T15:00:00.000Z')

test('visto: guarda só notch aberto, Modo Jogo e quantos esperando ou trabalhando — sem prompt, texto de sessão, pedido nem token', () => {
  const seen = seenLib.seenFromState(stateData({ gameMode: true }), NOW)
  assert.deepEqual(seen, { at: NOW, notch: true, gameMode: true, waiting: 1, working: 2 })
  const data = new Map()
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) }
  assert.equal(seenLib.saveSeen(storage, { aaaa1111: seen }, ['aaaa1111']), true)
  const raw = data.get(seenLib.SEEN_KEY)
  assert.ok(!raw.includes(SENTINEL), 'nada do texto das sessões nem do pedido')
  assert.doesNotMatch(raw, /token|Bearer|prompt|title|project|target/i)
  assert.deepEqual(Object.keys(JSON.parse(raw).seen.aaaa1111).sort(), ['at', 'gameMode', 'notch', 'waiting', 'working'])
  assert.deepEqual(seenLib.loadSeen(storage), { aaaa1111: seen })
  // sessões em excesso não passam de 99
  const many = stateData({ claude: { sessions: Array.from({ length: 150 }, () => ({ project: 'p', state: 'working', title: '' })), requests: [] } })
  assert.equal(seenLib.seenFromState(many, NOW).working, 99)
})

test('visto: o armazenamento só devolve o que tem o formato; campo extra (token, texto) é descartado e JSON quebrado vira vazio', () => {
  const good = { at: NOW, notch: true, gameMode: false, waiting: 1, working: 0 }
  const raw = (seen) => JSON.stringify({ v: 1, seen })
  assert.deepEqual(seenLib.parseSeen(raw({ aaaa1111: { ...good, token: 'ABC', title: 'texto', prompt: 'x' } })), { aaaa1111: good })
  assert.deepEqual(seenLib.parseSeen(null), {})
  assert.deepEqual(seenLib.parseSeen('{quebrado'), {})
  assert.deepEqual(seenLib.parseSeen(JSON.stringify({ v: 2, seen: { aaaa1111: good } })), {})
  assert.deepEqual(seenLib.parseSeen(JSON.stringify({ v: 1, seen: [good] })), {})
  for (const bad of [{ ...good, at: 'ontem' }, { ...good, at: -5 }, { ...good, at: 0 }, { ...good, notch: 'sim' }, { ...good, gameMode: 1 }, { ...good, waiting: 1.5 }, { ...good, waiting: -1 }, { ...good, working: 100 }, { ...good, working: '2' }, null, 'x', 7]) {
    assert.deepEqual(seenLib.parseSeen(raw({ aaaa1111: bad })), {}, JSON.stringify(bad))
  }
  assert.deepEqual(seenLib.parseSeen(raw({ '../x': good, 'AAAA1111': good, ab: good })), {}, 'id fora do formato dos notes')
  const eleven = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`aaaa${String(i).padStart(4, '0')}`, good]))
  assert.equal(Object.keys(seenLib.parseSeen(raw(eleven))).length, 8, 'até 8 notes, como o painel')
})

test('visto: nota removida do painel leva o que foi visto dela; sem nenhum, a chave some', () => {
  const data = new Map()
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) }
  const a = { at: NOW, notch: true, gameMode: false, waiting: 0, working: 0 }
  const b = { ...a, waiting: 2 }
  seenLib.saveSeen(storage, { aaaa1111: a, bbbb2222: b }, ['aaaa1111', 'bbbb2222'])
  seenLib.pruneSeen(storage, [{ id: 'bbbb2222' }, { id: 'cccc3333' }])
  assert.deepEqual(seenLib.loadSeen(storage), { bbbb2222: b })
  seenLib.pruneSeen(storage, [])
  assert.equal(data.has(seenLib.SEEN_KEY), false)
  assert.equal(seenLib.saveSeen({ getItem: () => null, setItem: () => { throw new Error('cheio') }, removeItem: () => {} }, { aaaa1111: a }, ['aaaa1111']), false)
})

test('visto: só regrava quando mudou ou já passaram 30 s', () => {
  const base = { at: NOW, notch: true, gameMode: false, waiting: 1, working: 0 }
  assert.equal(seenLib.shouldPersistSeen(undefined, base), true)
  assert.equal(seenLib.shouldPersistSeen(base, { ...base, at: NOW + 5000 }), false)
  assert.equal(seenLib.shouldPersistSeen(base, { ...base, at: NOW + 29999 }), false)
  assert.equal(seenLib.shouldPersistSeen(base, { ...base, at: NOW + 30000 }), true)
  for (const change of [{ notch: false }, { gameMode: true }, { waiting: 2 }, { working: 1 }]) assert.equal(seenLib.shouldPersistSeen(base, { ...base, at: NOW + 1000, ...change }), true)
})

test('visto: "visto há" em segundos, minutos, horas e dias; relógio atrasado vira "agora"', () => {
  const age = (ms) => seenLib.seenAgeText(NOW, NOW + ms)
  assert.equal(age(0), 'agora')
  assert.equal(age(9999), 'agora')
  assert.equal(age(10000), 'há 10 s')
  assert.equal(age(59999), 'há 59 s')
  assert.equal(age(60000), 'há 1 min')
  assert.equal(age(3599000), 'há 59 min')
  assert.equal(age(3600000), 'há 1 h')
  assert.equal(age(2 * 3600000 + 1200000), 'há 2 h')
  assert.equal(age(86400000), 'há 1 d')
  assert.equal(age(3 * 86400000), 'há 3 d')
  assert.equal(age(-60000), 'agora')
})

test('visto: texto do card — "Fora de alcance · visto há 2 h: notch aberto, 1 esperando"', () => {
  const seen = { at: NOW, notch: true, gameMode: false, waiting: 1, working: 0 }
  const later = NOW + 2 * 3600000
  assert.equal(seenLib.seenSummary(seen), 'notch aberto, 1 esperando')
  assert.equal(seenLib.seenText(seen, later), 'visto há 2 h: notch aberto, 1 esperando')
  assert.equal(seenLib.unreachableCardText('network', seen, later), 'Fora de alcance · visto há 2 h: notch aberto, 1 esperando')
  assert.equal(seenLib.seenSummary({ at: NOW, notch: false, gameMode: false, waiting: 0, working: 0 }), 'notch fechado')
  assert.equal(seenLib.seenSummary({ at: NOW, notch: true, gameMode: true, waiting: 2, working: 3 }), 'notch aberto, Modo Jogo, 2 esperando, 3 trabalhando')
  assert.equal(seenLib.seenText({ at: NOW, notch: true, gameMode: false, waiting: 0, working: 1 }, NOW + 4000), 'visto agora: notch aberto, 1 trabalhando')
  // sem nada visto antes: o texto de sempre; ainda consultando: "Consultando…", com o último visto quando há
  assert.equal(seenLib.unreachableCardText('network', null, later), logic.CARD_TEXT.network)
  assert.equal(seenLib.unreachableCardText(null, null, later), 'Consultando…')
  assert.equal(seenLib.unreachableCardText(null, seen, later), 'Consultando… · visto há 2 h: notch aberto, 1 esperando')
})

test('visto: note fora de alcance é tentado de novo a cada 15 s; o que responde, a cada 5 s; sem tentativa antes, na hora', () => {
  assert.equal(seenLib.POLL_MS, 5000)
  assert.equal(seenLib.RETRY_MS, 15000)
  assert.equal(seenLib.pollDue('network', undefined, NOW), true)
  assert.equal(seenLib.pollDue(null, undefined, NOW), true)
  assert.equal(seenLib.pollDue('network', NOW, NOW + 5000), false)
  assert.equal(seenLib.pollDue('network', NOW, NOW + 10000), false)
  assert.equal(seenLib.pollDue('network', NOW, NOW + 14400), false)
  assert.equal(seenLib.pollDue('network', NOW, NOW + 14500), true, 'o temporizador de 5 s cai em ~15 000 ms: a folga evita esperar mais um ciclo')
  assert.equal(seenLib.pollDue('ok', NOW, NOW + 4000), false)
  assert.equal(seenLib.pollDue('ok', NOW, NOW + 4500), true)
  assert.equal(seenLib.pollDue('error', NOW, NOW + 5000), true)
})

// ---------- troca de versão do app ----------

function updateEnv({ controller }) {
  const sw = Object.assign(new EventTarget(), { controller })
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const env = { sw, doc, reloads: 0, reload: () => void env.reloads++ }
  env.change = () => sw.dispatchEvent(new Event('controllerchange'))
  env.visibility = (state) => {
    doc.visibilityState = state
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  return env
}

test('troca de versão: não recarrega na 1ª instalação; com versão velha, recarrega UMA vez e só com a tela fora de vista', () => {
  const first = updateEnv({ controller: null })
  update.reloadOnUpdate(first)
  first.change()
  first.visibility('hidden')
  assert.equal(first.reloads, 0, '1ª instalação: a página já é a certa')

  const live = updateEnv({ controller: {} })
  update.reloadOnUpdate(live)
  live.change() // tela à vista: quem está pareando ou respondendo não perde o que fazia
  assert.equal(live.reloads, 0)
  live.visibility('visible')
  assert.equal(live.reloads, 0)
  live.visibility('hidden')
  assert.equal(live.reloads, 1, 'foi para o segundo plano: recarrega')
  live.change()
  live.visibility('hidden')
  assert.equal(live.reloads, 1, 'uma vez só')

  const background = updateEnv({ controller: {} })
  background.doc.visibilityState = 'hidden'
  update.reloadOnUpdate(background)
  background.change()
  assert.equal(background.reloads, 1, 'já em segundo plano: recarrega na hora')
  background.change()
  assert.equal(background.reloads, 1)

  // sem troca de controlador, ir para o segundo plano não recarrega nada
  const calm = updateEnv({ controller: {} })
  update.reloadOnUpdate(calm)
  calm.visibility('hidden')
  assert.equal(calm.reloads, 0)
})

test('troca de versão: registra ./sw.js e pede a versão nova toda vez que a tela volta; sem service worker não faz nada', async () => {
  const registered = []
  let updates = 0
  const sw = Object.assign(new EventTarget(), { controller: {}, register: async (url) => (registered.push(url), { update: async () => void updates++ }) })
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  update.registerShell({ serviceWorker: sw }, doc, () => {})
  await flush()
  assert.deepEqual(registered, ['./sw.js'])
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(updates, 1)
  doc.visibilityState = 'hidden'
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(updates, 1, 'em segundo plano não confere')
  // sem service worker no navegador, ou registro negado: não lança
  update.registerShell({}, doc, () => {})
  update.registerShell({ serviceWorker: Object.assign(new EventTarget(), { controller: null, register: async () => Promise.reject(new Error('negado')) }) }, doc, () => {})
  await flush()
})
