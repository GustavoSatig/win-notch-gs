// Celular › App volta e responde na hora (parte 5): id da página (`c`), reinício único ao voltar à tela, espera do espelho que acorda com a tela e com a rede,
// 429 que não é falha de conexão, "Tempos desta abertura" e o "espelho sim/não" lembrado. Sem rede de verdade: fetch, document e window são falsos.
// Rodar (em notch2/ui): node --test tools/testes/celular-rapido.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ---------- document e window falsos (o código do app usa os dois como globais) ----------
const realSetTimeout = globalThis.setTimeout
const realClearTimeout = globalThis.clearTimeout
/** Temporizadores que o app abriu e ainda não terminaram nem foram cancelados */
const live = new Set()
const fakeWindow = new EventTarget()
fakeWindow.setTimeout = (fn, ms) => {
  const handle = realSetTimeout(() => {
    live.delete(handle)
    fn()
  }, ms)
  live.add(handle)
  return handle
}
fakeWindow.clearTimeout = (handle) => {
  live.delete(handle)
  realClearTimeout(handle)
}
const fakeDocument = new EventTarget()
fakeDocument.visibilityState = 'visible'
globalThis.window = fakeWindow
globalThis.document = fakeDocument

const sum = await import('../../src/phone/summary-logic.ts')
const api = await import('../../src/phone/phone-api.ts')
const liveLib = await import('../../src/phone/note-live.ts')
const transportLib = await import('../../src/phone/mirror-transport.ts')
const timing = await import('../../src/phone/open-timing.ts')
const seen = await import('../../src/phone/panel-seen.ts')

const NOTE = { host: 'avell.tail1234.ts.net', token: 'TOKEN-DE-TESTE' }
const EPOCH = '0123456789abcdef'

// ---------- id da página e consultas ----------

test('id da página: 8 hex, muda a cada carga, e só entra na URL no formato certo', () => {
  assert.match(sum.newPageId(), /^[0-9a-f]{8}$/)
  assert.notEqual(sum.newPageId(), sum.newPageId())
  assert.match(api.PAGE_ID, /^[0-9a-f]{8}$/)
  assert.equal(sum.pageQuery('0123abcd'), 'c=0123abcd')
  assert.equal(sum.pageQuery('../x'), '')
  assert.equal(sum.summaryQuery(null, '0123abcd'), '?c=0123abcd')
  assert.equal(sum.summaryQuery('0123456789abcdef', '0123abcd'), '?since=0123456789abcdef&c=0123abcd')
  assert.equal(sum.summaryQuery('../x', 'zz'), '')
  assert.equal(sum.sinceQuery('0123456789abcdef'), '?since=0123456789abcdef', 'o antigo continua igual')
})

/** fetch falso: guarda a URL e responde o que o teste mandar */
function fakeFetch(status, body) {
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    return { status, json: async () => body, headers: new Headers() }
  }
  return calls
}

const STATE = { pc: { name: 'Avell' }, notch: { alive: true }, gameMode: false, claude: { sessions: [], requests: [] } }

test('resumo e espelho levam o `c` da página; o token só vai no cabeçalho; 204 e 429 viram "ocupado", 404 "ponte antiga"', async () => {
  const calls = fakeFetch(200, { etag: EPOCH, state: STATE, pc: null, clipboard: null, outbox: { items: [] } })
  const first = await api.fetchSummary(NOTE, null)
  assert.equal(first.ok, true)
  assert.equal(calls[0].url, `https://avell.tail1234.ts.net/api/summary?c=${api.PAGE_ID}`)
  await api.fetchSummary(NOTE, EPOCH)
  assert.equal(calls[1].url, `https://avell.tail1234.ts.net/api/summary?since=${EPOCH}&c=${api.PAGE_ID}`)
  assert.ok(!calls[1].url.includes('TOKEN'), 'o token nunca vai na URL')
  assert.equal(calls[1].init.headers.Authorization, 'Bearer TOKEN-DE-TESTE')
  fakeFetch(429, { error: 'limite' })
  assert.deepEqual(await api.fetchSummary(NOTE, EPOCH), { ok: false, error: 'busy' })
  fakeFetch(204, null)
  assert.deepEqual(await api.fetchSummary(NOTE, EPOCH), { ok: false, error: 'busy' }, 'trocada por uma mais nova: pede de novo')
  fakeFetch(404, { error: 'rota' })
  assert.deepEqual(await api.fetchSummary(NOTE, null), { ok: false, error: 'old' })
  const mirror = fakeFetch(200, { epoch: EPOCH, seq: 0, reset: true, problem: null, msgs: [] })
  await api.fetchMirror(NOTE, EPOCH, 3, new AbortController().signal)
  assert.equal(mirror[0].url, `https://avell.tail1234.ts.net/api/mirror?epoch=${EPOCH}&since=3&c=${api.PAGE_ID}`)
})

