// Celular › Tela do PC fluida (parte 3): leitor dos registros da corrente, o que fazer com cada um, plano B, rodapé, economia de dados, Wake Lock e o pedido da corrente
// (screen-stream.ts, use-wake-lock.ts, screen-api.ts). Sem rede de verdade: o fetch é falso. Rodar (em notch2/ui): node --test tools/testes/tela-fluxo.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const st = await import('../../src/phone/screen-stream.ts')
const wl = await import('../../src/phone/use-wake-lock.ts')
const api = await import('../../src/phone/screen-api.ts')

const rec = (tag, data = Buffer.alloc(0)) => {
  const head = Buffer.alloc(8)
  head.write(tag, 0, 'ascii')
  head.writeUInt32BE(data.length, 4)
  return Buffer.concat([head, data])
}
const jpeg = (n, size = 20) => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(size, n), Buffer.from([0xff, 0xd9])])

test('FrameReader: vários registros num pedaço, registro quebrado em vários pedaços e byte a byte', () => {
  const stream = Buffer.concat([rec('PING'), rec('JPEG', jpeg(1)), rec('LOCK'), rec('JPEG', jpeg(2, 100000)), rec('STOP', Buffer.from('tempo'))])
  const all = new st.FrameReader().push(new Uint8Array(stream))
  assert.deepEqual(all.map((r) => r.tag), ['PING', 'JPEG', 'LOCK', 'JPEG', 'STOP'])
  assert.equal(all[1].data.length, 24)
  assert.equal(all[3].data.length, 100004)
  assert.equal(all[4].reason, 'tempo')
  // pedaços de 7 bytes (o cabeçalho e o corpo atravessam as fronteiras)
  const reader = new st.FrameReader()
  const got = []
  for (let i = 0; i < stream.length; i += 7) got.push(...reader.push(new Uint8Array(stream.subarray(i, i + 7))))
  assert.deepEqual(got.map((r) => r.tag), ['PING', 'JPEG', 'LOCK', 'JPEG', 'STOP'])
  assert.deepEqual([...got[1].data], [...jpeg(1)])
  assert.deepEqual([...got[3].data.subarray(0, 4)], [0xff, 0xd8, 2, 2])
  assert.equal(reader.pending, 0)
  // byte a byte
  const slow = new st.FrameReader()
  let count = 0
  for (const b of stream) count += slow.push(new Uint8Array([b])).length
  assert.equal(count, 5)
})

test('FrameReader: etiqueta desconhecida é descartada, STOP com motivo estranho vira null, registro acima de 8 MB lança', () => {
  const reader = new st.FrameReader()
  const out = reader.push(new Uint8Array(Buffer.concat([rec('NOVO', Buffer.from('abc')), rec('STOP', Buffer.from('coisa')), rec('PING')])))
  assert.deepEqual(out, [{ tag: 'STOP', reason: null }, { tag: 'PING' }])
  const head = Buffer.alloc(8)
  head.write('JPEG', 0, 'ascii')
  head.writeUInt32BE(st.MAX_RECORD_BYTES + 1, 4)
  assert.throws(() => new st.FrameReader().push(new Uint8Array(head)), st.FrameStreamError)
  // o limite em si passa a esperar o corpo (sem lançar)
  head.writeUInt32BE(st.MAX_RECORD_BYTES, 4)
  const waiting = new st.FrameReader()
  assert.deepEqual(waiting.push(new Uint8Array(head)), [])
})

test('FrameReader: cresce o buffer e reaproveita o espaço de quadros grandes seguidos sem perder bytes', () => {
  const reader = new st.FrameReader()
  let total = 0
  for (let i = 0; i < 40; i++) {
    const data = jpeg(i % 200, 50000 + i * 1000)
    const bytes = rec('JPEG', data)
    for (let off = 0; off < bytes.length; off += 16384) {
      for (const r of reader.push(new Uint8Array(bytes.subarray(off, off + 16384)))) {
        total++
        assert.equal(r.data.length, data.length)
        assert.equal(r.data[5], i % 200)
      }
    }
  }
  assert.equal(total, 40)
})

