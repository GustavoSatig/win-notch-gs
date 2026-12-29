// Celular › Aviso que diz o que é (parte 3): o sw.js de verdade busca o texto na ponte (GET /api/notice) e troca o aviso de hoje por um que diz o que é.
// Cobre: resposta rápida, tardia e que nunca chega, 401 e 404, ajuste desligado (nenhum fetch), perigoso e cortado sem botões, resposta tardia que não ressuscita
// aviso dispensado, 4 sessões que viram um aviso só, app visível (aviso mudo + mensagem à página), o aviso que o navegador recusa, e o lado da página (mensagem
// `notice`, fechar o aviso da bandeja, interruptor por note). Tudo com navegador, service worker e ponte de mentira: nenhuma rede, nenhum push de verdade.
// Os prazos do sw.js (2,5 s e 8 s) são trocados por 100 ms e 400 ms só na cópia carregada aqui; o teste confere que o arquivo de verdade tem os valores do plano.
// Rodar (em notch2/ui): node --test tools/testes/celular-conteudo.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const logic = await import('../../src/phone/phone-logic.ts')
const store = await import('../../src/phone/panel-store.ts')
const swNotes = await import('../../src/phone/sw-notes.ts')

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')
const SW_SOURCE = read('../../phone-public/sw.js')
const HOST = '127.0.0.1:47630'
const TOKEN = 'T'.repeat(30)
const NOTE_ID = 'abcd1234'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Prazos pequenos na cópia do teste (o arquivo de verdade tem 2500 e 8000) */
const FAST_TIMEOUT = 100
const FAST_TOTAL = 800
const FAST_SOURCE = SW_SOURCE.replace('const NOTICE_TIMEOUT_MS = 2500', `const NOTICE_TIMEOUT_MS = ${FAST_TIMEOUT}`).replace('const NOTICE_TOTAL_MS = 8000', `const NOTICE_TOTAL_MS = ${FAST_TOTAL}`)

function fakeIndexedDb(notes) {
  return {
    open() {
      const req = {}
      setTimeout(() => {
        req.result = { objectStoreNames: { contains: () => true }, transaction: () => ({ objectStore: () => ({ getAll: () => { const all = {}; setTimeout(() => { all.result = notes; all.onsuccess?.() }); return all } }) }), close() {} }
        req.onsuccess?.()
      })
      return req
    },
  }
}

const note = (extra = {}) => ({ id: NOTE_ID, host: HOST, label: 'Avell', token: TOKEN, ...extra })
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Resposta da ponte de mentira depois de `delay` ms; respeita o prazo (abort) como o fetch de verdade */
const after = (delay, make) => (url, init) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(make(url)), delay)
    init?.signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(Object.assign(new Error('abortado'), { name: 'AbortError' }))
    })
  })

/**
 * O sw.js num escopo dado, com bandeja de verdade (a mesma tag troca o aviso; `close()` tira da bandeja), clientes e ponte de mentira.
 * `reject` = função que recusa um aviso (o navegador que não aceita as opções); `onShow(shown, total)` = chamada depois de cada aviso mostrado.
 */
function loadSw({ scope = `http://${HOST}/`, notes = [note()], fetchImpl, pages = [], reject, onShow } = {}) {
  const log = [] // tudo o que foi mostrado, na ordem
  const tray = [] // o que está na bandeja agora
  const handlers = {}
  const calls = []
  const show = async (title, options = {}) => {
    if (reject?.(title, options)) throw new TypeError('opções recusadas')
    const shown = { title, ...options, close() { const i = tray.indexOf(shown); if (i >= 0) tray.splice(i, 1) } }
    const same = options.tag ? tray.findIndex((n) => n.tag === options.tag) : -1
    if (same >= 0) tray.splice(same, 1, shown)
    else tray.push(shown)
    log.push(shown)
    onShow?.(shown, log.length)
  }
  const self = {
    opened: null,
    addEventListener: (type, fn) => (handlers[type] = fn),
    skipWaiting() {},
    clients: { claim() {}, matchAll: async () => pages, openWindow: async (url) => (self.opened = url) },
    registration: {
      scope,
      showNotification: show,
      getNotifications: async (filter) => tray.filter((n) => !filter?.tag || n.tag === filter.tag),
      pushManager: {},
    },
    indexedDB: fakeIndexedDb(notes),
    fetch: async (url, init) => {
      calls.push({ url: String(url), init })
      if (!fetchImpl) throw new TypeError('sem rede')
      return fetchImpl(String(url), init)
    },
  }
  new Function('self', FAST_SOURCE)(self)
  const run = async (name, event) => {
    let waited
    handlers[name]({ waitUntil: (p) => (waited = p), ...event })
    await waited
  }
  const push = (payload) => run('push', { data: { json: () => payload } })
  return { self, log, tray, calls, push, run, show }
}

