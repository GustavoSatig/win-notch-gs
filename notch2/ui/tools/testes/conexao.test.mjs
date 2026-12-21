// Celular › Conexão que não cai à toa: saúde da conexão por note (src/phone/link-health.ts), o 503 "iniciando" e o tempo limite adaptativo no cliente
// (src/phone/phone-api.ts), os textos e o ritmo de nova tentativa do painel.
// Rodar (em notch2/ui): node --test tools/testes/conexao.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const health = await import('../../src/phone/link-health.ts')
const logic = await import('../../src/phone/phone-logic.ts')
const seen = await import('../../src/phone/panel-seen.ts')
const { EMPTY_HEALTH: E } = health

const fail = (h, kind, t) => health.recordFailure(h, kind, t)
const ok = (h, rtt) => health.recordSuccess(h, rtt)

test('classifyFailure: sem resposta = rede; 502/503/504 sem JSON da ponte e 503 "iniciando" = notch reiniciando; erro da ponte (JSON) = caminho bom', () => {
  assert.equal(health.classifyFailure(0, null), 'network')
  assert.equal(health.classifyFailure(503, { error: 'iniciando' }), 'starting')
  assert.equal(health.classifyFailure(502, null), 'starting')
  assert.equal(health.classifyFailure(503, null), 'starting')
  assert.equal(health.classifyFailure(504, 'texto solto'), 'starting')
  assert.equal(health.classifyFailure(502, { mensagem: 'x' }), 'starting', 'JSON sem "error" não é da ponte')
  assert.equal(health.classifyFailure(502, { error: 'interno' }), null, 'JSON da ponte com error continua erro (a ponte respondeu)')
  assert.equal(health.classifyFailure(403, { error: 'dono' }), null)
  assert.equal(health.classifyFailure(401, { error: 'token' }), null)
  assert.equal(health.classifyFailure(200, { ok: true }), null)
  assert.equal(health.classifyFailure(500, null), null, '500 sem corpo é erro do servidor, não de caminho')
})

test('1ª falha = Reconectando (nova tentativa em 2 s); 2ª = Reconectando (5 s); 3ª = Fora de alcance, depois a cada 15 s', () => {
  let h = ok(E, 300)
  assert.equal(health.linkState(h, 0), 'ok')
  assert.equal(health.retryDelayMs(h), 0)
  h = fail(h, 'network', 10000)
  assert.equal(health.linkState(h, 10000), 'retrying')
  assert.equal(health.retryDelayMs(h), 2000)
  h = fail(h, 'network', 12000)
  assert.equal(health.linkState(h, 12000), 'retrying')
  assert.equal(health.retryDelayMs(h), 5000)
  h = fail(h, 'network', 17000)
  assert.equal(health.linkState(h, 17000), 'network')
  assert.equal(health.retryDelayMs(h), 15000)
  h = fail(h, 'network', 32000)
  assert.equal(health.linkState(h, 32000), 'network')
  assert.equal(health.retryDelayMs(h), 15000)
})

test('12 s sem sucesso também viram Fora de alcance, mesmo com menos de 3 falhas (tempos limite longos)', () => {
  let h = fail(E, 'network', 1000)
  h = fail(h, 'network', 11000)
  assert.equal(h.failures, 2)
  assert.equal(health.linkState(h, 11000), 'retrying', '10 s desde a 1ª')
  assert.equal(health.linkState(h, 13000), 'network', '12 s desde a 1ª')
})

test('consultas paralelas que falham juntas contam uma falha só (o card não vai a Fora de alcance de um golpe)', () => {
  let h = ok(E, 200)
  for (let i = 0; i < 4; i++) h = fail(h, 'network', 5000 + i * 100) // quatro consultas do mesmo ciclo
  assert.equal(h.failures, 1)
  assert.equal(health.linkState(h, 5400), 'retrying')
  assert.equal(h.firstFailAt, 5000)
})

test('um sucesso zera tudo; depois de falhar volta a ok', () => {
  let h = fail(fail(E, 'network', 0), 'network', 3000)
  assert.equal(h.failures, 2)
  h = ok(h, 400)
  assert.equal(h.failures, 0)
  assert.equal(health.linkState(h, 4000), 'ok')
  assert.equal(h.kind, null)
})

test('notch reiniciando: a 1ª falha desse tipo ainda é Reconectando; a partir da 2ª vira "PC ligado, notch fechado ou reiniciando" e nunca Fora de alcance', () => {
  let h = fail(E, 'starting', 0)
  assert.equal(health.linkState(h, 0), 'retrying')
  h = fail(h, 'starting', 2000)
  assert.equal(health.linkState(h, 2000), 'starting')
  h = fail(h, 'starting', 7000)
  h = fail(h, 'starting', 30000)
  assert.equal(health.linkState(h, 60000), 'starting', 'o PC responde: não é falta de alcance, por mais que dure')
  assert.equal(health.retryDelayMs(h), 5000, 'notch reiniciando volta rápido: nunca espera 15 s (o card ficava preso depois de a ponte voltar)')
  assert.equal(health.STARTING_TEXT, 'O PC está ligado, mas o notch está fechado ou reiniciando')
  // rede depois de starting: o último tipo manda
  h = fail(h, 'network', 90000)
  assert.equal(health.linkState(h, 90000), 'network')
})