test('recordStep: JPEG mostra, LOCK trava, PING avisa, STOP encerra com o motivo certo', () => {
  assert.deepEqual(st.recordStep({ tag: 'JPEG', data: new Uint8Array(3) }).kind, 'frame')
  assert.deepEqual(st.recordStep({ tag: 'LOCK' }), { kind: 'locked' })
  assert.deepEqual(st.recordStep({ tag: 'PING' }), { kind: 'alive' })
  assert.deepEqual(st.recordStep({ tag: 'STOP', reason: 'parada' }), { kind: 'end', error: 'stopped' })
  assert.deepEqual(st.recordStep({ tag: 'STOP', reason: null }), { kind: 'end', error: 'stopped' })
  assert.deepEqual(st.recordStep({ tag: 'STOP', reason: 'tempo' }), { kind: 'end', error: 'time' })
  assert.deepEqual(st.recordStep({ tag: 'STOP', reason: 'jogo' }), { kind: 'end', error: 'game' })
  assert.deepEqual(st.recordStep({ tag: 'STOP', reason: 'outra' }), { kind: 'end', error: 'busy' })
  assert.deepEqual(st.recordStep({ tag: 'STOP', reason: 'captura' }), { kind: 'fail' })
})

test('plano B: duas falhas em 10 s mandam para o quadro a quadro; falhas velhas não contam', () => {
  let h = []
  let r = st.noteStreamFailure(h, 1000)
  assert.equal(r.fallback, false)
  r = st.noteStreamFailure(r.history, 5000)
  assert.equal(r.fallback, true)
  // a primeira foi há mais de 10 s
  r = st.noteStreamFailure(st.noteStreamFailure([], 0).history, 10500)
  assert.equal(r.fallback, false)
  assert.deepEqual(r.history, [10500])
  assert.equal(st.STREAM_FIRST_MS, 3000)
})

test('canStreamBody: este ambiente tem Response com body', () => {
  assert.equal(st.canStreamBody(), true)
})

test('rodapé: q/s nos últimos 5 s, dados da sessão e formatos', () => {
  const m = st.createMeter()
  assert.equal(m.rate(0), 0)
  for (const t of [0, 200, 400, 600, 800]) m.add(50000, t)
  assert.equal(m.rate(1000), 5, '5 quadros em 1 s')
  assert.equal(m.bytes, 250000)
  // passados 5 s do último a conta cai a zero
  assert.equal(m.rate(7000), 0)
  const slow = st.createMeter()
  slow.add(1000, 0)
  slow.add(1000, 4000)
  assert.equal(slow.rate(5000), 0.4, '2 quadros em 5 s')
  assert.equal(st.formatData(0), '0 KB')
  assert.equal(st.formatData(480 * 1024), '480 KB')
  assert.equal(st.formatData(3.24 * 1024 * 1024), '3,2 MB')
  assert.equal(st.formatData(48 * 1024 * 1024), '48 MB')
  assert.equal(st.footerText(4.8, 3.2 * 1024 * 1024), '4,8 q/s · 3,2 MB nesta sessão')
  assert.equal(st.footerText(0, 0), '0,0 q/s · 0 KB nesta sessão')
  assert.equal(st.footerText(12.4, 1024 * 1024), '12 q/s · 1,0 MB nesta sessão')
})

test('Economia de dados: guardada em notch.screen.save.v1; sem nada guardado liga com saveData ou 4G/5G', () => {
  assert.equal(st.SAVE_KEY, 'notch.screen.save.v1')
  const mem = (initial) => {
    const map = new Map(initial ? [[st.SAVE_KEY, initial]] : [])
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), map }
  }
  assert.equal(st.readSave(mem(null), undefined), false)
  assert.equal(st.readSave(mem(null), { saveData: true }), true)
  assert.equal(st.readSave(mem(null), { type: 'cellular' }), true)
  assert.equal(st.readSave(mem(null), { type: 'wifi' }), false)
  assert.equal(st.readSave(mem('1'), { type: 'wifi' }), true, 'o que a pessoa escolheu vale mais')
  assert.equal(st.readSave(mem('0'), { saveData: true, type: 'cellular' }), false)
  assert.equal(st.readSave(null, { saveData: true }), true)
  const s = mem(null)
  st.writeSave(s, true)
  assert.equal(s.map.get(st.SAVE_KEY), '1')
  st.writeSave(s, false)
  assert.equal(s.map.get(st.SAVE_KEY), '0')
  const blocked = { getItem: () => { throw new Error('bloqueado') }, setItem: () => { throw new Error('bloqueado') } }
  assert.equal(st.readSave(blocked, { type: 'cellular' }), true)
  st.writeSave(blocked, true) // não lança
})

// ---------- Wake Lock ----------