const page = (scope = `http://${HOST}/`, visibilityState = 'visible') => {
  const messages = []
  return { url: scope, visibilityState, focus: async () => {}, postMessage: (m) => messages.push(m), messages }
}

/** Corpo do GET /api/notice de um pedido aberto */
const openBody = (extra = {}, request = {}) => ({
  kind: 'request',
  state: 'open',
  n: 1,
  title: 'Rodar comando',
  line: 'Compilar a interface: npm run build',
  request: { id: 'perm-1', kind: 'permission', tool: 'Bash', danger: '', cut: false, ...request },
  ...extra,
})
const sessionBody = (extra = {}) => ({ kind: 'session', state: 'open', project: 'meu-proj', title: 'Arrumar o login', summary: 'Troquei o campo de senha e rodei os testes.', endedAt: new Date().toISOString(), error: false, working: false, ...extra })
const S1 = '0123456789abcdef'
const claude = (extra = {}) => ({ t: 'claude', n: 1, p: 'proj', id: 'perm-1', r: 'perm-1', ...extra })

// ---------- o que o arquivo de verdade diz ----------

test('sw.js: prazos do plano (2,5 s e 8 s), nível do service worker intacto e nenhum log nem gravação de texto', () => {
  assert.match(SW_SOURCE, /^const NOTICE_TIMEOUT_MS = 2500$/m)
  assert.match(SW_SOURCE, /^const NOTICE_TOTAL_MS = 8000$/m)
  assert.match(SW_SOURCE, /^const PUSH_LEVEL = 2$/m, 'esta parte não sobe o nível: só o aviso de teste e o "clear" precisam dele')
  assert.ok(!/console\./.test(SW_SOURCE), 'texto de pedido e de sessão nunca em log')
  const section = SW_SOURCE.slice(SW_SOURCE.indexOf('// ---------- Texto do aviso (GET /api/notice)'), SW_SOURCE.indexOf("self.addEventListener('push'"))
  assert.ok(section.length > 1000, 'achou o trecho do texto do aviso')
  assert.ok(!/\.put\(|setItem|localStorage|indexedDB|caches\b|cache\.|console\./.test(section), 'o texto do aviso não é gravado em lugar nenhum nem vai a log')
  assert.match(SW_SOURCE, /redirect: 'error'/)
  assert.match(SW_SOURCE, /credentials: 'omit'/)
})

// ---------- o texto do aviso ----------

test('pedido de comando: título e linha vêm da ponte, Permitir/Negar continuam, e a consulta leva o Bearer, sem cookie nem redirecionamento', async () => {
  const sw = loadSw({ fetchImpl: after(10, () => json(openBody())) })
  await sw.push(claude())
  assert.equal(sw.log.length, 1, 'um aviso só')
  const shown = sw.log[0]
  assert.equal(shown.title, 'Avell · Rodar comando')
  assert.equal(shown.body, 'Compilar a interface: npm run build')
  assert.equal(shown.tag, 'claude')
  assert.equal(shown.renotify, true)
  assert.ok(!shown.silent)
  assert.deepEqual(shown.actions.map((a) => a.action), ['allow', 'deny'])
  assert.deepEqual(shown.data, { id: 'perm-1', r: 'perm-1' })
  assert.equal(sw.calls.length, 1)
  assert.equal(sw.calls[0].url, `http://${HOST}/api/notice?r=perm-1`)
  assert.equal(sw.calls[0].init.headers.Authorization, `Bearer ${TOKEN}`)
  assert.equal(sw.calls[0].init.credentials, 'omit')
  assert.equal(sw.calls[0].init.redirect, 'error')
  assert.equal(sw.calls[0].init.cache, 'no-store')
  assert.ok(sw.calls[0].init.signal, 'tem prazo')
})

test('pergunta, arquivo e vários pedidos: a ponte escolhe o texto; sem Permitir/Negar fora do pedido de permissão único', async () => {
  const question = loadSw({ fetchImpl: after(5, () => json(openBody({ title: 'Pergunta do Claude', line: 'Qual banco de dados usar?' }, { id: 'q-1', kind: 'question' }))) })
  await question.push({ t: 'claude', n: 1, p: 'proj', r: 'q-1' })
  assert.equal(question.log[0].title, 'Avell · Pergunta do Claude')
  assert.equal(question.log[0].body, 'Qual banco de dados usar?')
  assert.ok(!question.log[0].actions)
  assert.equal(question.calls[0].url, `http://${HOST}/api/notice?r=q-1`)

  const many = loadSw({ fetchImpl: after(5, () => json(openBody({ n: 3, title: '3 pedidos esperando', line: 'Compilar a interface e mais 2' }))) })
  await many.push(claude({ n: 3 }))
  assert.equal(many.log[0].title, 'Avell · 3 pedidos esperando')
  assert.equal(many.log[0].body, 'Compilar a interface e mais 2')
  assert.ok(!many.log[0].actions)

  // o push diz "um pedido com botões", mas a consulta diz que são vários agora: sem botões
  const grew = loadSw({ fetchImpl: after(5, () => json(openBody({ n: 2, title: '2 pedidos esperando', line: 'x e mais 1' }))) })
  await grew.push(claude())
  assert.ok(!grew.log[0].actions)
  assert.equal(grew.log[0].data.id, '')

  // a consulta traz outro pedido (não o do push): sem botões
  const other = loadSw({ fetchImpl: after(5, () => json(openBody({}, { id: 'perm-OUTRO' }))) })
  await other.push(claude())
  assert.ok(!other.log[0].actions)

  const file = loadSw({ fetchImpl: after(5, () => json(openBody({ title: 'Editar arquivo', line: 'login.tsx' }, { tool: 'Edit' }))) })
  await file.push(claude())
  assert.equal(file.log[0].title, 'Avell · Editar arquivo')
  assert.equal(file.log[0].body, 'login.tsx')
})

test('comando perigoso e cortado: o texto aparece com "Só no PC" e NUNCA com Permitir/Negar (nem se o push trouxer o id)', async () => {
  const danger = loadSw({ fetchImpl: after(5, () => json(openBody({ line: 'rm -rf build · Só no PC' }, { id: 'perm-2', danger: 'apaga arquivos' }))) })
  await danger.push({ t: 'claude', n: 1, p: 'proj', r: 'perm-2' }) // a ponte já tira o id do push perigoso
  assert.equal(danger.log[0].title, 'Avell · Comando perigoso')
  assert.equal(danger.log[0].body, 'rm -rf build · Só no PC')
  assert.ok(!danger.log[0].actions)
  assert.equal(danger.log[0].data.id, '')

  const hostile = loadSw({ fetchImpl: after(5, () => json(openBody({ line: 'rm -rf build · Só no PC' }, { id: 'perm-2', danger: 'parece perigoso' }))) })
  await hostile.push(claude({ id: 'perm-2', r: 'perm-2' })) // push de uma ponte que (por engano) mandou o id
  assert.ok(!hostile.log[0].actions, 'a consulta diz perigoso: sem botão, mesmo com o id no push')
  assert.equal(hostile.log[0].title, 'Avell · Comando perigoso')

  const cut = loadSw({ fetchImpl: after(5, () => json(openBody({}, { id: 'perm-3', cut: true }))) })
  await cut.push(claude({ id: 'perm-3', r: 'perm-3' }))
  assert.ok(!cut.log[0].actions, 'comando cortado: o texto inteiro só está no PC')
  assert.equal(cut.log[0].title, 'Avell · Rodar comando')

  // a lista de pedidos de um note com mais de um: o perigoso entre vários mantém o título que a ponte deu
  const among = loadSw({ fetchImpl: after(5, () => json(openBody({ n: 2, title: '2 pedidos esperando', line: 'rm -rf build · Só no PC e mais 1' }, { danger: 'x' }))) })
  await among.push(claude({ n: 2 }))
  assert.equal(among.log[0].title, 'Avell · 2 pedidos esperando')
  assert.ok(!among.log[0].actions)
})

test('pedido que já saiu quando o aviso chega: o título de hoje, sem som, dizendo "Já foi respondido" e sem botões; o toque ainda leva ao pedido', async () => {
  const sw = loadSw({ fetchImpl: after(5, () => json({ kind: 'request', state: 'gone', how: 'other' })) })
  await sw.push(claude())
  const shown = sw.log[0]
  assert.equal(shown.title, 'Avell · Claude precisa de você')
  assert.equal(shown.body, 'Já foi respondido')
  assert.equal(shown.silent, true)
  assert.equal(shown.renotify, false)
  assert.ok(!shown.actions)
  assert.deepEqual(shown.data, { id: '', r: 'perm-1' })
  await sw.run('notificationclick', { notification: { close() {}, data: shown.data } })
  assert.equal(sw.self.opened, `http://${HOST}/#pedido=perm-1`)
})

// ---------- prazos ----------

test('resposta em 100 ms (aqui 20): um aviso só, já com o texto. Em 5 s (aqui 250 ms): primeiro o de hoje, depois a troca em silêncio no mesmo aviso. Que nunca chega: só o de hoje, e a consulta é abortada', async () => {
  const fast = loadSw({ fetchImpl: after(20, () => json(openBody())) })
  await fast.push(claude())
  assert.equal(fast.log.length, 1)
  assert.equal(fast.log[0].title, 'Avell · Rodar comando')

  const late = loadSw({ fetchImpl: after(FAST_TIMEOUT + 150, () => json(openBody())) })
  await late.push(claude())
  assert.equal(late.log.length, 2, 'o de hoje na hora e a troca depois')
  assert.equal(late.log[0].title, 'Avell · Claude precisa de você')
  assert.equal(late.log[0].body, 'proj: um pedido esperando você')
  assert.ok(!late.log[0].silent && late.log[0].renotify === true, 'o primeiro toca')
  assert.equal(late.log[1].title, 'Avell · Rodar comando')
  assert.equal(late.log[1].tag, late.log[0].tag, 'a mesma tag: troca, não empilha')
  assert.equal(late.log[1].silent, true)
  assert.equal(late.log[1].renotify, false)
  assert.deepEqual(late.log[1].actions.map((a) => a.action), ['allow', 'deny'])
  assert.equal(late.tray.length, 1)
  assert.equal(late.tray[0].title, 'Avell · Rodar comando')

  const never = loadSw({ fetchImpl: after(60_000, () => json(openBody())) })
  const started = Date.now()
  await never.push(claude())
  assert.ok(Date.now() - started < FAST_TOTAL + 400, 'o prazo total acaba a espera')
  assert.equal(never.log.length, 1)
  assert.equal(never.log[0].title, 'Avell · Claude precisa de você')
  assert.deepEqual(never.log[0].actions.map((a) => a.action), ['allow', 'deny'], 'sem texto: o aviso de hoje, com os botões de hoje')
})

test('tardia não ressuscita o que foi dispensado, nem troca um aviso mais novo', async () => {
  const dismissed = loadSw({ fetchImpl: after(FAST_TIMEOUT + 300, () => json(openBody())), onShow: () => setTimeout(() => dismissed.tray.splice(0), 10) }) // ele dispensa o aviso logo depois de aparecer, antes da resposta
  await dismissed.push(claude())
  assert.equal(dismissed.log.length, 1, 'só o de hoje foi mostrado')
  assert.equal(dismissed.tray.length, 0, 'nada voltou à bandeja')

  const replaced = loadSw({
    fetchImpl: after(FAST_TIMEOUT + 300, () => json(openBody())),
    onShow: (shown) => shown.data.r === 'perm-1' && setTimeout(() => void replaced.show('Avell · Claude precisa de você', { tag: 'claude', data: { id: '', r: 'perm-OUTRO' } }), 10), // outro pedido toma a tag
  })
  await replaced.push(claude())
  assert.equal(replaced.log.length, 2)
  assert.equal(replaced.tray.length, 1)
  assert.equal(replaced.tray[0].data.r, 'perm-OUTRO', 'o aviso do outro pedido ficou como estava')
})

test('sem resposta útil: 401, 404 (ponte antiga), 500, corpo que não é JSON, formato estranho e rede caída mostram o texto de hoje, um aviso só', async () => {
  const cases = {
    401: after(5, () => json({ error: 'token' }, 401)),
    404: after(5, () => json({ error: 'nao-encontrado' }, 404)),
    500: after(5, () => json({}, 500)),
    'não é JSON': after(5, () => new Response('<html>', { status: 200 })),
    'formato estranho': after(5, () => json({ kind: 'outra-coisa' })),
    'pedido sem título': after(5, () => json(openBody({ title: '' }))),
    'ponte de outra versão (sessão no lugar do pedido)': after(5, () => json(sessionBody())),
    'rede caída': () => Promise.reject(new TypeError('sem rede')),
  }
  for (const [name, fetchImpl] of Object.entries(cases)) {
    const sw = loadSw({ fetchImpl })
    await sw.push(claude())
    assert.equal(sw.log.length, 1, name)
    assert.equal(sw.log[0].title, 'Avell · Claude precisa de você', name)
    assert.equal(sw.log[0].body, 'proj: um pedido esperando você', name)
    assert.deepEqual(sw.log[0].actions.map((a) => a.action), ['allow', 'deny'], name)
  }
  const done = loadSw({ fetchImpl: after(5, () => json({}, 404)) })
  await done.push({ t: 'done', p: 'proj', s: S1 })
  assert.equal(done.log[0].title, 'Avell · Claude terminou')
  assert.equal(done.log[0].body, 'proj')
})

test('ajuste desligado, note sem token, push sem r/s ou com r fora do formato: nenhuma consulta, o aviso de hoje', async () => {
  const noFetch = (notes, payload) => async () => {
    const sw = loadSw({ notes, fetchImpl: after(1, () => json(openBody())) })
    await sw.push(payload)
    assert.equal(sw.calls.length, 0, JSON.stringify(payload))
    assert.equal(sw.log.length, 1)
    return sw.log[0]
  }
  const off = await noFetch([note({ noticeText: false })], claude())()
  assert.equal(off.title, 'Avell · Claude precisa de você')
  assert.deepEqual(off.actions.map((a) => a.action), ['allow', 'deny'], 'Permitir/Negar de hoje seguem, o ajuste é só do texto')
  await noFetch([note({ noticeText: false })], { t: 'done', p: 'proj', s: S1 })()
  await noFetch([note({ token: '' })], claude())()
  await noFetch([], claude())()
  await noFetch([note()], { t: 'claude', n: 1, p: 'proj', id: 'perm-1' })() // ponte antiga: sem r
  await noFetch([note()], claude({ r: '../x' }))()
  await noFetch([note()], { t: 'done', p: 'proj' })() // sem s
  await noFetch([note()], { t: 'done', p: 'proj', s: 'ZZZ' })()
  // ligado (padrão): ausente ou true consultam
  for (const extra of [{}, { noticeText: true }]) {
    const sw = loadSw({ notes: [note(extra)], fetchImpl: after(1, () => json(openBody())) })
    await sw.push(claude())
    assert.equal(sw.calls.length, 1)
  }
})

test('o aviso de teste, o texto do PC e o arquivo do PC não consultam a ponte e o de teste nunca é silenciado', async () => {
  const sw = loadSw({ pages: [page()], fetchImpl: after(1, () => json(openBody())) })
  await sw.push({ t: 'test' })
  await sw.push({ t: 'clip' })
  await sw.push({ t: 'file' })
  assert.equal(sw.calls.length, 0)
  assert.equal(sw.log.length, 3)
  assert.ok(!sw.log[0].silent, 'o app está aberto, mas o teste existe para ser visto e ouvido')
  assert.ok(sw.log.every((n) => !n.silent))
})

// ---------- "Claude terminou" ----------

test('"terminou": título da sessão e primeira linha do resumo; com erro, só o título; sessão que sumiu ou voltou a trabalhar = o texto de hoje; tag por sessão', async () => {
  const ok = loadSw({ fetchImpl: after(5, () => json(sessionBody())) })
  await ok.push({ t: 'done', p: 'meu-proj', s: S1 })
  assert.equal(ok.log[0].title, 'Avell · Claude terminou')
  assert.equal(ok.log[0].body, 'Arrumar o login\nTroquei o campo de senha e rodei os testes.')
  assert.equal(ok.log[0].tag, `done-${S1}`)
  assert.deepEqual(ok.log[0].data, { kind: 'done', s: S1 })
  assert.ok(!ok.log[0].actions, 'sem botões')
  assert.equal(ok.calls[0].url, `http://${HOST}/api/notice?s=${S1}`)
  const other = loadSw({ scope: `http://${HOST}/n/${NOTE_ID}/`, fetchImpl: after(5, () => json(sessionBody())) })
  await other.push({ t: 'done', p: 'meu-proj', s: S1 })
  assert.equal(other.log[0].tag, `done-${NOTE_ID}-${S1}`)

  const err = loadSw({ fetchImpl: after(5, () => json(sessionBody({ error: true, summary: 'Falhou' }))) })
  await err.push({ t: 'done', p: 'meu-proj', s: S1 })
  assert.equal(err.log[0].title, 'Avell · Claude parou com erro')
  assert.equal(err.log[0].body, 'Arrumar o login')

  const noTitle = loadSw({ fetchImpl: after(5, () => json(sessionBody({ title: '', summary: '' }))) })
  await noTitle.push({ t: 'done', p: 'x', s: S1 })
  assert.equal(noTitle.log[0].body, 'meu-proj', 'sem título nem resumo: o projeto')

  for (const body of [{ kind: 'session', state: 'gone' }, sessionBody({ working: true })]) {
    const sw = loadSw({ fetchImpl: after(5, () => json(body)) })
    await sw.push({ t: 'done', p: 'meu-proj', s: S1 })
    assert.equal(sw.log[0].title, 'Avell · Claude terminou')
    assert.equal(sw.log[0].body, 'meu-proj')
  }
  // sem s (ponte antiga): a tag de sempre
  const legacy = loadSw()
  await legacy.push({ t: 'done', p: 'meu-proj' })
  assert.equal(legacy.log[0].tag, 'done')
})

test('4 sessões que terminaram viram um aviso só, mudo, com até 3 títulos; as outras fecham; a 5ª atualiza a contagem; 3 ficam separadas', async () => {
  const keys = ['a'.repeat(16), 'b'.repeat(16), 'c'.repeat(16), 'd'.repeat(16), 'e'.repeat(16)]
  const titles = { [keys[0]]: 'Primeira', [keys[1]]: 'Segunda', [keys[2]]: 'Terceira', [keys[3]]: 'Quarta', [keys[4]]: 'Quinta' }
  const fetchImpl = after(2, (url) => json(sessionBody({ title: titles[new URL(url).searchParams.get('s')] })))
  const sw = loadSw({ fetchImpl })
  for (const s of keys.slice(0, 3)) await sw.push({ t: 'done', p: 'proj', s })
  assert.equal(sw.tray.length, 3, 'até 3: cada uma com o seu aviso')
  assert.deepEqual(sw.tray.map((n) => n.tag), keys.slice(0, 3).map((s) => `done-${s}`))
  await sw.push({ t: 'done', p: 'proj', s: keys[3] })
  assert.equal(sw.tray.length, 1, 'a 4ª junta tudo')
  const group = sw.tray[0]
  assert.equal(group.title, 'Avell · 4 sessões terminaram')
  assert.equal(group.body, 'Quarta\nTerceira\nSegunda', 'até 3 títulos, os mais novos primeiro')
  assert.equal(group.tag, 'done-todas')
  assert.equal(group.silent, true)
  assert.deepEqual(group.data, { kind: 'done', g: 4 })
  await sw.push({ t: 'done', p: 'proj', s: keys[4] })
  assert.equal(sw.tray.length, 1)
  assert.equal(sw.tray[0].title, 'Avell · 5 sessões terminaram')
  assert.equal(sw.tray[0].body, 'Quinta\nQuarta\nTerceira')
  assert.deepEqual(sw.tray[0].data, { kind: 'done', g: 5 })
  // tocar nele só abre o painel (sem sessão)
  await sw.run('notificationclick', { notification: { close() {}, data: group.data } })
  assert.equal(sw.self.opened, `http://${HOST}/`)
  // o pedido do Claude não entra na conta nem fecha
  const mixed = loadSw({ fetchImpl })
  await mixed.push(claude({ id: undefined }))
  for (const s of keys.slice(0, 3)) await mixed.push({ t: 'done', p: 'proj', s })
  assert.equal(mixed.tray.length, 4, 'o pedido do Claude continua lá, mais as 3 sessões')
  assert.ok(mixed.tray.some((n) => n.tag === 'claude'))
})

test('4ª sessão sem texto da ponte (ajuste desligado): também junta, só com o que o aviso de hoje já mostra', async () => {
  const sw = loadSw({ notes: [note({ noticeText: false })] })
  for (const [i, p] of ['alfa', 'beta', 'gama', 'delta'].entries()) await sw.push({ t: 'done', p, s: String(i).repeat(16) })
  assert.equal(sw.tray.length, 1)
  assert.equal(sw.tray[0].title, 'Avell · 4 sessões terminaram')
  assert.equal(sw.tray[0].body, 'delta\ngama\nbeta')
})

// ---------- app aberto ----------

test('app visível: o aviso sai sem som e a página recebe { t: "notice", ... } com o que ele diz; app escondido: aviso normal', async () => {
  const visible = page()
  const sw = loadSw({ pages: [visible, page(`http://${HOST}/`, 'hidden')], fetchImpl: after(5, () => json(openBody())) })
  await sw.push(claude())
  assert.equal(sw.log.length, 1)
  assert.equal(sw.log[0].silent, true)
  assert.equal(sw.log[0].renotify, false)
  assert.equal(sw.log[0].title, 'Avell · Rodar comando')
  assert.deepEqual(visible.messages, [{ t: 'notice', kind: 'request', r: 'perm-1', title: 'Rodar comando', line: 'Compilar a interface: npm run build' }])

  const hidden = page(`http://${HOST}/`, 'hidden')
  const normal = loadSw({ pages: [hidden], fetchImpl: after(5, () => json(openBody())) })
  await normal.push(claude())
  assert.ok(!normal.log[0].silent)
  assert.deepEqual(hidden.messages, [])

  // aviso de outro note (./n/<id>/): também fica mudo e a mensagem leva o id do note
  const there = page()
  const other = loadSw({ scope: `http://${HOST}/n/${NOTE_ID}/`, pages: [there], fetchImpl: after(5, () => json(sessionBody())) })
  await other.push({ t: 'done', p: 'proj', s: S1 })
  assert.equal(other.log[0].silent, true)
  assert.deepEqual(there.messages, [{ t: 'notice', kind: 'session', note: NOTE_ID, s: S1, title: 'Claude terminou', line: 'Arrumar o login\nTroquei o campo de senha e rodei os testes.' }])

  // sem texto (ajuste desligado): a faixa mostra o texto de hoje, também sem som
  const quietPage = page()
  const off = loadSw({ notes: [note({ noticeText: false })], pages: [quietPage] })
  await off.push(claude())
  assert.equal(off.log[0].silent, true)
  assert.equal(quietPage.messages[0].title, 'Claude precisa de você')
  assert.equal(off.calls.length, 0)

  // resposta tardia com o app aberto: troca em silêncio e manda a mensagem de novo
  const lateScreen = page()
  const late = loadSw({ pages: [lateScreen], fetchImpl: after(FAST_TIMEOUT + 150, () => json(openBody())) })
  await late.push(claude())
  assert.equal(late.log.length, 2)
  assert.ok(late.log.every((n) => n.silent === true))
  assert.deepEqual(lateScreen.messages.map((m) => m.title), ['Claude precisa de você', 'Rodar comando'])

  // clientes que o navegador não consegue listar: aviso normal
  const broken = loadSw({ fetchImpl: after(5, () => json(openBody())) })
  broken.self.clients.matchAll = async () => { throw new Error('x') }
  await broken.push(claude())
  assert.equal(broken.log.length, 1)
  assert.ok(!broken.log[0].silent)
})

test('o navegador recusa o aviso com texto: sai o aviso de hoje (todo push mostra um aviso)', async () => {
  const sw = loadSw({ fetchImpl: after(5, () => json(openBody())), reject: (title) => title.includes('Rodar comando') })
  await sw.push(claude())
  assert.equal(sw.log.length, 1)
  assert.equal(sw.log[0].title, 'Avell · Claude precisa de você')
  assert.deepEqual(sw.log[0].actions.map((a) => a.action), ['allow', 'deny'])
})

test('os avisos de antes (sem r nem s, sem nenhuma consulta) saem como saíam', async () => {
  const sw = loadSw({ pages: [] })
  await sw.push({ t: 'claude', n: 2, p: 'proj' })
  assert.equal(sw.log[0].title, 'Avell · Claude precisa de você')
  assert.equal(sw.log[0].body, '2 pedidos esperando você')
  assert.deepEqual(sw.log[0].data, { id: '' })
  await sw.push({ t: 'desconhecido' })
  assert.equal(sw.log.at(-1).body, 'Um pedido esperando você')
  assert.equal(sw.calls.length, 0)
})

// ---------- o lado da página ----------

test('parseNoticeMessage: só a mensagem do service worker, com o título; id e note fora do formato somem; texto sem controle', () => {
  assert.deepEqual(logic.parseNoticeMessage({ t: 'notice', kind: 'request', r: 'perm-1', title: 'Rodar comando', line: 'npm run build' }), { kind: 'request', note: null, r: 'perm-1', s: null, title: 'Rodar comando', line: 'npm run build' })
  assert.deepEqual(logic.parseNoticeMessage({ t: 'notice', kind: 'session', note: NOTE_ID, s: S1, title: 'Claude terminou', line: 'A\nB' }), { kind: 'session', note: NOTE_ID, r: null, s: S1, title: 'Claude terminou', line: 'A\nB' })
  const dirty = logic.parseNoticeMessage({ t: 'notice', kind: 'request', note: '../x', r: '../x', title: ' T\u0000\u0007 ', line: 'a\u0000b' })
  assert.equal(dirty.note, null)
  assert.equal(dirty.r, null)
  assert.equal(dirty.title, 'T')
  assert.equal(dirty.line, 'a b')
  assert.equal(logic.parseNoticeMessage({ t: 'notice', kind: 'session', r: 'perm-1', s: 'XYZ', title: 'x' }).s, null)
  for (const bad of [null, undefined, 'x', 5, {}, { t: 'pedido', title: 'x' }, { t: 'notice', kind: 'outro', title: 'x' }, { t: 'notice', kind: 'request', title: '' }, { t: 'notice', kind: 'request' }, { t: 'notice', kind: 'request', title: 7 }]) {
    assert.equal(logic.parseNoticeMessage(bad), null, JSON.stringify(bad))
  }
  assert.equal(logic.parseNoticeMessage({ t: 'notice', kind: 'request', title: 'x'.repeat(500), line: 'y'.repeat(900) }).title.length, 80)
})

test('tocar na faixa leva ao mesmo destino do toque no aviso: a mesma mensagem que o service worker manda', () => {
  const request = logic.parseNoticeMessage({ t: 'notice', kind: 'request', r: 'perm-1', title: 'x' })
  assert.deepEqual(logic.noticeOpenMessage(request), { t: 'pedido', r: 'perm-1' })
  const session = logic.parseNoticeMessage({ t: 'notice', kind: 'session', note: NOTE_ID, s: S1, title: 'x' })
  assert.deepEqual(logic.noticeOpenMessage(session), { t: 'done', note: NOTE_ID, s: S1 })
  assert.deepEqual(logic.noticeOpenMessage(logic.parseNoticeMessage({ t: 'notice', kind: 'request', title: 'x' })), { t: 'pedido' }, 'ponte sem r: abre o note')
  assert.equal(logic.NOTICE_BANNER_MS, 6000)
  assert.equal(logic.NOTICE_CLOSE_MS, 2000)
})

test('closeNoticeNotifications: fecha o aviso do pedido (ou da sessão) em todos os registros, e só ele; sem r/s ou sem service worker não faz nada', async () => {
  const closed = []
  const tray = (items) => items.map(([name, data]) => ({ data, close: () => closed.push(name) }))
  const container = {
    getRegistrations: async () => [
      { getNotifications: async () => tray([['a', { id: '', r: 'perm-1' }], ['b', { id: '', r: 'perm-2' }], ['c', { kind: 'done', s: S1 }], ['d', null]]) },
      { getNotifications: async () => tray([['e', { id: 'perm-1', r: 'perm-1' }]]) },
    ],
  }
  const request = logic.parseNoticeMessage({ t: 'notice', kind: 'request', r: 'perm-1', title: 'x' })
  assert.equal(await logic.closeNoticeNotifications(request, container), 2)
  assert.deepEqual(closed.sort(), ['a', 'e'])
  closed.length = 0
  const session = logic.parseNoticeMessage({ t: 'notice', kind: 'session', s: S1, title: 'x' })
  assert.equal(await logic.closeNoticeNotifications(session, container), 1)
  assert.deepEqual(closed, ['c'], 'a sessão não fecha aviso de pedido com o mesmo texto')
  closed.length = 0
  assert.equal(await logic.closeNoticeNotifications(logic.parseNoticeMessage({ t: 'notice', kind: 'request', title: 'x' }), container), 0)
  assert.equal(await logic.closeNoticeNotifications(request, undefined), 0)
  assert.equal(await logic.closeNoticeNotifications(request, {}), 0)
  assert.equal(await logic.closeNoticeNotifications(request, { getRegistrations: async () => { throw new Error('x') } }), 0)
  assert.deepEqual(closed, [])
})

const tailnet = (extra = {}) => ({ id: NOTE_ID, kind: 'tailnet', host: 'avell.tail1234.ts.net', label: 'Avell', pcName: 'Avell', token: TOKEN, deviceId: '', deviceName: '', addedAt: '', ...extra })

test('setNoticeText: ligado é o padrão (ausente = ligado, nada muda); desligar grava false, religar grava true; só o note pedido; sobe até o service worker', () => {
  const a = tailnet()
  const b = tailnet({ id: 'bbbbbbbb', host: 'b.tail1234.ts.net' })
  assert.equal(store.setNoticeText([a, b], NOTE_ID, true)[0], a, 'ausente já vale ligado: o note nem é copiado')
  const off = store.setNoticeText([a, b], NOTE_ID, false)
  assert.equal(off[0].noticeText, false)
  assert.equal(off[1], b)
  assert.equal(store.setNoticeText(off, NOTE_ID, false)[0], off[0], 'nada muda se já era assim')
  const on = store.setNoticeText(off, NOTE_ID, true)
  assert.equal(on[0].noticeText, true)
  assert.equal(store.setNoticeText([{ id: 'ooooooo1', kind: 'offline', label: 'x', addedAt: '' }], 'ooooooo1', false)[0].noticeText, undefined, 'note sem Tailscale não tem avisos')
  assert.deepEqual(swNotes.swNotes(off)[0].noticeText, false, 'o registro do service worker leva o ajuste')
  const memory = new Map()
  const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) }
  store.savePanel(storage, off)
  assert.equal(store.loadPanel(storage, 'avell.tail1234.ts.net')[0].noticeText, false, 'sobrevive a fechar o app')
})