test('lenta: mediana dos últimos 5 tempos acima de 1500 ms; um tempo ruim isolado não basta', () => {
  let h = E
  for (const rtt of [300, 280, 2500, 310, 290]) h = ok(h, rtt)
  assert.equal(health.medianRtt(h), 300)
  assert.equal(health.linkState(h, 0), 'ok')
  h = E
  for (const rtt of [1800, 1700, 2500, 900, 1600]) h = ok(h, rtt)
  assert.equal(health.medianRtt(h), 1700)
  assert.equal(health.linkState(h, 0), 'slow')
  h = ok(ok(ok(h, 200), 200), 200) // só os 5 últimos contam: 900, 1600, 200, 200, 200
  assert.equal(health.medianRtt(h), 200)
  assert.equal(h.rtts.length, 5)
  assert.equal(health.linkState(h, 0), 'ok')
})

test('tempo limite = entre 4 e 10 s, 3 × mediana + 1 s', () => {
  assert.equal(health.requestTimeoutMs(E), 4000, 'sem medida: 4 s')
  assert.equal(health.requestTimeoutMs(ok(E, 100)), 4000, '3 × 100 + 1000 = 1300: sobe para o piso')
  assert.equal(health.requestTimeoutMs(ok(E, 1300)), 4900)
  assert.equal(health.requestTimeoutMs(ok(E, 3000)), 10000)
  assert.equal(health.requestTimeoutMs(ok(E, 20000)), 10000, 'teto de 10 s')
  const h = [276, 912, 329, 1277, 640].reduce(ok, E) // o relé do dia 20/12
  assert.equal(health.medianRtt(h), 640)
  assert.equal(health.requestTimeoutMs(h), 4000, '3 × 640 + 1000 = 2920: fica no piso de 4 s')
})

test('faixa do celular: sem internet, ou todos fora de alcance com internet = Tailscale do celular; algum respondendo = nada', () => {
  assert.equal(health.phoneBanner([], true), null)
  assert.equal(health.phoneBanner(['network'], true), 'tailscale')
  assert.equal(health.phoneBanner(['network', 'network'], true), 'tailscale')
  assert.equal(health.phoneBanner(['network', 'ok'], true), null)
  assert.equal(health.phoneBanner(['network', 'slow'], true), null)
  assert.equal(health.phoneBanner(['network', 'retrying'], true), null, 'ainda tentando: não acusa o Tailscale')
  assert.equal(health.phoneBanner(['network', null], true), null)
  assert.equal(health.phoneBanner(['network', 'starting'], true), null, 'um PC responde: o Tailscale do celular está bom')
  assert.equal(health.phoneBanner(['network'], false), 'offline')
  assert.equal(health.phoneBanner(['ok'], false), null, 'se algum note respondeu, a internet existe')
  assert.equal(health.TAILSCALE_PHONE_TEXT, 'Nenhum PC responde. O Tailscale deste celular pode estar desligado.')
  assert.equal(health.OFFLINE_PHONE_TEXT, 'Sem internet no celular')
  assert.equal(health.TAILSCALE_INTENT, 'intent://#Intent;package=com.tailscale.ipn;end')
})

test('textos e erros: 503 vira "starting" (card e detalhe); "Reconectando…" e "Conexão lenta" existem; o 403 "dono" continua "owner"', () => {
  assert.equal(logic.errorKind(503, 'state'), 'starting')
  assert.equal(logic.errorKind(503, 'pair'), 'starting')
  assert.equal(logic.errorKind(403, 'state'), 'owner')
  assert.equal(logic.errorKind(0, 'state'), 'network')
  assert.equal(logic.errorKind(500, 'state'), 'server')
  assert.equal(logic.cardStateFromError('starting'), 'starting')
  assert.equal(logic.CARD_TEXT.retrying, 'Reconectando…')
  assert.equal(logic.CARD_TEXT.starting, health.STARTING_TEXT)
  assert.match(logic.ERROR_TEXT.starting, /notch está fechado ou reiniciando/)
  assert.equal(health.SLOW_TEXT, 'Conexão lenta')
  // o texto que já existia não mudou
  assert.equal(logic.CARD_TEXT.network, 'Fora de alcance (desligado ou sem Tailscale)')
})

test('ritmo do painel: note com falha usa o intervalo do link-health (2 s, 5 s, 15 s); sem falha vale o de sempre', () => {
  const NOW = 1_000_000
  assert.equal(seen.pollDue('retrying', NOW, NOW + 1400, 2000), false)
  assert.equal(seen.pollDue('retrying', NOW, NOW + 1500, 2000), true, 'folga de 500 ms do relógio de 1 s')
  assert.equal(seen.pollDue('retrying', NOW, NOW + 4000, 5000), false)
  assert.equal(seen.pollDue('retrying', NOW, NOW + 4500, 5000), true)
  assert.equal(seen.pollDue('network', NOW, NOW + 14000, 15000), false)
  assert.equal(seen.pollDue('network', NOW, NOW + 14500, 15000), true)
  assert.equal(seen.pollDue('ok', NOW, NOW + 4500, 0), true, 'retryMs 0 = ritmo normal')
  assert.equal(seen.pollDue('ok', NOW, NOW + 4500, undefined), true)
})