test('pageshow: só o que volta do cache (persisted) recomeça; o da abertura comum não corta a 1ª consulta', () => {
  assert.equal(sum.pageShowWakes({ persisted: true }), true)
  assert.equal(sum.pageShowWakes({ persisted: false }), false)
  assert.equal(sum.pageShowWakes({}), false)
})

// ---------- LiveLoop.wake: eventos juntos viram um reinício só ----------

function makeLoop(summaryImpl) {
  const sinces = []
  const deps = {
    summary: async (since, signal) => {
      sinces.push(since)
      return summaryImpl(since, signal, sinces.length)
    },
    legacy: async () => ({ ok: false, error: 'network' }),
    sleep: (ms, signal) => new Promise((resolve) => (signal.aborted ? resolve() : (signal.addEventListener('abort', () => resolve(), { once: true }), realSetTimeout(resolve, ms)))),
    retryMs: () => 0,
  }
  const events = []
  return { loop: new liveLib.LiveLoop(deps, (e) => events.push(e)), sinces, events }
}
const okData = (n) => ({ ok: true, data: { etag: `000000000000000${n}`, state: STATE, pc: null, clipboard: null, outbox: [] } })

test('LiveLoop.wake: visível + online + pageshow juntos = uma consulta só; com a consulta velha ou depois de falha, recomeça', async () => {
  // consulta que ainda não respondeu (rede lenta): os eventos seguintes se juntam a ela
  const slow = makeLoop(async (_since, signal) => {
    await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
    return { ok: false, error: 'network' }
  })
  slow.loop.start()
  await wait(20)
  const t0 = Date.now()
  slow.loop.wake(t0)
  slow.loop.wake(t0 + 300)
  slow.loop.wake(t0 + 900)
  await wait(20)
  assert.equal(slow.sinces.length, 1, 'três eventos juntos, uma consulta')
  slow.loop.wake(t0 + 1500)
  await wait(20)
  assert.equal(slow.sinces.length, 2, 'passou de 1 s sem resposta: recomeça')
  slow.loop.stop()
  // consulta que respondeu e segura a seguinte (em espera): a volta à tela recomeça sem etag
  const held = makeLoop(async (since, signal, n) => {
    if (n === 1) return okData(1)
    await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
    return { ok: false, error: 'network' }
  })
  held.loop.start()
  await wait(30)
  assert.equal(held.sinces.length, 2)
  held.loop.wake(Date.now() + 5000)
  await wait(30)
  assert.equal(held.sinces.length, 3)
  assert.equal(held.sinces[2], null, 'recomeço sem etag: responde na hora')
  held.loop.stop()
  // dormindo depois de uma falha: a internet que volta acorda e tenta já
  const failing = makeLoop(async (_s, signal, n) => {
    if (n === 1) return { ok: false, error: 'network' }
    if (n === 2) return okData(2)
    await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })) // as seguintes ficam em espera (sem laço apertado)
    return { ok: false, error: 'network' }
  })
  failing.loop.start()
  await wait(30)
  assert.equal(failing.sinces.length, 1, 'falhou e foi dormir (2 s)')
  failing.loop.wake()
  await wait(30)
  assert.equal(failing.sinces.length, 3, 'wake acorda quem dorme na hora (e a que respondeu já pede a seguinte)')
  failing.loop.stop()
  assert.equal(failing.loop.running, false)
})

// ---------- transporte do espelho ----------

/** Transporte com fetch falso. `answers` = fila de respostas ({status, json} ou 'hold'); depois dela a consulta fica aberta. Guarda cada pedido */
function makeTransport(answers) {
  const calls = []
  const statuses = []
  const fetchFake = async (_note, epoch, since, signal) => {
    calls.push({ at: Date.now(), epoch, since, signal })
    const answer = answers[calls.length - 1] ?? 'hold' // acabaram as respostas combinadas: a consulta fica aberta, como a ponte faria
    if (answer === 'hold') {
      await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
      return { status: 0, json: null }
    }
    return answer
  }
  const transport = transportLib.createMirrorTransport(NOTE, (s) => statuses.push(s), { fetch: fetchFake })
  return { transport, calls, statuses }
}
const good = (seq = 1) => ({ status: 200, json: { epoch: EPOCH, seq, reset: true, problem: null, msgs: [{ type: 'game', on: true }] } })
const settle = async () => {
  await wait(30)
  fakeDocument.visibilityState = 'visible'
}

