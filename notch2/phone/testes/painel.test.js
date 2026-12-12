// Parte 3 (painel com vários notes): DUAS pontes reais na mesma rodada (portas aleatórias, pastas diferentes, Tailscale falso com
// a.tailx.ts.net e b.tailx.ts.net): CORS só da mesma tailnet, preflight sem dado, token de um note nunca vale em outro, DELETE /api/device, CSP.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { OWNER, asOwner, bearer, boot, call, cleanup, pairDevice, request, sleep } = require('./ajuda');

const A = 'a.tailx.ts.net';
const B = 'b.tailx.ts.net';

/** GET /api/state como o painel faria: Host do note, Origin da página que chama, dono (o serve põe) e Bearer */
const getState = (env, host, token, origin) =>
  request(env.port, { url: '/api/state', host, headers: asOwner({ ...bearer(token), ...(origin === undefined ? {} : { Origin: origin }) }) });

async function twoNotes() {
  const a = await boot({ dnsName: A });
  const b = await boot({ dnsName: B });
  const ta = await pairDevice(a, 'Xiaomi');
  const tb = await pairDevice(b, 'Xiaomi');
  return { a, b, ta, tb };
}

test('origem da mesma tailnet recebe CORS (443 e 8443); o resto leva 403 "origem" mesmo com dono e Bearer certos', async () => {
  const { a, b, tb } = await twoNotes();
  try {
    // a página do note A (https://a...) chama o note B
    const good = await getState(b, B, tb.token, `https://${A}`);
    assert.equal(good.status, 200);
    assert.equal(good.headers['access-control-allow-origin'], `https://${A}`);
    assert.match(good.headers.vary, /Origin/);
    assert.equal(good.headers['access-control-allow-credentials'], undefined);
    assert.notEqual(good.headers['access-control-allow-origin'], '*');
    const port8443 = await getState(b, B, tb.token, `https://${A}:8443`);
    assert.equal(port8443.status, 200);
    assert.equal(port8443.headers['access-control-allow-origin'], `https://${A}:8443`);
    // a própria origem (POST do mesmo note manda Origin) e a local de teste
    assert.equal((await getState(b, B, tb.token, `https://${B}`)).status, 200);
    assert.equal((await getState(b, undefined, tb.token, `http://127.0.0.1:${b.port}`)).status, 200);
    // sem Origin (mesma origem, curl): funciona e não tem CORS
    const plain = await getState(b, B, tb.token, undefined);
    assert.equal(plain.status, 200);
    assert.equal(plain.headers['access-control-allow-origin'], undefined);

    for (const origin of ['https://a.taily.ts.net', 'http://a.tailx.ts.net', 'null', `https://${B}.mal.com`, 'https://a.tailx.ts.net:444', 'https://a.tailx.ts.net:443', 'https://evil.com', 'https://A.tailx.ts.net', 'http://127.0.0.1:1']) {
      const r = await getState(b, B, tb.token, origin);
      assert.equal(r.status, 403, origin);
      assert.deepEqual(r.json, { error: 'origem' }, origin);
      assert.equal(r.headers['access-control-allow-origin'], undefined, origin);
      assert.ok(!r.text.includes('claude'), 'nenhum dado do estado na recusa');
    }
    // origem ruim também na rota de pareamento e na de saúde (nada de /api sem a checagem)
    for (const url of ['/api/health', '/api/pair', '/api/push/key', '/api/device', '/api/nada']) {
      const r = await request(b.port, { method: url === '/api/pair' ? 'POST' : 'GET', url, host: B, headers: asOwner({ Origin: 'https://evil.com' }), body: url === '/api/pair' ? '{}' : undefined });
      assert.equal(r.status, 403, url);
      assert.deepEqual(r.json, { error: 'origem' }, url);
    }
    // estático não é CORS: abre sem Origin e não ganha cabeçalho de CORS
    const home = await request(b.port, { url: '/', host: B, headers: { Origin: 'https://evil.com' } });
    assert.equal(home.status, 200);
    assert.equal(home.headers['access-control-allow-origin'], undefined);
  } finally {
    cleanup(a);
    cleanup(b);
  }
});