// ---------- phone-api.ts: o 503, o tempo limite e a saúde por endereço ----------

const HOST = 'avell.tail1234.ts.net'
const OTHER = 'outro.tail1234.ts.net'

function installFetch(handler) {
  globalThis.window = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout }
  const timers = []
  globalThis.window.setTimeout = (fn, ms) => {
    timers.push(ms)
    return setTimeout(fn, ms)
  }
  globalThis.fetch = async (url, init) => handler(url, init)
  return timers
}
const jsonRes = (status, body) => ({ status, json: async () => body })
const stateOk = { pc: { name: 'Avell' }, notch: { alive: true }, gameMode: false, claude: { sessions: [], requests: [] } }

test('phone-api: 502 sem JSON do `serve` vira 503 "iniciando" (card "notch reiniciando"); 503 da ponte idem; 403 "dono" segue owner', async () => {
  const api = await import('../../src/phone/phone-api.ts')
  api.resetLinkHealth()
  let reply = jsonRes(502, null)
  reply.json = async () => {
    throw new SyntaxError('sem JSON')
  }
  installFetch(() => reply)
  const note = { host: HOST, token: 'x' }
  assert.deepEqual(await api.fetchState(note), { ok: false, error: 'starting' })
  reply = jsonRes(503, { error: 'iniciando' })
  assert.deepEqual(await api.fetchState(note), { ok: false, error: 'starting' })
  reply = jsonRes(403, { error: 'dono' })
  assert.deepEqual(await api.fetchState(note), { ok: false, error: 'owner' })
  reply = jsonRes(502, { error: 'interno' })
  assert.deepEqual(await api.fetchState(note), { ok: false, error: 'server' }, 'JSON da ponte com error continua erro')
  delete globalThis.window
})

test('phone-api: a saúde da conexão é por endereço; resposta da ponte (até 401/403) conta como caminho bom; falhas seguidas levam a "network"', async () => {
  const api = await import('../../src/phone/phone-api.ts')
  api.resetLinkHealth()
  let status = 200
  let throwNow = false
  installFetch((url) => {
    if (throwNow) throw new TypeError('Failed to fetch')
    return jsonRes(status, status === 200 ? stateOk : { error: 'token' })
  })
  const note = { host: HOST, token: 'x' }
  await api.fetchState(note)
  assert.equal(api.linkHealth(HOST).failures, 0)
  assert.equal(api.linkHealth(HOST).rtts.length, 1)
  assert.equal(api.linkHealth(OTHER).rtts.length, 0, 'outro endereço não é afetado')
  status = 401
  await api.fetchState(note)
  assert.equal(api.linkHealth(HOST).failures, 0, '401 da ponte = o caminho está bom')
  throwNow = true
  await api.fetchState(note)
  assert.equal(api.linkHealth(HOST).failures, 1)
  assert.equal(health.linkState(api.linkHealth(HOST), Date.now()), 'retrying')
  assert.equal(api.linkHealth(OTHER).failures, 0)
  throwNow = false
  status = 200
  await api.fetchState(note)
  assert.equal(api.linkHealth(HOST).failures, 0, 'voltou: zera')
  delete globalThis.window
})

test('phone-api: o tempo limite acompanha a latência medida (4 s sem medida; 3 × mediana + 1 s depois); consulta com tempo próprio não entra na saúde', async () => {
  const api = await import('../../src/phone/phone-api.ts')
  api.resetLinkHealth()
  const timers = installFetch(() => jsonRes(200, stateOk))
  const note = { host: HOST, token: 'x' }
  await api.fetchState(note)
  assert.equal(timers.at(-1), 4000)
  // simula um relé lento: a mediana vira ~2 s
  const slow = [2000, 2000, 2000].reduce((h, rtt) => health.recordSuccess(h, rtt), api.linkHealth(HOST))
  assert.equal(health.requestTimeoutMs(slow), 7000)
  // consulta com tempo próprio (mirror/long-poll) não mexe na saúde
  const before = api.linkHealth(HOST)
  await api.fetchMirror(note, '', 0, new AbortController().signal)
  assert.equal(api.linkHealth(HOST), before)
  assert.equal(timers.at(-1), 35000)
  delete globalThis.window
})

test('phone-api: consulta cancelada por quem chamou (trocar de tela) não conta como falha de conexão', async () => {
  const api = await import('../../src/phone/phone-api.ts')
  api.resetLinkHealth()
  const controller = new AbortController()
  installFetch(() => {
    controller.abort()
    throw new DOMException('abortado', 'AbortError')
  })
  const result = await api.fetchMirror({ host: HOST, token: 'x' }, '', 0, controller.signal)
  assert.equal(result.status, 0)
  assert.equal(api.linkHealth(HOST).failures, 0)
  delete globalThis.window
})
