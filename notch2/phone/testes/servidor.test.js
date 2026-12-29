// Servidor de verdade numa porta aleatória de 127.0.0.1, pasta de dados temporária e Tailscale falso
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { startBridge } = require('../server');
const { phonePaths } = require('../paths');
const { sha256, newCode } = require('../auth');

const OWNER = 'dono@example.com';
const TOKEN_SENTINEL_LOGIN = 'dono@example.com';
const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = /** @type {any} */ (s.address());
      s.close(() => resolve(port));
    });
  });
}
function request(port, { method = 'GET', url = '/', headers = {}, body, host }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { Host: host || `127.0.0.1:${port}`, ...headers }, setHost: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {
          // estático
        }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

async function boot(extra = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'celular-srv-'));
  const dist = path.join(base, 'dist');
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>pwa</title>');
  fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dist, 'segredo.txt'), 'nao');
  fs.writeFileSync(path.join(base, 'fora.html'), 'fora da pasta');
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist });
  fs.mkdirSync(paths.claude, { recursive: true });
  fs.writeFileSync(paths.heartbeat, '');
  const port = await freePort();
  const exec = async (_e, args) => {
    const k = args.join(' ');
    if (k === 'status --json') return { stdout: extra.status || fx('status-ok.json') };
    if (k === 'serve status --json') return { stdout: fx('serve-ok.json').replace('47630', String(port)) };
    throw new Error('?');
  };
  const bridge = await startBridge({ paths, port, exec, exe: 'ts-falso', onExit: () => {}, tickMs: 50, tailscaleEveryMs: 60000 });
  await bridge.refreshTailscale();
  return { base, paths, port, bridge };
}
const asOwner = (h = {}) => ({ 'Tailscale-User-Login': OWNER, ...h });
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
async function pairDevice(env, name = 'Xiaomi') {
  const code = newCode();
  fs.writeFileSync(path.join(env.paths.requests, 'p1.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 1e5 }));
  await new Promise((r) => setTimeout(r, 200));
  const res = await request(env.port, { method: 'POST', url: '/api/pair', headers: asOwner(), body: JSON.stringify({ code, name }) });
  return { code, res };
}

test('fluxo completo: parear, estado, revogar; sentinelas fora de estado.json e do log', async () => {
  const env = await boot();
  try {
    fs.writeFileSync(path.join(env.paths.claude, 's1.json'), JSON.stringify({ estado: 'esperando', projeto: 'meu-proj', titulo: 'Titulo', mensagem: 'SEGREDO-MSG', prompt: 'SEGREDO-PROMPT' }));
    fs.writeFileSync(path.join(env.paths.gameFlag), '');
    const { code, res } = await pairDevice(env);
    assert.equal(res.status, 200);
    const { token, deviceId } = res.json;
    // estado.json: sem token, sem hash, sem código
    await new Promise((r) => setTimeout(r, 300));
    const state = fs.readFileSync(env.paths.state, 'utf8');
    assert.ok(!state.includes(token) && !state.includes(sha256(token)) && !state.includes(code) && !state.includes(sha256(code)));
    const parsed = JSON.parse(state);
    assert.equal(parsed.tailscale, 'ok');
    assert.equal(parsed.serve, 'ok');
    assert.equal(parsed.url, 'https://avell.tail1234.ts.net');
    assert.equal(parsed.devices[0].id, deviceId);
    assert.equal(parsed.pairing, null);
    const logText = fs.readFileSync(env.paths.log, 'utf8');
    for (const s of [token, code, sha256(token), 'tail1234', 'SEGREDO']) assert.ok(!logText.includes(s), `log vazou ${s}`);
    // /api/state
    const st = await request(env.port, { url: '/api/state', headers: asOwner(bearer(token)) });
    assert.equal(st.status, 200);
    assert.equal(st.json.notch.alive, true);
    assert.equal(st.json.gameMode, true);
    assert.equal(st.json.claude.sessions.length, 1);
    const [only] = st.json.claude.sessions;
    assert.deepEqual({ ...only, since: typeof only.since }, { project: 'meu-proj', state: 'waiting', title: 'Titulo', activity: 'Esperando você', since: 'string' });
    assert.ok(!st.text.includes('SEGREDO'));
    // código não funciona de novo
    const again = await request(env.port, { method: 'POST', url: '/api/pair', headers: asOwner(), body: JSON.stringify({ code, name: 'x' }) });
    assert.equal(again.status, 401);
    // Desconectar
    fs.writeFileSync(path.join(env.paths.requests, 'f1.json'), JSON.stringify({ action: 'forget', id: deviceId }));
    await new Promise((r) => setTimeout(r, 200));
    const revoked = await request(env.port, { url: '/api/state', headers: asOwner(bearer(token)) });
    assert.equal(revoked.status, 401);
    assert.deepEqual(fs.readdirSync(env.paths.requests), [], 'pedidos apagados depois de aplicados');
    const aparelhos = fs.readFileSync(env.paths.devices, 'utf8');
    assert.ok(!aparelhos.includes(token));
  } finally {
    env.bridge.stop();
  }
});

test('401 sem Bearer / 403 sem login, login errado e Host fora', async () => {
  const env = await boot();
  try {
    const { res } = await pairDevice(env);
    const token = res.json.token;
    assert.equal((await request(env.port, { url: '/api/state', headers: asOwner() })).status, 401);
    assert.equal((await request(env.port, { url: '/api/state', headers: asOwner(bearer('x'.repeat(43))) })).status, 401);
    assert.equal((await request(env.port, { url: '/api/state', headers: bearer(token) })).status, 403, 'local direto sem cabeçalho');
    assert.equal((await request(env.port, { url: '/api/state', headers: { ...bearer(token), 'Tailscale-User-Login': 'outro@x.com' } })).status, 403);
    assert.equal((await request(env.port, { url: '/api/state', headers: asOwner(bearer(token)), host: 'evil.example.com' })).status, 403);
    assert.equal((await request(env.port, { url: '/api/state', headers: asOwner(bearer(token)), host: `127.0.0.1:${env.port + 1}` })).status, 403);
    assert.equal((await request(env.port, { url: '/api/state', headers: asOwner(bearer(token)), host: 'avell.tail1234.ts.net' })).status, 200);
    assert.equal((await request(env.port, { url: '/api/health', headers: asOwner() })).status, 200);
    assert.equal((await request(env.port, { url: '/api/health' })).status, 403);
    assert.equal((await request(env.port, { url: '/', host: 'evil.example.com' })).status, 403);
    assert.equal((await request(env.port, { url: '/api/nada', headers: asOwner(bearer(token)) })).status, 404);
    assert.equal((await request(env.port, { method: 'DELETE', url: '/api/state', headers: asOwner(bearer(token)) })).status, 405);
  } finally {
    env.bridge.stop();
  }
});

test('GET /api/running/icon: passa pela mesma cadeia das outras rotas (Host, Origin, dono, Bearer); sem token 401, mesmo sendo imagem', async () => {
  const env = await boot();
  try {
    const { res } = await pairDevice(env);
    const token = res.json.token;
    const url = '/api/running/icon?id=0123456789ab';
    const icon = (opts) => request(env.port, { url, ...opts });
    assert.equal((await icon({ headers: asOwner() })).status, 401, 'sem Bearer');
    assert.equal((await icon({ headers: asOwner(bearer('x'.repeat(43))) })).status, 401, 'Bearer que não existe');
    assert.equal((await icon({ headers: asOwner({ Authorization: 'Basic abc' }) })).status, 401, 'outro esquema de autenticação');
    assert.equal((await request(env.port, { url: '/api/running/icon', headers: asOwner() })).status, 401, 'sem id e sem token: 401 antes do 400');
    assert.equal((await icon({ headers: bearer(token) })).status, 403, 'sem o cabeçalho do dono');
    assert.equal((await icon({ headers: { ...bearer(token), 'Tailscale-User-Login': 'outro@x.com' } })).status, 403, 'dono errado');
    assert.equal((await icon({ headers: asOwner(bearer(token)), host: 'evil.example.com' })).status, 403, 'Host fora da lista');
    assert.equal((await icon({ headers: asOwner({ ...bearer(token), Origin: 'https://evil.example.com' }) })).status, 403, 'Origin fora da tailnet');
    // com tudo certo: 400 para id fora do padrão e 404 para id que nenhuma lista trouxe (nada de ícone sem lista); nunca 200 sem a lista
    const ok = asOwner(bearer(token));
    assert.equal((await request(env.port, { url: '/api/running/icon?id=ABC', headers: ok })).status, 400);
    assert.equal((await request(env.port, { url: '/api/running/icon', headers: ok })).status, 400);
    const none = await icon({ headers: ok });
    assert.deepEqual([none.status, none.json, none.headers['content-type']], [404, { error: 'nao-achado' }, 'application/json; charset=utf-8']);
    assert.equal((await request(env.port, { url: `${url}`.replace('/icon', '/icon/'), headers: ok })).status, 404, 'com a barra no fim é a mesma rota');
    assert.equal((await request(env.port, { method: 'POST', url, headers: ok, body: '{}' })).status, 405);
    // o id da consulta nunca vai ao log
    assert.ok(!fs.readFileSync(env.paths.log, 'utf8').includes('0123456789ab'));
  } finally {
    env.bridge.stop();
  }
});

test('sem dono identificado a API fica fechada', async () => {
  const env = await boot({ status: fx('status-stopped.json') });
  try {
    // dono ainda desconhecido com login presente = 503 "iniciando" (o app tenta de novo); sem login = 403. Nunca entra
    assert.equal((await request(env.port, { url: '/api/health', headers: asOwner() })).status, 503);
    assert.equal((await request(env.port, { url: '/api/health', headers: { 'Tailscale-User-Login': '' } })).status, 403);
    const st = JSON.parse(fs.readFileSync(env.paths.state, 'utf8'));
    assert.equal(st.tailscale, 'stopped');
    assert.equal(st.url, null);
  } finally {
    env.bridge.stop();
  }
});

test('estáticos: lista branca, travessia e cabeçalhos', async () => {
  const env = await boot();
  try {
    const home = await request(env.port, { url: '/' });
    assert.equal(home.status, 200);
    assert.match(home.headers['content-type'], /text\/html/);
    assert.match(home.headers['content-security-policy'], /default-src 'self'/);
    assert.equal(home.headers['x-content-type-options'], 'nosniff');
    assert.equal(home.headers['referrer-policy'], 'no-referrer');
    assert.equal(home.headers['cache-control'], 'no-cache', 'HTML sempre conferido (o ETag faz a conferência custar um 304)');
    assert.ok(home.headers['etag']);
    assert.equal((await request(env.port, { url: '/', headers: { 'If-None-Match': home.headers['etag'] } })).status, 304);
    assert.equal((await request(env.port, { url: '/assets/app.js' })).status, 200);
    for (const u of ['/segredo.txt', '/../fora.html', '/%2e%2e/fora.html', '/assets/%2e%2e/%2e%2e/fora.html', '/assets/..%5c..%5cfora.html', '/%252e%252e/fora.html', '/assets/app.js%00.png', '/nao-existe.js', '/assets/', '/assets/app.js::$DATA']) {
      const r = await request(env.port, { url: u });
      assert.equal(r.status, 404, `${u} => ${r.status}`);
      assert.ok(!r.text.includes('fora da pasta'));
    }
    assert.equal((await request(env.port, { method: 'POST', url: '/', body: 'x' })).status, 405);
  } finally {
    env.bridge.stop();
  }
});

test('corpo grande = 413; JSON ruim = 400; limite de tentativas = 429', async () => {
  const env = await boot();
  try {
    const big = await request(env.port, { method: 'POST', url: '/api/pair', headers: asOwner({ 'Content-Type': 'application/json' }), body: JSON.stringify({ code: 'a'.repeat(5000) }) });
    assert.equal(big.status, 413);
    assert.equal((await request(env.port, { method: 'POST', url: '/api/pair', headers: asOwner(), body: '{nao' })).status, 400);
    let last;
    for (let i = 0; i < 7; i++) last = await request(env.port, { method: 'POST', url: '/api/pair', headers: asOwner(), body: JSON.stringify({ code: 'errado-errado-errado' }) });
    assert.equal(last.status, 429);
  } finally {
    env.bridge.stop();
  }
});

test('pedido de pareamento cancelado e pareamento vencido não funcionam', async () => {
  const env = await boot();
  try {
    const code = newCode();
    fs.writeFileSync(path.join(env.paths.requests, 'a.json'), JSON.stringify({ action: 'pair-start', codeHash: sha256(code), expiresAt: Date.now() + 1e5 }));
    await new Promise((r) => setTimeout(r, 200));
    let st = JSON.parse(fs.readFileSync(env.paths.state, 'utf8'));
    assert.ok(st.pairing && st.pairing.expiresAt);
    fs.writeFileSync(path.join(env.paths.requests, 'b.json'), JSON.stringify({ action: 'pair-cancel' }));
    await new Promise((r) => setTimeout(r, 200));
    assert.equal((await request(env.port, { method: 'POST', url: '/api/pair', headers: asOwner(), body: JSON.stringify({ code, name: 'x' }) })).status, 401);
    fs.writeFileSync(path.join(env.paths.requests, 'c.json'), 'lixo');
    fs.writeFileSync(path.join(env.paths.requests, 'd.json'), JSON.stringify({ action: 'pair-start', codeHash: 'curto', expiresAt: 1 }));
    await new Promise((r) => setTimeout(r, 200));
    st = JSON.parse(fs.readFileSync(env.paths.state, 'utf8'));
    assert.equal(st.pairing, null);
    assert.deepEqual(fs.readdirSync(env.paths.requests), []);
  } finally {
    env.bridge.stop();
  }
});

test('vigia: parar.pedido, batimento velho e pai morto encerram; porta ocupada = erro porta', async () => {
  const env = await boot();
  let code = null;
  const base = env.base;
  env.bridge.stop();
  // parar.pedido
  {
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist: path.join(base, 'dist') });
    const port = await freePort();
    const bridge = await startBridge({ paths, port, exe: null, onExit: (c) => (code = c), tickMs: 30 });
    fs.writeFileSync(paths.stop, '');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(code, 0);
    assert.equal(fs.existsSync(paths.state), false, 'estado some na saída');
    assert.equal(bridge.server.listening, false);
  }
  // batimento > 30 s
  {
    code = null;
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist: path.join(base, 'dist') });
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(paths.heartbeat, old, old);
    const port = await freePort();
    await startBridge({ paths, port, exe: null, onExit: (c) => (code = c), tickMs: 30 });
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(code, 0);
  }
  // pai morto
  {
    code = null;
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist: path.join(base, 'dist') });
    fs.writeFileSync(paths.heartbeat, '');
    const port = await freePort();
    await startBridge({ paths, port, exe: null, parent: 2147483000, onExit: (c) => (code = c), tickMs: 30 });
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(code, 0);
  }
  // porta ocupada
  {
    const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist: path.join(base, 'dist') });
    fs.writeFileSync(paths.heartbeat, '');
    const port = await freePort();
    const blocker = net.createServer().listen(port, '127.0.0.1');
    await new Promise((r) => blocker.once('listening', r));
    await assert.rejects(startBridge({ paths, port, exe: null, onExit: () => {} }), (e) => e.code === 'EADDRINUSE');
    assert.equal(JSON.parse(fs.readFileSync(paths.state, 'utf8')).error, 'porta');
    blocker.close();
  }
});