function fakeBrowser({ api: hasApi = true, visible = true, deny = false } = {}) {
  const listeners = new Set()
  const sentinels = []
  const doc = {
    visibilityState: visible ? 'visible' : 'hidden',
    addEventListener: (_t, fn) => listeners.add(fn),
    removeEventListener: (_t, fn) => listeners.delete(fn),
  }
  const nav = hasApi
    ? {
        wakeLock: {
          request: async () => {
            if (deny) throw new Error('negado')
            const releasers = []
            const sentinel = { released: false, release: async () => { sentinel.released = true; releasers.forEach((f) => f()) }, addEventListener: (_t, fn) => releasers.push(fn) }
            sentinels.push(sentinel)
            return sentinel
          },
        },
      }
    : {}
  const setVisible = (v) => {
    doc.visibilityState = v ? 'visible' : 'hidden'
    listeners.forEach((fn) => fn())
  }
  return { doc, nav, sentinels, setVisible, listeners }
}
const tick = () => new Promise((r) => setTimeout(r, 5))

test('Wake Lock: pede ao abrir, solta ao sair; escondida o navegador solta e ao voltar pede de novo', async () => {
  const b = fakeBrowser()
  const lock = wl.createWakeLock(b.nav, b.doc)
  lock.start()
  await tick()
  assert.equal(b.sentinels.length, 1)
  assert.equal(lock.held, true)
  lock.start() // repetir não pede de novo
  await tick()
  assert.equal(b.sentinels.length, 1)
  // o navegador solta sozinho ao esconder a aba
  b.setVisible(false)
  await b.sentinels[0].release()
  assert.equal(lock.held, false)
  await tick()
  assert.equal(b.sentinels.length, 1, 'escondida não pede')
  b.setVisible(true)
  await tick()
  assert.equal(b.sentinels.length, 2, 'ao voltar pede de novo')
  assert.equal(lock.held, true)
  lock.stop()
  assert.equal(b.sentinels[1].released, true)
  assert.equal(lock.held, false)
  assert.equal(b.listeners.size, 0, 'tira o ouvinte da página')
  b.setVisible(true)
  await tick()
  assert.equal(b.sentinels.length, 2, 'parado não pede mais')
})

test('Wake Lock: sem a API, pedido negado ou parar enquanto o pedido anda não dá erro nem deixa bloqueio preso', async () => {
  const none = fakeBrowser({ api: false })
  const a = wl.createWakeLock(none.nav, none.doc)
  a.start()
  await tick()
  assert.equal(a.held, false)
  a.stop()
  const denied = fakeBrowser({ deny: true })
  const d = wl.createWakeLock(denied.nav, denied.doc)
  d.start()
  await tick()
  assert.equal(d.held, false)
  d.stop()
  const hidden = fakeBrowser({ visible: false })
  const h = wl.createWakeLock(hidden.nav, hidden.doc)
  h.start()
  await tick()
  assert.equal(hidden.sentinels.length, 0, 'aba escondida não pede')
  h.stop()
  // parar logo depois de pedir
  const quick = fakeBrowser()
  const q = wl.createWakeLock(quick.nav, quick.doc)
  q.start()
  q.stop()
  await tick()
  assert.ok(quick.sentinels.every((s) => s.released), 'o que chegou depois do stop é solto')
  assert.equal(q.held, false)
})

// ---------- pedido da corrente (fetch falso) ----------

const NOTE = { host: 'avell.tail1234.ts.net', token: 'abc' }
const withFetch = async (impl, fn) => {
  const real = globalThis.fetch
  globalThis.fetch = impl
  try {
    return await fn()
  } finally {
    globalThis.fetch = real
  }
}
const streamBody = (chunks) =>
  new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(new Uint8Array(c))
      controller.close()
    },
  })
const FRAMES = { 'Content-Type': 'application/vnd.notch.frames', 'Cache-Control': 'no-store' }

test('screenStream: entrega os registros, para no STOP e pede ?save=1 com o Bearer e sem cookie', async () => {
  const calls = []
  const bytes = Buffer.concat([rec('PING'), rec('JPEG', jpeg(7)), rec('STOP', Buffer.from('parada'))])
  const got = []
  const end = await withFetch(
    async (url, init) => {
      calls.push({ url, init })
      return new Response(streamBody([bytes.subarray(0, 11), bytes.subarray(11)]), { status: 200, headers: FRAMES })
    },
    () => api.screenStream(NOTE, { save: true, signal: new AbortController().signal, onRecord: (r) => got.push(r) }),
  )
  assert.deepEqual(end, { kind: 'stopped' })
  assert.deepEqual(got.map((r) => r.tag), ['PING', 'JPEG', 'STOP'])
  assert.equal(calls[0].url, 'https://avell.tail1234.ts.net/api/screen/stream?save=1')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer abc')
  assert.equal(calls[0].init.credentials, 'omit')
  assert.equal(calls[0].init.referrerPolicy, 'no-referrer')
  assert.equal(calls[0].init.cache, 'no-store')
  const plain = await withFetch(
    async (url) => {
      calls.push({ url })
      return new Response(streamBody([rec('PING')]), { status: 200, headers: FRAMES })
    },
    () => api.screenStream(NOTE, { save: false, signal: new AbortController().signal, onRecord: () => {} }),
  )
  assert.deepEqual(plain, { kind: 'closed' }, 'fechou sem STOP')
  assert.equal(calls[1].url, 'https://avell.tail1234.ts.net/api/screen/stream')
})

