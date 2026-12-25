// Resumo numa consulta só (summary.js + GET /api/summary): segura sem novidade, volta na hora com cada evento, números do PC no máximo a cada pcEveryMs,
// cancelada ao desconectar, 429 para a 2ª consulta do mesmo aparelho, segurança igual às outras rotas.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const { boot, pairDevice, call, request, asOwner, bearer, sleep, cleanup, writeRequest } = require('./ajuda');
const { createSummary } = require('../summary');

/** Fontes falsas que o teste muda à mão */
function fakes(overrides = {}) {
  const f = {
    state: { pc: { name: 'avell' }, notch: { alive: true }, mirror: { enabled: false }, gameMode: false, claude: { sessions: [], requests: [] } },
    clip: null,
    files: { items: [] },
    pc: { pc: { cpu: 10, ram: 40 }, problem: null, claude: { accounts: [] } },
    pcCalls: 0,
    ...overrides,
  };
  f.api = {
    readState: () => f.state,
    peekClip: () => f.clip,
    listOutbox: () => f.files,
    pcState: async () => {
      f.pcCalls += 1;
      return f.pc;
    },
  };
  return f;
}

test('resumo: sem etag responde na hora com os 4 pedaços; com o etag igual segura e responde de qualquer jeito', async () => {
  const f = fakes();
  const s = createSummary({ ...f.api, holdMs: 300, checkMs: 30, pcEveryMs: 60000 });
  const first = await s.poll('a', {});
  assert.match(first.etag, /^[0-9a-f]{16}$/);
  assert.deepEqual(Object.keys(first).sort(), ['clipboard', 'etag', 'outbox', 'pc', 'state']);
  assert.equal(first.clipboard, null);
  const t0 = Date.now();
  const held = await s.poll('a', { since: first.etag });
  assert.ok(Date.now() - t0 >= 250, 'segurou até o tempo');
  assert.equal(held.etag, first.etag, 'nada mudou: mesmo etag');
  assert.equal(f.pcCalls, 1, 'números do PC lidos uma vez só dentro do prazo de pcEveryMs');
});

test('resumo: pedido do Claude, texto, arquivo, notch e Modo Jogo voltam na hora', async () => {
  const f = fakes();
  const s = createSummary({ ...f.api, holdMs: 5000, checkMs: 20, pcEveryMs: 60000 });
  const base = await s.poll('a', {});
  /** muda algo 100 ms depois do início da espera e mede o tempo até a resposta */
  const wakes = async (change) => {
    const before = (await s.poll('a', {})).etag;
    const started = Date.now();
    setTimeout(change, 100);
    const next = await s.poll('a', { since: before });
    assert.notEqual(next.etag, before);
    assert.ok(Date.now() - started < 2500, `voltou na hora (${Date.now() - started} ms)`);
    return next;
  };
  const r1 = await wakes(() => (f.state = { ...f.state, claude: { sessions: [], requests: [{ id: 'r-1' }] } }));
  assert.equal(r1.state.claude.requests.length, 1);
  const r2 = await wakes(() => (f.clip = { id: 'c1', length: 5, createdAt: 'x' }));
  assert.equal(r2.clipboard.id, 'c1');
  const r3 = await wakes(() => (f.files = { items: [{ id: 'f1', name: 'a.pdf', size: 1, expiresAt: 'x' }] }));
  assert.equal(r3.outbox.items.length, 1);
  const r4 = await wakes(() => (f.state = { ...f.state, notch: { alive: false } }));
  assert.equal(r4.state.notch.alive, false);
  const r5 = await wakes(() => (f.state = { ...f.state, gameMode: true }));
  assert.equal(r5.state.gameMode, true);
  assert.notEqual(base.etag, r5.etag);
});

test('resumo: os números do PC são lidos no máximo a cada pcEveryMs, também com a consulta em espera', async () => {
  const f = fakes();
  const s = createSummary({ ...f.api, holdMs: 1000, checkMs: 20, pcEveryMs: 400 });
  const first = await s.poll('a', {});
  f.pc = { pc: { cpu: 55, ram: 40 }, problem: null, claude: { accounts: [] } };
  const started = Date.now();
  const next = await s.poll('a', { since: first.etag });
  const took = Date.now() - started;
  assert.notEqual(next.etag, first.etag, 'mudar só o PC também acorda');
  assert.equal(next.pc.pc.cpu, 55);
  assert.ok(took >= 300, `não antes do prazo (${took} ms)`);
  assert.ok(f.pcCalls <= 3, `poucas leituras (${f.pcCalls})`);
});

test('resumo: a 2ª consulta do mesmo aparelho volta null (429); outro aparelho passa; sem limite depois que a 1ª acaba', async () => {
  const f = fakes();
  const s = createSummary({ ...f.api, holdMs: 400, checkMs: 30, pcEveryMs: 60000 });
  const first = await s.poll('a', {});
  const hold = s.poll('a', { since: first.etag });
  await sleep(60);
  assert.equal(await s.poll('a', { since: first.etag }), null);
  const other = await s.poll('b', {});
  assert.ok(other.etag);
  await hold;
  assert.ok(await s.poll('a', {}));
});