test('o service worker lê o ajuste do registro: false desliga, ausente e true ligam (e o texto do ajuste diz o que o Android decide)', async () => {
  for (const [extra, calls] of [[{}, 1], [{ noticeText: true }, 1], [{ noticeText: false }, 0]]) {
    const sw = loadSw({ notes: [note(extra)], fetchImpl: after(1, () => json(openBody())) })
    await sw.push(claude())
    assert.equal(sw.calls.length, calls, JSON.stringify(extra))
  }
  assert.equal(logic.NOTICE_TEXT_LABEL, 'Mostrar o conteúdo nos avisos')
  assert.match(logic.NOTICE_TEXT_DETAIL, /Com a tela bloqueada, quem decide se o texto aparece é o Android\./)
})

test('a tela: o cartão de Ajustes tem o interruptor, o painel guarda e entrega ao service worker, e a faixa está montada no app (conferido no código)', () => {
  const card = read('../../src/phone/push-card.tsx')
  assert.match(card, /role="switch"/)
  assert.match(card, /NOTICE_TEXT_LABEL/)
  assert.match(card, /onNoticeText\(!showText\)/)
  assert.match(card, /noticeText !== false/, 'ausente = ligado')
  const detail = read('../../src/phone/phone-app.tsx')
  assert.match(detail, /noticeText=\{note\.noticeText\}/)
  assert.match(detail, /onNoticeText=\{onNoticeText\}/)
  const app = read('../../src/phone/panel-app.tsx')
  assert.match(app, /onNoticeText=\{\(on\) => commit\(setNoticeText\(notesRef\.current, note\.id, on\)\)\}/, 'commit grava no painel e no IndexedDB do service worker')
  assert.match(app, /parseNoticeMessage\(event\.data\)/)
  assert.match(app, /<NoticeBanner/)
  assert.match(app, /closeNoticeNotifications\(message\)/)
  assert.match(app, /NOTICE_CLOSE_MS/)
  assert.match(app, /noticeOpenMessage\(banner\.message\)/)
  const banner = read('../../src/phone/notice-banner.tsx')
  assert.match(banner, /NOTICE_BANNER_MS/)
  assert.match(banner, /onClick=\{onOpen\}/)
  assert.ok(!/localStorage|setItem|indexedDB/.test(banner), 'a faixa não guarda texto nenhum')
})