test('espelho: a espera do recuo acorda com a internet, com a tela e com o pageshow do cache — e zera o recuo', async () => {
  for (const [name, fire] of [
    ['online', () => fakeWindow.dispatchEvent(new Event('online'))],
    ['pageshow do cache', () => fakeWindow.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))],
    ['visível', () => fakeDocument.dispatchEvent(new Event('visibilitychange'))],
  ]) {
    const { transport, calls } = makeTransport([{ status: 0, json: null }, good()])
    transport.start()
    await wait(30)
    assert.equal(calls.length, 1, `${name}: 1ª consulta falhou`)
    const t0 = Date.now()
    fire()
    await wait(60)
    assert.ok(calls.length >= 2, `${name}: tentou na hora, sem esperar os 2 s do recuo`)
    assert.ok(calls[1].at - t0 < 500)
    transport.stop()
    await settle()
  }
})

test('espelho: pageshow da abertura comum (não persisted) não faz nada; os eventos juntos não cortam a consulta que acabou de sair', async () => {
  const { transport, calls } = makeTransport(['hold'])
  transport.start()
  await wait(30)
  assert.equal(calls.length, 1)
  fakeWindow.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }))
  await wait(30)
  assert.equal(calls.length, 1, 'pageshow comum: nada')
  fakeWindow.dispatchEvent(new Event('online'))
  fakeWindow.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  await wait(30)
  assert.equal(calls.length, 1, 'consulta com menos de 1 s: os eventos se juntam a ela')
  assert.equal(calls[0].signal.aborted, false)
  transport.stop()
  await settle()
})

test('espelho: 429 não é falha de conexão (sem "offline", sem recuo crescente) e a consulta é refeita sozinha', async () => {
  const { transport, calls, statuses } = makeTransport([{ status: 429, json: { error: 'limite' } }, good()])
  transport.start()
  await wait(60)
  assert.equal(calls.length, 1)
  assert.ok(!statuses.some((s) => s.state === 'offline'), '429 não vira "Sem resposta do PC"')
  await wait(1700) // BUSY_WAIT_MS (1,5 s)
  assert.ok(calls.length >= 2, 'tentou de novo depois da pausa curta')
  assert.equal(statuses.at(-1).state, 'live')
  assert.equal(statuses.at(-1).ready, true)
  transport.stop()
  await settle()
})

test('espelho: ao parar, nenhum temporizador fica vivo (nem espera de recuo, nem consulta aberta)', async () => {
  const { transport, calls } = makeTransport([{ status: 0, json: null }])
  transport.start()
  await wait(30)
  assert.equal(calls.length, 1)
  assert.ok(live.size >= 1, 'dormindo no recuo: um temporizador')
  transport.stop()
  await wait(30)
  assert.equal(live.size, 0, 'parou: nada vivo')
  assert.equal(calls.length, 1, 'e não tenta mais')
  // escondida: a consulta aberta é cortada e nada recomeça
  const hidden = makeTransport(['hold'])
  hidden.transport.start()
  await wait(30)
  fakeDocument.visibilityState = 'hidden'
  fakeDocument.dispatchEvent(new Event('visibilitychange'))
  await wait(30)
  assert.equal(hidden.calls[0].signal.aborted, true)
  assert.equal(live.size, 0)
  hidden.transport.stop()
  await settle()
})

test('espelho: o 1º lote marca o tempo do espelho; resposta sem mensagem não marca', async () => {
  timing.resetTimings()
  const empty = makeTransport([{ status: 200, json: { epoch: EPOCH, seq: 0, reset: true, problem: null, msgs: [] } }, 'hold'])
  empty.transport.start()
  await wait(40)
  assert.equal(timing.getTimings().mirror, null)
  empty.transport.stop()
  await settle()
  const full = makeTransport([good(), 'hold'])
  full.transport.start()
  await wait(40)
  assert.ok(timing.getTimings().mirror > 0)
  full.transport.stop()
  await settle()
})

// ---------- Tempos desta abertura ----------

test('Tempos desta abertura: o 1º de cada vale, a volta do segundo plano conta do "visível" ao 1º resumo e o texto é em português', () => {
  timing.resetTimings()
  assert.deepEqual(timing.timingRows(timing.getTimings()).map((r) => r.text), ['—', '—', '—', '—'])
  const seenBy = []
  const off = timing.subscribeTimings(() => seenBy.push(timing.getTimings()))
  timing.markReady(300)
  timing.markReady(999)
  timing.markFirstSummary(1400)
  timing.markFirstSummary(5000)
  timing.markFirstMirror(2100)
  timing.markResumeStart(10_000)
  timing.markResumeData(10_640)
  timing.markResumeData(20_000) // sem volta em andamento: não muda
  const t = timing.getTimings()
  assert.deepEqual(t, { ready: 300, summary: 1400, mirror: 2100, resume: 640 })
  assert.notEqual(seenBy.length, 0)
  assert.equal(timing.getTimings(), t, 'o mesmo objeto até algo mudar (useSyncExternalStore)')
  assert.deepEqual(timing.timingRows(t), [
    { id: 'ready', label: 'App pronto', text: '300 ms' },
    { id: 'summary', label: '1º resumo do PC', text: '1,4 s' },
    { id: 'mirror', label: '1º lote do espelho', text: '2,1 s' },
    { id: 'resume', label: 'Última volta do segundo plano', text: '640 ms' },
  ])
  off()
  const before = seenBy.length
  timing.markResumeStart(50_000)
  timing.markResumeData(51_000)
  assert.equal(seenBy.length, before, 'depois de sair, não avisa mais')
  assert.equal(timing.formatTiming(12_500), '12,5 s')
  assert.equal(timing.formatTiming(null), '—')
  assert.equal(timing.formatTiming(Number.NaN), '—')
  timing.resetTimings()
})

