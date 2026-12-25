// Celular › Conexão que não cai à toa: owner-gate.js (puro) e a ponte de verdade com um Tailscale falso que falha por um instante.
// Rodar: node --test "notch2/phone/testes/dono.test.js"
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { createOwnerGate } = require('../owner-gate');
const { startBridge } = require('../server');
const { phonePaths } = require('../paths');

const OWNER = 'dono@example.com';
const DNS = 'avell.tail1234.ts.net';
const OK = { tailscale: 'ok', serve: 'ok', dnsName: DNS, owner: OWNER };
const ERRO = { tailscale: 'error', serve: 'missing', dnsName: null, owner: null };
const PARADO = { tailscale: 'stopped', serve: 'missing', dnsName: null, owner: null };
const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- owner-gate.js ----------

function clock(start = 1000) {
  const c = { t: start, now: () => c.t, advance: (ms) => (c.t += ms) };
  return c;
}

test('gate: leitura ok = dono e nome valem; login igual (qualquer caixa) passa, vazio ou diferente é "owner"', () => {
  const c = clock();
  const gate = createOwnerGate({ now: c.now });
  gate.update(OK);
  assert.deepEqual(gate.effective(), { owner: OWNER, dnsName: DNS });
  assert.equal(gate.check('Dono@Example.com'), 'ok');
  assert.equal(gate.check(''), 'owner');
  assert.equal(gate.check('outro@x.com'), 'owner');
});

test('gate: erro depois de um ok mantém dono e nome por 10 min; depois disso vira desconhecido (starting)', () => {
  const c = clock();
  let reads = 0;
  const gate = createOwnerGate({ now: c.now, refresh: () => reads++ });
  gate.update(OK);
  c.advance(9 * 60 * 1000);
  gate.update(ERRO);
  assert.deepEqual(gate.effective(), { owner: OWNER, dnsName: DNS });
  assert.equal(gate.check(OWNER), 'ok');
  assert.equal(gate.check('outro@x.com'), 'owner', 'dono conhecido: login diferente continua 403');
  assert.equal(reads, 0, 'dono conhecido não pede releitura');
  c.advance(2 * 60 * 1000); // 11 min depois do ok
  assert.deepEqual(gate.effective(), { owner: null, dnsName: null });
  assert.equal(gate.check(OWNER), 'starting');
});

test('gate: parado ou ausente zera dono e nome; a volta do ok devolve', () => {
  const gate = createOwnerGate({ now: clock().now });
  gate.update(OK);
  gate.update(PARADO);
  assert.deepEqual(gate.effective(), { owner: null, dnsName: null });
  gate.update({ ...PARADO, tailscale: 'missing' });
  assert.equal(gate.check(OWNER), 'starting');
  gate.update(OK);
  assert.equal(gate.check(OWNER), 'ok');
});

test('gate: erro desde a partida = starting, com uma releitura a cada 3 s no máximo', () => {
  const c = clock();
  let reads = 0;
  const gate = createOwnerGate({ now: c.now, refresh: () => reads++ });
  gate.update(ERRO);
  assert.equal(gate.check(OWNER), 'starting');
  assert.equal(reads, 1);
  c.advance(1000);
  assert.equal(gate.check(OWNER), 'starting');
  c.advance(1000);
  assert.equal(gate.check(OWNER), 'starting');
  assert.equal(reads, 1, 'dentro dos 3 s não relê de novo');
  c.advance(1000);
  assert.equal(gate.check(OWNER), 'starting');
  assert.equal(reads, 2, 'passados 3 s relê');
  assert.equal(gate.check(''), 'owner', 'sem login nem pede releitura');
  assert.equal(reads, 2);
});

test('gate: sem nenhuma leitura ainda também é starting; leitura boa sem dono (etiqueta) fecha de vez (owner), sem esperar', () => {
  let reads = 0;
  const gate = createOwnerGate({ now: clock().now, refresh: () => reads++ });
  assert.equal(gate.check(OWNER), 'starting');
  gate.update({ ...OK, owner: null });
  assert.equal(gate.check(OWNER), 'owner');
  assert.equal(reads, 1);
});