test('só escuta em 127.0.0.1', async () => {
  const env = await boot();
  try {
    assert.equal(/** @type {any} */ (env.bridge.server.address()).address, '127.0.0.1');
  } finally {
    env.bridge.stop();
  }
});

test('sentinela de token: nada do token em nenhum arquivo da pasta de dados', async () => {
  const env = await boot();
  try {
    const { res } = await pairDevice(env);
    const token = res.json.token;
    await request(env.port, { url: '/api/state', headers: asOwner(bearer(token)) });
    await request(env.port, { url: '/api/state', headers: asOwner(bearer('Z'.repeat(43))) });
    await new Promise((r) => setTimeout(r, 300));
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === 'dist' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const f of walk(env.base)) {
      assert.ok(!fs.readFileSync(f, 'utf8').includes(token), `token em ${f}`);
    }
    assert.ok(TOKEN_SENTINEL_LOGIN);
  } finally {
    env.bridge.stop();
  }
});

test('pedido tailscale-refresh do host: a ponte relê o Tailscale na hora (só com o gancho) e apaga o pedido', () => {
  const { processRequests } = require('../server');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ponte-ts-'));
  try {
    const paths = { requests: dir };
    const auth = {};
    let reads = 0;
    fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ action: 'tailscale-refresh' }));
    assert.equal(processRequests(paths, auth, () => {}), 0, 'sem o gancho não faz nada');
    assert.deepEqual(fs.readdirSync(dir), [], 'o pedido é apagado mesmo assim');
    fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify({ action: 'tailscale-refresh', extra: 'ignorado' }));
    fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify({ action: 'tailscale-up' }));
    assert.equal(processRequests(paths, auth, () => {}, { refreshTailscale: () => reads++ }), 1);
    assert.equal(reads, 1, 'só o pedido tailscale-refresh dispara a leitura');
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