test('erros também levam CORS quando a origem é boa (o painel lê o 401 e o 403 "dono")', async () => {
  const { a, b, ta, tb } = await twoNotes();
  try {
    const origin = `https://${A}`;
    const noBearer = await request(b.port, { url: '/api/state', host: B, headers: asOwner({ Origin: origin }) });
    assert.equal(noBearer.status, 401);
    assert.equal(noBearer.headers['access-control-allow-origin'], origin);
    const wrongOwner = await request(b.port, { url: '/api/state', host: B, headers: { 'Tailscale-User-Login': 'outro@example.com', ...bearer(tb.token), Origin: origin } });
    assert.equal(wrongOwner.status, 403);
    assert.deepEqual(wrongOwner.json, { error: 'dono' });
    assert.equal(wrongOwner.headers['access-control-allow-origin'], origin);
    const noLogin = await request(b.port, { url: '/api/state', host: B, headers: { ...bearer(tb.token), Origin: origin } });
    assert.equal(noLogin.status, 403);
    // token do note A no note B = 401 (e o do B no A também): cada note tem o seu
    const cross = await getState(b, B, ta.token, origin);
    assert.equal(cross.status, 401);
    assert.equal((await getState(a, A, tb.token, `https://${B}`)).status, 401);
    assert.equal((await getState(a, A, ta.token, `https://${B}`)).status, 200);
  } finally {
    cleanup(a);
    cleanup(b);
  }
});