test('resumo: cancelada ao desconectar e solta ao encerrar a ponte', async () => {
  const f = fakes();
  const s = createSummary({ ...f.api, holdMs: 5000, checkMs: 30, pcEveryMs: 60000 });
  const first = await s.poll('a', {});
  let abort = () => {};
  const held = s.poll('a', { since: first.etag }, { onAbort: (fn) => (abort = fn) });
  await sleep(80);
  const t0 = Date.now();
  abort();
  await held;
  assert.ok(Date.now() - t0 < 2500, 'o aparelho que desconectou não segura mais a vaga');
  assert.equal(s.waiting(), 0);
  const held2 = s.poll('a', { since: first.etag });
  await sleep(60);
  s.shutdown();
  await held2;
  assert.equal(s.waiting(), 0);
});

test('resumo: etag fora do formato conta como sem etag; falha de uma fonte não derruba', async () => {
  const f = fakes();
  f.api.peekClip = () => {
    throw new Error('x');
  };
  f.api.pcState = async () => {
    throw new Error('y');
  };
  const s = createSummary({ ...f.api, holdMs: 5000, checkMs: 30, pcEveryMs: 60000 });
  const t0 = Date.now();
  const r = await s.poll('a', { since: '../../x' });
  assert.ok(Date.now() - t0 < 2500, 'não segurou (a espera inteira seria de 5000 ms)');
  assert.equal(r.clipboard, null);
  assert.equal(r.pc.problem, 'host');
});

test('resumo (ponte): segurança igual às outras rotas e formato do corpo', async () => {
  const env = await boot({ summaryOptions: { holdMs: 300, checkMs: 30, pcEveryMs: 100 } });
  try {
    const { token } = await pairDevice(env);
    assert.equal((await request(env.port, { url: '/api/summary', headers: asOwner() })).status, 401, 'sem Bearer');
    assert.equal((await request(env.port, { url: '/api/summary', headers: bearer(token) })).status, 403, 'sem dono');
    assert.equal((await call(env, token, 'POST', '/api/summary', {})).status, 405);
    const r = await call(env, token, 'GET', '/api/summary');
    assert.equal(r.status, 200);
    assert.match(r.json.etag, /^[0-9a-f]{16}$/);
    assert.equal(r.json.state.notch.alive, true);
    assert.equal(r.json.clipboard, null);
    assert.deepEqual(r.json.outbox, { items: [] });
    assert.ok('pc' in r.json.pc && 'problem' in r.json.pc && 'claude' in r.json.pc, 'mesmo formato de /api/pc');
    assert.equal(r.headers['cache-control'], 'no-store');
    const log = fs.existsSync(env.paths.log) ? fs.readFileSync(env.paths.log, 'utf8') : '';
    assert.ok(!/summary/i.test(log), 'nada do resumo vai ao log');
  } finally {
    await cleanup(env);
  }
});

test('resumo (ponte): pedido do Claude gravado em arquivo acorda a consulta em espera; 429 para a 2ª do aparelho', async () => {
  const env = await boot({ summaryOptions: { holdMs: 5000, checkMs: 30, pcEveryMs: 60000 } });
  try {
    const { token } = await pairDevice(env);
    const first = await call(env, token, 'GET', '/api/summary');
    const started = Date.now();
    const waiting = call(env, token, 'GET', `/api/summary?since=${first.json.etag}`);
    await sleep(150);
    const second = await call(env, token, 'GET', `/api/summary?since=${first.json.etag}`);
    assert.equal(second.status, 429);
    assert.equal(second.json.error, 'limite');
    writeRequest(env.paths, 'req-resumo-1');
    const woke = await waiting;
    assert.equal(woke.status, 200);
    assert.ok(Date.now() - started < 3000, 'voltou logo depois do arquivo');
    assert.equal(woke.json.state.claude.requests.length, 1);
    assert.notEqual(woke.json.etag, first.json.etag);
    // Modo Jogo (arquivo do host) também acorda
    fs.writeFileSync(env.paths.gameFlag, '');
    const game = await call(env, token, 'GET', `/api/summary?since=${woke.json.etag}`);
    assert.equal(game.json.state.gameMode, true);
  } finally {
    await cleanup(env);
  }
});

test('resumo (ponte): o aparelho que fecha a conexão libera a vaga na hora', async () => {
  const env = await boot({ summaryOptions: { holdMs: 5000, checkMs: 30, pcEveryMs: 60000 } });
  try {
    const { token } = await pairDevice(env);
    const first = await call(env, token, 'GET', '/api/summary');
    const req = http.request({ host: '127.0.0.1', port: env.port, path: `/api/summary?since=${first.json.etag}`, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(bearer(token)) }, setHost: false });
    req.on('error', () => {});
    req.end();
    await sleep(150);
    req.destroy();
    await sleep(150);
    const again = await call(env, token, 'GET', '/api/summary');
    assert.equal(again.status, 200, 'sem 429: a consulta cortada soltou a vaga');
  } finally {
    await cleanup(env);
  }
});