test('gate: refresh que lança não derruba o check', () => {
  const gate = createOwnerGate({
    now: clock().now,
    refresh: () => {
      throw new Error('x');
    },
  });
  assert.equal(gate.check(OWNER), 'starting');
});

// ---------- a ponte de verdade ----------

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = /** @type {any} */ (s.address());
      s.close(() => resolve(port));
    });
  });
}
function request(port, { url = '/', headers = {}, host }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: 'GET', path: url, headers: { Host: host || `127.0.0.1:${port}`, ...headers }, setHost: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {
          // sem JSON
        }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

/** Ponte com um Tailscale falso controlado pelo teste: `script.status` = 'ok' | 'erro' | 'parado'; conta as leituras de `status --json` */
async function boot(script, extra = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-dono-'));
  const dist = path.join(base, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>pwa</title>');
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist });
  fs.mkdirSync(paths.claude, { recursive: true });
  fs.writeFileSync(paths.heartbeat, '');
  const port = await freePort();
  script.reads = [];
  const exec = async (_e, args) => {
    const k = args.join(' ');
    if (k === 'status --json') {
      script.reads.push(Date.now());
      if (script.status === 'erro') throw Object.assign(new Error('estourou'), { code: 'ETIMEDOUT' });
      return { stdout: fx(script.status === 'parado' ? 'status-stopped.json' : 'status-ok.json') };
    }
    if (k === 'serve status --json') return { stdout: fx('serve-ok.json').replace('47630', String(port)) };
    throw new Error('?');
  };
  const bridge = await startBridge({ paths, port, exec, exe: 'ts-falso', onExit: () => {}, tickMs: 50, tailscaleEveryMs: 60000, ...extra });
  return { base, paths, port, bridge };
}
const asOwner = (h = {}) => ({ 'Tailscale-User-Login': OWNER, ...h });

test('ponte: erro de leitura depois de um ok mantém a API aberta e o CORS (nada de "conta diferente")', async () => {
  const script = { status: 'ok' };
  const env = await boot(script);
  try {
    await env.bridge.refreshTailscale();
    const origin = `https://${DNS}`;
    assert.equal((await request(env.port, { url: '/api/health', host: DNS, headers: asOwner({ Origin: origin }) })).status, 200);
    script.status = 'erro';
    await env.bridge.refreshTailscale();
    const st = JSON.parse(fs.readFileSync(env.paths.state, 'utf8'));
    assert.equal(st.tailscale, 'error', 'o host continua vendo o erro de verdade');
    const res = await request(env.port, { url: '/api/health', host: DNS, headers: asOwner({ Origin: origin }) });
    assert.equal(res.status, 200, 'API segue aberta');
    assert.equal(res.headers['access-control-allow-origin'], origin, 'CORS usa o nome da máquina da leitura boa anterior');
    assert.match(String(res.headers['content-security-policy']), /connect-src/);
    assert.equal((await request(env.port, { url: '/api/health', headers: { 'Tailscale-User-Login': 'outro@x.com' } })).status, 403, 'login diferente continua barrado');
    assert.equal((await request(env.port, { url: '/api/health', headers: { 'Tailscale-User-Login': '' } })).status, 403, 'sem login = 403');
  } finally {
    env.bridge.stop();
  }
});