test('screenStream: recusa antes de começar = status; tipo errado = unsupported; rede e cancelamento são diferentes', async () => {
  const refused = await withFetch(
    async () => new Response(JSON.stringify({ error: 'parada' }), { status: 409, headers: { 'Content-Type': 'application/json' } }),
    () => api.screenStream(NOTE, { save: false, signal: new AbortController().signal, onRecord: () => {} }),
  )
  assert.deepEqual(refused, { kind: 'status', status: 409, error: 'parada' })
  const proxy = await withFetch(
    async () => new Response(streamBody([rec('PING')]), { status: 200, headers: { 'Content-Type': 'text/html' } }),
    () => api.screenStream(NOTE, { save: false, signal: new AbortController().signal, onRecord: () => {} }),
  )
  assert.deepEqual(proxy, { kind: 'unsupported' })
  const down = await withFetch(
    async () => {
      throw new TypeError('rede')
    },
    () => api.screenStream(NOTE, { save: false, signal: new AbortController().signal, onRecord: () => {} }),
  )
  assert.deepEqual(down, { kind: 'network' })
  const ctl = new AbortController()
  const cancelled = await withFetch(
    async (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new DOMException('abortado', 'AbortError')))
        ctl.abort()
      }),
    () => api.screenStream(NOTE, { save: false, signal: ctl.signal, onRecord: () => {} }),
  )
  assert.deepEqual(cancelled, { kind: 'aborted' })
  const badHost = await withFetch(
    async () => {
      throw new Error('não devia chamar')
    },
    () => api.screenStream({ host: 'evil.example.com', token: 'abc' }, { save: false, signal: new AbortController().signal, onRecord: () => {} }),
  )
  assert.deepEqual(badHost, { kind: 'network' }, 'o token nunca vai a outro host')
  const huge = Buffer.alloc(8)
  huge.write('JPEG', 0, 'ascii')
  huge.writeUInt32BE(st.MAX_RECORD_BYTES + 1, 4)
  const broken = await withFetch(
    async () => new Response(streamBody([huge]), { status: 200, headers: FRAMES }),
    () => api.screenStream(NOTE, { save: false, signal: new AbortController().signal, onRecord: () => {} }),
  )
  assert.deepEqual(broken, { kind: 'network' }, 'registro fora do contrato derruba a corrente')
})

test('só a economia de dados fica no aparelho: o visualizador não toca em armazenamento e o screen-stream guarda só a chave do booleano', () => {
  const read = (f) => fs.readFileSync(new URL('../../src/phone/' + f, import.meta.url), 'utf8').replace(/\/\/ .*$/gm, '')
  assert.ok(!/localStorage|sessionStorage|indexedDB|caches\./.test(read('screen.tsx')), 'screen.tsx não guarda nada')
  assert.ok(!/localStorage|sessionStorage|indexedDB|caches\./.test(read('use-wake-lock.ts')))
  const stream = read('screen-stream.ts')
  // desde a parte 5 também fica o modo do controle (toque direto ou touchpad), na chave notch.screen.mode.v1
  assert.deepEqual([...stream.matchAll(/(?:get|set)Item\(([^)]*)\)/g)].map((m) => m[1].trim()).sort(), ['MODE_KEY', 'MODE_KEY, mode', 'SAVE_KEY', "SAVE_KEY, on ? '1' : '0'"].sort())
  assert.ok(!/sessionStorage|indexedDB|caches\.|FileReader|navigator\.share|\.download\b|createElement\('a'\)|window\.open|FormData|console\./.test(stream + read('screen-api.ts')))
  assert.ok(read('screen.tsx').includes('URL.createObjectURL') && read('screen.tsx').includes('URL.revokeObjectURL'), 'o quadro vira URL local e é solto')
})
