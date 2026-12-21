// Celular › App mais leve e direto (parte 7): resumo numa consulta só (summary-logic.ts, note-live.ts) e abrir direto no note de sempre (panel-store.ts).
// Rodar (em notch2/ui): node --test tools/testes/resumo.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const sum = await import('../../src/phone/summary-logic.ts')
const live = await import('../../src/phone/note-live.ts')
const store = await import('../../src/phone/panel-store.ts')

const state = { pc: { name: 'Avell' }, notch: { alive: true }, gameMode: false, claude: { sessions: [], requests: [] } }
const data = (etag) => ({ etag, state: {}, pc: null, clipboard: null, outbox: [] })

test('parseSummary: etag e estado obrigatórios; pedaço ruim some sem derrubar o resto', () => {
  const ok = sum.parseSummary({ etag: '0123456789abcdef', state, pc: { oops: 1 }, clipboard: null, outbox: { items: [] } })
  assert.equal(ok.etag, '0123456789abcdef')
  assert.equal(ok.pc, null)
  assert.equal(ok.clipboard, null)
  assert.deepEqual(ok.outbox, [])
  assert.equal(sum.parseSummary({ etag: 'x', state }), null)
  assert.equal(sum.parseSummary({ etag: '0123456789abcdef', state: {} }), null)
  assert.equal(sum.parseSummary(null), null)
})

test('sinceQuery: só etag no formato vai na URL', () => {
  assert.equal(sum.sinceQuery('0123456789abcdef'), '?since=0123456789abcdef')
  assert.equal(sum.sinceQuery('../x'), '')
  assert.equal(sum.sinceQuery(null), '')
})

test('LiveLoop: manda o etag de volta, refresh larga a consulta aberta, stop para tudo', async () => {
  const sinces = []
  let n = 0
  const events = []
  const deps = {
    summary: async (since, signal) => {
      sinces.push(since)
      n += 1
      if (n === 2) await new Promise((r) => signal.addEventListener('abort', r, { once: true })) // consulta segura
      else await new Promise((r) => setTimeout(r, 5))
      return signal.aborted ? { ok: false, error: 'network' } : { ok: true, data: data(`000000000000000${n}`) }
    },
    legacy: async () => ({ ok: false, error: 'network' }),
    sleep: (ms) => new Promise((r) => setTimeout(r, 1)),
    retryMs: () => 0,
  }
  const loop = new live.LiveLoop(deps, (e) => events.push(e))
  loop.start()
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(sinces[0], null)
  assert.equal(sinces[1], '0000000000000001')
  loop.refresh()
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(sinces[2], null, 'refresh volta a pedir sem etag')
  loop.stop()
  const calls = sinces.length
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(sinces.length, calls)
  assert.equal(loop.running, false)
})

test('LiveLoop: ponte sem a rota (404) cai nas rotas separadas; 429 tenta de novo; falha avisa o erro', async () => {
  const modes = []
  let legacyCalls = 0
  const loop = new live.LiveLoop(
    { summary: async () => ({ ok: false, error: 'old' }), legacy: async () => (legacyCalls++, { ok: true, data: data('') }), sleep: async () => new Promise((r) => setTimeout(r, 5)), retryMs: () => 0 },
    (e) => modes.push(e.mode),
  )
  loop.start()
  await new Promise((r) => setTimeout(r, 40))
  loop.stop()
  assert.ok(legacyCalls >= 2)
  assert.equal(modes[0], 'legacy')

  const errors = []
  let tries = 0
  const loop2 = new live.LiveLoop(
    { summary: async () => (++tries === 1 ? { ok: false, error: 'busy' } : tries === 2 ? { ok: false, error: 'revoked' } : { ok: false, error: 'network' }), legacy: async () => ({ ok: false, error: 'network' }), sleep: async () => new Promise((r) => setTimeout(r, 5)), retryMs: () => 0 },
    (e) => errors.push(e.error),
  )
  loop2.start()
  await new Promise((r) => setTimeout(r, 40))
  loop2.stop()
  assert.equal(errors[0], 'revoked', 'o 429 não aparece como erro')
})

test('abrir direto: único note ou usado há menos de 10 min; senão lista; só no app instalado', () => {
  const t = (id) => ({ id, kind: 'tailnet', host: `${id}.x.ts.net`, label: id, pcName: '', token: 't', deviceId: '', deviceName: '', addedAt: '' })
  const now = 1_000_000_000_000
  assert.equal(store.startNote([t('aaaaaa')], null, now).id, 'aaaaaa')
  const two = [t('aaaaaa'), t('bbbbbb')]
  assert.equal(store.startNote(two, null, now), null)
  assert.equal(store.startNote(two, { id: 'bbbbbb', at: now - 5 * 60_000 }, now).id, 'bbbbbb')
  assert.equal(store.startNote(two, { id: 'bbbbbb', at: now - 11 * 60_000 }, now), null)
  assert.equal(store.startNote(two, { id: 'cccccc', at: now - 1000 }, now), null)
  assert.equal(store.startNote(two, { id: 'bbbbbb', at: now + 3_600_000 }, now), null)
  const mem = new Map()
  const st = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) }
  store.saveLast(st, 'bbbbbb', now)
  assert.deepEqual(store.loadLast(st), { id: 'bbbbbb', at: now })
  mem.set(store.LAST_KEY, '{lixo')
  assert.equal(store.loadLast(st), null)
  assert.equal(store.isInstalledApp({ matchMedia: () => ({ matches: true }) }), true)
  assert.equal(store.isInstalledApp({ matchMedia: () => ({ matches: false }) }), false)
})