test('preflight: sem dado e sem Bearer, só depois do Host, origem ruim 403', async () => {
  const { a, b } = await twoNotes();
  try {
    const origin = `https://${A}`;
    const pre = (extra = {}) => request(b.port, { method: 'OPTIONS', url: '/api/claude/answer', host: B, headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type', ...extra } });
    const ok = await pre();
    assert.equal(ok.status, 204);
    assert.equal(ok.text, '', 'sem corpo');
    assert.equal(ok.headers['access-control-allow-origin'], origin);
    assert.equal(ok.headers['access-control-allow-methods'], 'GET, POST, DELETE');
    assert.equal(ok.headers['access-control-allow-headers'], 'Authorization, Content-Type');
    assert.equal(ok.headers['access-control-max-age'], '600');
    assert.equal(ok.headers['access-control-allow-credentials'], undefined);
    assert.match(ok.headers.vary, /Origin/);
    // qualquer rota /api responde igual (não revela quais existem), até a que não existe
    const unknown = await request(b.port, { method: 'OPTIONS', url: '/api/nao-existe', host: B, headers: { Origin: origin } });
    assert.equal(unknown.status, 204);
    // origem ruim e sem origem: 403
    assert.equal((await pre({ Origin: 'https://a.taily.ts.net' })).status, 403);
    assert.equal((await pre({ Origin: 'null' })).status, 403);
    assert.equal((await request(b.port, { method: 'OPTIONS', url: '/api/state', host: B })).status, 403, 'OPTIONS sem Origin não é preflight');
    // o Host vem primeiro
    assert.equal((await request(b.port, { method: 'OPTIONS', url: '/api/state', host: 'evil.example.com', headers: { Origin: origin } })).status, 403);
    // ainda não é um estático: OPTIONS fora de /api = 405
    assert.equal((await request(b.port, { method: 'OPTIONS', url: '/', host: B, headers: { Origin: origin } })).status, 405);
    // o preflight não toca em nada: nenhum aparelho a mais, nenhum arquivo novo de pedido
    assert.equal(JSON.parse(fs.readFileSync(b.paths.devices, 'utf8')).devices.length, 1);
  } finally {
    cleanup(a);
    cleanup(b);
  }
});

test('DELETE /api/device: o aparelho se remove sozinho; depois o token dá 401; os outros notes seguem', async () => {
  const { a, b, ta, tb } = await twoNotes();
  try {
    const origin = `https://${B}`;
    // sem Bearer: 401; método errado: 405
    assert.equal((await request(a.port, { method: 'DELETE', url: '/api/device', host: A, headers: asOwner({ Origin: origin }) })).status, 401);
    assert.equal((await call(a, ta.token, 'GET', '/api/device')).status, 405);
    const del = await request(a.port, { method: 'DELETE', url: '/api/device', host: A, headers: asOwner({ ...bearer(ta.token), Origin: origin }) });
    assert.equal(del.status, 204);
    assert.equal(del.text, '');
    assert.equal(del.headers['access-control-allow-origin'], origin);
    assert.equal((await getState(a, A, ta.token, origin)).status, 401, 'token revogado');
    assert.deepEqual(JSON.parse(fs.readFileSync(a.paths.devices, 'utf8')).devices, [], 'aparelhos.json esvaziado');
    // repetir não quebra: já era (401)
    assert.equal((await request(a.port, { method: 'DELETE', url: '/api/device', host: A, headers: asOwner({ ...bearer(ta.token), Origin: origin }) })).status, 401);
    // o outro note não foi tocado
    assert.equal((await getState(b, B, tb.token, `https://${A}`)).status, 200);
    assert.equal(JSON.parse(fs.readFileSync(b.paths.devices, 'utf8')).devices.length, 1);
    // sem dono não deleta (a ordem das checagens vale para DELETE também)
    assert.equal((await request(b.port, { method: 'DELETE', url: '/api/device', host: B, headers: { ...bearer(tb.token), Origin: `https://${A}` } })).status, 403);
    assert.equal((await getState(b, B, tb.token, `https://${A}`)).status, 200);
  } finally {
    cleanup(a);
    cleanup(b);
  }
});

test('DELETE /api/device leva a inscrição de push do aparelho junto', async () => {
  const { fakeDevice } = require('./ajuda');
  const env = await boot({ dnsName: A });
  try {
    const { token } = await pairDevice(env);
    const sub = await call(env, token, 'POST', '/api/push/subscribe', fakeDevice().subscription);
    assert.equal(sub.status, 200);
    assert.ok(fs.existsSync(env.paths.push) && fs.readFileSync(env.paths.push, 'utf8').includes('ENDPOINT-SENTINELA-123'));
    assert.equal((await call(env, token, 'DELETE', '/api/device')).status, 204);
    assert.ok(!fs.readFileSync(env.paths.push, 'utf8').includes('ENDPOINT-SENTINELA-123'), 'inscrição apagada');
  } finally {
    cleanup(env);
  }
});

test('CSP: connect-src com o sufixo da tailnet só quando o nome da máquina é conhecido', async () => {
  const withName = await boot({ dnsName: A });
  const without = await boot({ exe: null });
  try {
    const home = await request(withName.port, { url: '/', host: A });
    const csp = String(home.headers['content-security-policy']);
    assert.ok(csp.includes("default-src 'self'"));
    assert.ok(csp.includes("connect-src 'self' https://*.tailx.ts.net https://*.tailx.ts.net:8443"), csp);
    assert.ok(!/frame-ancestors[^;]*\*/.test(csp));
    // erro de API e preflight também levam a política e os demais cabeçalhos
    const err = await request(withName.port, { url: '/api/state', host: A, headers: asOwner() });
    assert.match(String(err.headers['content-security-policy']), /connect-src 'self' https:\/\/\*\.tailx\.ts\.net/);
    assert.equal(err.headers['x-content-type-options'], 'nosniff');
    assert.equal(err.headers['referrer-policy'], 'no-referrer');
    // sem nome da máquina (Tailscale parado/ausente): só a própria origem
    const plain = await request(without.port, { url: '/' });
    assert.ok(!/connect-src/.test(String(plain.headers['content-security-policy'])));
    assert.match(String(plain.headers['content-security-policy']), /default-src 'self'/);
    // sem dnsName nem a origem da tailnet vale (e sem dono a API está fechada de qualquer jeito)
    const r = await request(without.port, { url: '/api/health', headers: asOwner({ Origin: `https://${B}` }) });
    assert.equal(r.status, 403);
    assert.deepEqual(r.json, { error: 'origem' });
  } finally {
    cleanup(withName);
    cleanup(without);
  }
});

test('sentinela de token: o token de um note não aparece em nenhum arquivo de nenhuma das duas pastas', async () => {
  const { a, b, ta, tb } = await twoNotes();
  try {
    await getState(b, B, ta.token, `https://${A}`);
    await getState(a, A, tb.token, `https://${B}`);
    await getState(a, A, ta.token, `https://${B}`);
    await request(a.port, { method: 'DELETE', url: '/api/device', host: A, headers: asOwner({ ...bearer(ta.token), Origin: `https://${B}` }) });
    await sleep(300);
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === 'dist' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const env of [a, b]) {
      for (const f of walk(env.base)) {
        const text = fs.readFileSync(f, 'utf8');
        for (const token of [ta.token, tb.token]) assert.ok(!text.includes(token), `token em ${f}`);
      }
      // o log nunca leva o nome da tailnet (o estado.json leva a URL de propósito: é o que o host mostra no QR)
      assert.ok(!fs.readFileSync(env.paths.log, 'utf8').includes('tailx'), 'nome da tailnet no log');
    }
    assert.ok(OWNER);
  } finally {
    cleanup(a);
    cleanup(b);
  }
});