test('ponte: erro desde a partida = 503 "iniciando" com Retry-After e uma releitura a cada 3 s; depois do ok volta ao normal', async () => {
  const script = { status: 'erro' };
  const env = await boot(script, { tailscaleRetryMs: [60000] });
  try {
    await env.bridge.refreshTailscale();
    const before = script.reads.length;
    const first = await request(env.port, { url: '/api/health', headers: asOwner() });
    assert.equal(first.status, 503);
    assert.deepEqual(first.json, { error: 'iniciando' });
    assert.equal(first.headers['retry-after'], '2');
    assert.equal(first.headers['cache-control'], 'no-store');
    for (let i = 0; i < 4; i++) assert.equal((await request(env.port, { url: '/api/health', headers: asOwner() })).status, 503);
    await sleep(50);
    assert.equal(script.reads.length - before, 1, 'cinco pedidos seguidos = uma releitura só (a cada 3 s)');
    script.status = 'ok';
    await sleep(3100);
    assert.equal((await request(env.port, { url: '/api/health', headers: asOwner() })).status, 503, 'esse pedido dispara a releitura (3 s depois da anterior)');
    await sleep(100);
    assert.equal((await request(env.port, { url: '/api/health', headers: asOwner() })).status, 200, 'a releitura boa abre a API');
  } finally {
    env.bridge.stop();
  }
});

test('ponte: 503 também leva o CORS de origem boa e não afeta login vazio (403)', async () => {
  const script = { status: 'parado' };
  const env = await boot(script);
  try {
    await env.bridge.refreshTailscale();
    assert.equal((await request(env.port, { url: '/api/health', headers: { 'Tailscale-User-Login': '' } })).status, 403);
    assert.equal((await request(env.port, { url: '/api/health', headers: asOwner() })).status, 503);
    // origem de fora da tailnet continua 403 antes de tudo
    assert.deepEqual((await request(env.port, { url: '/api/health', headers: asOwner({ Origin: 'https://evil.example.com' }) })).json, { error: 'origem' });
  } finally {
    env.bridge.stop();
  }
});

test('ponte: depois de erro relê em 5, 10 e 20 s (aqui em escala pequena) e depois volta ao ritmo normal', async () => {
  const script = { status: 'erro' };
  const every = 1500;
  const env = await boot(script, { tailscaleRetryMs: [50, 100, 200], tailscaleEveryMs: every });
  try {
    // partida + 3 releituras rápidas (50, 100, 200 ms), depois o ritmo normal: espera as 5 leituras em vez de um tempo fixo (máquina ocupada atrasa, não reprova)
    const end = Date.now() + 15000;
    while (script.reads.length < 5 && Date.now() < end) await sleep(20);
    assert.ok(script.reads.length >= 5, `leituras: ${script.reads.length}`);
    const gaps = script.reads.slice(1).map((t, i) => t - script.reads[i]);
    // a folga é grande: sem a releitura rápida cada intervalo teria os 1500 ms do ritmo normal
    assert.ok(gaps.slice(0, 3).every((g) => g < every * 0.8), `intervalos curtos primeiro: ${gaps.join(',')}`);
    assert.ok(gaps[3] >= every * 0.95, `depois do 3º erro volta ao ritmo normal: ${gaps.join(',')}`);
  } finally {
    env.bridge.stop();
  }
});

test('ponte: sentinela — login e nome da máquina nunca aparecem no ponte.log nem no estado', async () => {
  const script = { status: 'erro' };
  const env = await boot(script, { tailscaleRetryMs: [30, 30, 30] });
  try {
    await sleep(80);
    for (const login of [OWNER, 'intruso@secreto.com']) await request(env.port, { url: '/api/health', headers: { 'Tailscale-User-Login': login } });
    script.status = 'ok';
    await sleep(150);
    await request(env.port, { url: '/api/health', host: DNS, headers: asOwner() });
    script.status = 'erro';
    await sleep(80);
    const log = fs.existsSync(env.paths.log) ? fs.readFileSync(env.paths.log, 'utf8') : '';
    const state = fs.existsSync(env.paths.state) ? fs.readFileSync(env.paths.state, 'utf8') : '';
    for (const segredo of [OWNER, 'intruso', 'secreto.com', 'tail1234']) assert.ok(!log.includes(segredo), `log sem ${segredo}`);
    for (const segredo of [OWNER, 'intruso', 'secreto.com']) assert.ok(!state.includes(segredo), `estado sem ${segredo}`); // o estado leva a url do note (nome da máquina) de propósito: o host a lê
    assert.match(log, /tailscale: error/, 'a mudança de estado aparece no log (só a palavra)');
  } finally {
    env.bridge.stop();
  }
});