test('Tempos desta abertura: a folha Conexão mostra a seção e nada dela vai para disco nem para a ponte', () => {
  const sheet = fs.readFileSync(new URL('../../src/phone/connection.tsx', import.meta.url), 'utf8')
  assert.match(sheet, /Tempos desta abertura/)
  assert.match(sheet, /useSyncExternalStore\(subscribeTimings, getTimings\)/)
  const module = fs.readFileSync(new URL('../../src/phone/open-timing.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(module.replace(/\/\/.*$/gm, ''), /localStorage|indexedDB|fetch\(|sessionStorage|console\./, 'só em memória')
})

// ---------- "espelho sim/não" lembrado ----------

function memoryStorage() {
  const data = new Map()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) }
}

test('espelho lembrado: só sim/não por note, só grava quando muda, some com o note e lixo no armazenamento vira "não"', () => {
  const store = memoryStorage()
  assert.equal(seen.mirrorWasOn(store, 'aaaa1111'), false)
  seen.rememberMirror(store, 'aaaa1111', true)
  assert.equal(seen.mirrorWasOn(store, 'aaaa1111'), true)
  assert.deepEqual(JSON.parse(store.data.get(seen.MIRROR_KEY)), { v: 1, on: ['aaaa1111'] }, 'só o id: nada de texto, nome nem token')
  let writes = 0
  const counting = { ...store, setItem: (k, v) => (writes++, store.setItem(k, v)), removeItem: (k) => (writes++, store.removeItem(k)) }
  seen.rememberMirror(counting, 'aaaa1111', true)
  seen.rememberMirror(counting, 'bbbb2222', false)
  assert.equal(writes, 0, 'sem mudança, sem gravar')
  seen.rememberMirror(store, 'bbbb2222', true)
  seen.pruneSeen(store, [{ id: 'bbbb2222' }])
  assert.equal(seen.mirrorWasOn(store, 'aaaa1111'), false, 'o note que saiu do painel leva a marca')
  assert.equal(seen.mirrorWasOn(store, 'bbbb2222'), true)
  seen.rememberMirror(store, 'bbbb2222', false)
  assert.equal(store.data.has(seen.MIRROR_KEY), false, 'sem nenhum ligado, a chave some')
  seen.rememberMirror(store, '../x', true)
  assert.equal(store.data.has(seen.MIRROR_KEY), false, 'id fora do formato dos notes não entra')
  for (const raw of ['{quebrado', JSON.stringify({ v: 2, on: ['aaaa1111'] }), JSON.stringify({ v: 1, on: 'aaaa1111' }), JSON.stringify({ v: 1, on: [1, '../x', 'AAAA1111'] }), 'null']) {
    store.data.set(seen.MIRROR_KEY, raw)
    assert.deepEqual(seen.loadMirrorFlags(store), {}, raw)
  }
  const eleven = Array.from({ length: 11 }, (_, i) => `aaaa${String(i).padStart(4, '0')}`)
  store.data.set(seen.MIRROR_KEY, JSON.stringify({ v: 1, on: eleven }))
  assert.equal(Object.keys(seen.loadMirrorFlags(store)).length, 8, 'até 8 notes, como o painel')
})

test('detalhe do note: o espelho começa junto com o resumo quando estava ligado, e o esqueleto ocupa o lugar do "Carregando…"', () => {
  const app = fs.readFileSync(new URL('../../src/phone/phone-app.tsx', import.meta.url), 'utf8')
  assert.match(app, /const mirrorOn = data \? data\.mirror === true : mirrorHint && !error/, 'sem resumo ainda, vale o que se viu da última vez (e some se der erro)')
  assert.match(app, /\{mirrored && \(\s*<PhoneErrorBoundary/, 'o espelho não espera o resumo')
  assert.match(app, /<Skeleton \/>/)
  assert.doesNotMatch(app, />Carregando…</)
})
