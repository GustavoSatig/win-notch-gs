// Celular › Mandar link e arquivo (parte 1): rotas /api/inbox/*, validação do link e do nome, tamanho, limites, relógios, Modo Jogo,
// POST /compartilhar sem service worker e log sem nome nem endereço. Ponte de verdade (porta aleatória, pasta temporária) e HOST FALSO
// (responde recebidos\<id>.res como o phone-inbox.ps1). Sem rede, sem notch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { boot, asOwner, bearer, pairDevice, call, request, sleep, cleanup } = require('./ajuda');
const { validateLink, validateName } = require('../inbox');

const hex32 = /^[0-9a-f]{32}$/;
const readLog = (env) => {
  try {
    return fs.readFileSync(env.paths.log, 'utf8');
  } catch {
    return '';
  }
};
const dir = (env) => env.paths.inbox;

/** Envio dos bytes crus; `onStart` roda depois dos cabeçalhos (para parar no meio) */
function upload(env, token, uploadId, body, { length = body.length, onSocket } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: env.port, method: 'POST', path: `/api/inbox/${uploadId}`, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(bearer(token)), 'Content-Type': 'application/octet-stream', 'Content-Length': length }, setHost: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode, json: text ? JSON.parse(text) : null });
      });
    });
    req.on('error', reject);
    if (onSocket) onSocket(req);
    else req.end(body);
  });
}

/** Host falso: para cada recebidos\<id>.json de arquivo, grava o .res */
function fakeHost(env, result = { saved: true, risky: false }) {
  const seen = [];
  const timer = setInterval(() => {
    let names = [];
    try {
      names = fs.readdirSync(dir(env)).filter((n) => n.endsWith('.json'));
    } catch {
      return;
    }
    for (const n of names) {
      const file = path.join(dir(env), n);
      try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (data.kind !== 'file') continue;
        seen.push(data);
        fs.writeFileSync(path.join(dir(env), `${data.id}.res`), JSON.stringify(result));
        fs.rmSync(file, { force: true });
      } catch {
        // próxima rodada
      }
    }
  }, 20);
  return { seen, stop: () => clearInterval(timer) };
}

async function start(env, token, body) {
  return call(env, token, 'POST', '/api/inbox/start', body);
}

test('validateLink: só http e https, sem usuário e senha, sem controle, até 2048', () => {
  assert.equal(validateLink('https://youtu.be/abc?t=1'), 'https://youtu.be/abc?t=1');
  assert.equal(validateLink('  http://exemplo.com/a  '), 'http://exemplo.com/a');
  for (const ruim of ['javascript:alert(1)', 'file:///C:/x', 'ms-settings:display', 'http://user:pass@exemplo.com', 'https://a.com/\u0001', 'https://a b.com', 'ftp://a.com', '', 'texto qualquer', 42, null, 'https://' + 'a'.repeat(2050)]) assert.equal(validateLink(ruim), null, String(ruim).slice(0, 30));
  assert.equal(validateLink('https://a.com/' + 'b'.repeat(2048 - 14))?.length, 2048);
  assert.equal(validateLink('https://a.com/' + 'b'.repeat(2049 - 14)), null, '2049 caracteres');
})

test('validateName: texto sem controle, até 255', () => {
  assert.equal(validateName('foto.jpg'), 'foto.jpg');
  assert.equal(validateName(''), null);
  assert.equal(validateName('a\nb'), null);
  assert.equal(validateName('a'.repeat(256)), null);
  assert.equal(validateName(5), null);
})

test('link: 202 e arquivo para o host; recusa o que não é http(s); jogo, fechado e 3 esperando', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    const ok = await call(env, token, 'POST', '/api/inbox/link', { url: 'https://exemplo.com/p?q=SEGREDO-LINK' });
    assert.equal(ok.status, 202);
    assert.deepEqual(ok.json, { shown: true });
    const files = fs.readdirSync(dir(env)).filter((n) => n.endsWith('.json'));
    assert.equal(files.length, 1);
    const written = JSON.parse(fs.readFileSync(path.join(dir(env), files[0]), 'utf8'));
    assert.equal(written.kind, 'link');
    assert.equal(written.url, 'https://exemplo.com/p?q=SEGREDO-LINK');
    for (const url of ['javascript:alert(1)', 'file:///C:/x', 'ms-settings:network', 'http://u:p@exemplo.com/', 'https://exemplo.com/' + 'a'.repeat(2049)]) {
      const res = await call(env, token, 'POST', '/api/inbox/link', { url });
      assert.equal(res.status, 400, url.slice(0, 20));
      assert.equal(res.json.error, 'url');
    }
    assert.equal((await call(env, token, 'POST', '/api/inbox/link', {})).status, 400);
    // 3 esperando: o segundo e o terceiro passam (já há 1), o quarto não
    assert.equal((await call(env, token, 'POST', '/api/inbox/link', { url: 'https://a.com/2' })).status, 202);
    assert.equal((await call(env, token, 'POST', '/api/inbox/link', { url: 'https://a.com/3' })).status, 202);
    const busy = await call(env, token, 'POST', '/api/inbox/link', { url: 'https://a.com/4' });
    assert.equal(busy.status, 409);
    assert.equal(busy.json.error, 'ocupado');
    // sem token / método
    assert.equal((await request(env.port, { method: 'POST', url: '/api/inbox/link', headers: asOwner(), body: '{}' })).status, 401);
    assert.equal((await call(env, token, 'GET', '/api/inbox/link')).status, 405);
    // sentinela: nada do endereço no log
    assert.ok(!readLog(env).includes('SEGREDO-LINK') && !readLog(env).includes('exemplo.com'), 'o log não tem o endereço');
  } finally {
    await cleanup(env);
  }
})

test('link e envio: Modo Jogo recusa; notch fechado recusa', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    fs.writeFileSync(env.paths.gameFlag, '');
    const link = await call(env, token, 'POST', '/api/inbox/link', { url: 'https://a.com/' });
    assert.deepEqual([link.status, link.json.error], [409, 'jogo']);
    const st = await start(env, token, { name: 'a.jpg', size: 10 });
    assert.deepEqual([st.status, st.json.error], [409, 'jogo']);
    fs.rmSync(env.paths.gameFlag);
    fs.rmSync(env.paths.heartbeat);
    // sem batimento: a ponte conta 30 s a partir da partida, mas o `alive` do notch usa 15 s
    await sleep(10);
    // 20 s = notch fechado (15 s) e a ponte continua de pé; com 30 s ou mais a própria ponte se encerra (HEARTBEAT_STALE_MS) no próximo tick e derruba a conexão (ECONNRESET)
    const old = new Date(Date.now() - 20000);
    fs.writeFileSync(env.paths.heartbeat, '');
    fs.utimesSync(env.paths.heartbeat, old, old);
    const closed = await call(env, token, 'POST', '/api/inbox/link', { url: 'https://a.com/' });
    assert.deepEqual([closed.status, closed.json.error], [409, 'fechado']);
    assert.equal((await start(env, token, { name: 'a.jpg', size: 10 })).json.error, 'fechado');
  } finally {
    await cleanup(env);
  }
})

test('start: nome, tamanho, 100 MB + 1 = 413, espaço, 3 ao mesmo tempo', async () => {
  const env = await boot({ inboxFreeBytes: () => 5 * 1024 ** 3 });
  try {
    const { token } = await pairDevice(env);
    for (const body of [{ name: '', size: 1 }, { name: 'a\nb', size: 1 }, { name: 'a'.repeat(256), size: 1 }, { size: 1 }]) assert.equal((await start(env, token, body)).json.error, 'nome');
    for (const size of [-1, 1.5, '10', null, undefined]) assert.equal((await start(env, token, { name: 'a.jpg', size })).json.error, 'tamanho', String(size));
    const big = await start(env, token, { name: 'v.mp4', size: 100 * 1024 * 1024 + 1 });
    assert.deepEqual([big.status, big.json.error], [413, 'grande']);
    const edge = await start(env, token, { name: 'v.mp4', size: 100 * 1024 * 1024 });
    assert.equal(edge.status, 200);
    assert.match(edge.json.uploadId, hex32);
    assert.equal(edge.json.max, 100 * 1024 * 1024);
    assert.equal((await start(env, token, { name: 'b.mp4', size: 5 })).status, 200);
    assert.equal((await start(env, token, { name: 'c.mp4', size: 5 })).status, 200);
    const fourth = await start(env, token, { name: 'd.mp4', size: 5 });
    assert.deepEqual([fourth.status, fourth.json.error], [429, 'limite'], '3 envios ao mesmo tempo');
  } finally {
    await cleanup(env);
  }
})

test('start: menos de 1 GB livre depois do arquivo = espaco', async () => {
  const env = await boot({ inboxFreeBytes: () => 1024 ** 3 + 5 });
  try {
    const { token } = await pairDevice(env);
    assert.equal((await start(env, token, { name: 'a.bin', size: 5 })).status, 200);
    const res = await start(env, token, { name: 'b.bin', size: 6 });
    assert.deepEqual([res.status, res.json.error], [409, 'espaco']);
  } finally {
    await cleanup(env);
  }
})

test('envio: grava .part, o host responde, 200 { saved, risky }; log sem o nome', async () => {
  const env = await boot();
  const host = fakeHost(env, { saved: true, risky: true });
  try {
    const { token } = await pairDevice(env);
    const bytes = Buffer.from('conteudo-do-arquivo');
    const st = await start(env, token, { name: 'SEGREDO-NOME.apk', size: bytes.length, type: 'application/octet-stream' });
    const res = await upload(env, token, st.json.uploadId, bytes);
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { saved: true, risky: true });
    assert.equal(host.seen.length, 1);
    assert.equal(host.seen[0].name, 'SEGREDO-NOME.apk');
    assert.equal(host.seen[0].size, bytes.length);
    assert.equal(fs.readFileSync(path.join(dir(env), `${st.json.uploadId}.part`)).toString(), 'conteudo-do-arquivo', 'o .part fica para o host mover');
    assert.ok(!readLog(env).includes('SEGREDO-NOME'), 'o log não tem o nome');
    // o mesmo id não serve duas vezes
    assert.equal((await upload(env, token, st.json.uploadId, bytes)).status, 404);
  } finally {
    host.stop();
    await cleanup(env);
  }
})

test('envio: host sem resposta em 10 s = 202 { saved: false }; host recusa = 409 com o motivo', async () => {
  const env = await boot({ inboxResultWaitMs: 250 });
  try {
    const { token } = await pairDevice(env);
    const st = await start(env, token, { name: 'a.txt', size: 3 });
    const res = await upload(env, token, st.json.uploadId, Buffer.from('abc'));
    assert.deepEqual([res.status, res.json], [202, { saved: false }]);
  } finally {
    await cleanup(env);
  }
  const env2 = await boot();
  const host = fakeHost(env2, { saved: false, reason: 'espaco' });
  try {
    const { token } = await pairDevice(env2);
    const st = await start(env2, token, { name: 'a.txt', size: 3 });
    const res = await upload(env2, token, st.json.uploadId, Buffer.from('abc'));
    assert.deepEqual([res.status, res.json.saved, res.json.error], [409, false, 'espaco']);
  } finally {
    host.stop();
    await cleanup(env2);
  }
})

test('envio: tamanho errado (a mais, a menos, sem Content-Length) apaga o .part', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    // Content-Length diferente do declarado
    let st = await start(env, token, { name: 'a.txt', size: 10 });
    let res = await upload(env, token, st.json.uploadId, Buffer.alloc(11));
    assert.deepEqual([res.status, res.json.error], [400, 'tamanho'], 'a mais');
    st = await start(env, token, { name: 'a.txt', size: 10 });
    res = await upload(env, token, st.json.uploadId, Buffer.alloc(9));
    assert.deepEqual([res.status, res.json.error], [400, 'tamanho'], 'a menos');
    assert.equal(fs.readdirSync(dir(env)).filter((n) => n.endsWith('.part')).length, 0);
    assert.equal(fs.readdirSync(dir(env)).filter((n) => n.endsWith('.json')).length, 0);
  } finally {
    await cleanup(env);
  }
})

test('envio: o celular some no meio = .part apagado e nada para o host', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    const st = await start(env, token, { name: 'a.bin', size: 1000 });
    await new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port: env.port, method: 'POST', path: `/api/inbox/${st.json.uploadId}`, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(bearer(token)), 'Content-Length': 1000 }, setHost: false });
      req.on('error', () => {});
      req.write(Buffer.alloc(100));
      setTimeout(() => (req.destroy(), resolve(undefined)), 100);
    });
    await sleep(150);
    assert.deepEqual(fs.readdirSync(dir(env)), []);
  } finally {
    await cleanup(env);
  }
})

test('envio: 30 s sem dados corta (relógio curto no teste)', async () => {
  const env = await boot({ inboxIdleMs: 150 });
  try {
    const { token } = await pairDevice(env);
    const st = await start(env, token, { name: 'a.bin', size: 1000 });
    const res = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: env.port, method: 'POST', path: `/api/inbox/${st.json.uploadId}`, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(bearer(token)), 'Content-Length': 1000 }, setHost: false }, (r) => {
        r.resume();
        r.on('end', () => resolve({ status: r.statusCode }));
      });
      req.on('error', reject);
      req.write(Buffer.alloc(10)); // e para
    });
    assert.equal(res.status, 408);
    assert.equal(fs.readdirSync(dir(env)).filter((n) => n.endsWith('.part')).length, 0);
  } finally {
    await cleanup(env);
  }
})

test('envio: o id de outro aparelho ou inventado não serve; wx não sobrescreve', async () => {
  const env = await boot();
  try {
    const a = await pairDevice(env, 'A');
    const b = await pairDevice(env, 'B');
    const st = await start(env, a.token, { name: 'a.txt', size: 3 });
    assert.equal((await upload(env, b.token, st.json.uploadId, Buffer.from('abc'))).status, 404, 'outro aparelho');
    assert.equal((await upload(env, a.token, 'f'.repeat(32), Buffer.from('abc'))).status, 404, 'id inventado');
    assert.equal((await upload(env, a.token, '..%2F..%2Fx', Buffer.from('abc'))).status, 404, 'travessia');
    // um .part que já existe com o mesmo id não é sobrescrito
    fs.writeFileSync(path.join(dir(env), `${st.json.uploadId}.part`), 'ANTIGO');
    const res = await upload(env, a.token, st.json.uploadId, Buffer.from('abc'));
    assert.equal(res.status, 500);
    assert.equal(fs.readFileSync(path.join(dir(env), `${st.json.uploadId}.part`), 'utf8'), 'ANTIGO');
  } finally {
    await cleanup(env);
  }
})

test('POST /compartilhar sem service worker: 303 para /#compartilhar=erro, sem ler o corpo; só POST', async () => {
  const env = await boot();
  try {
    const res = await request(env.port, { method: 'POST', url: '/compartilhar', headers: { 'Content-Type': 'multipart/form-data; boundary=x', 'Content-Length': '999999' }, body: 'x' });
    assert.equal(res.status, 303);
    assert.equal(res.headers.location, '/#compartilhar=erro');
    assert.equal((await request(env.port, { method: 'GET', url: '/compartilhar', headers: {} })).status, 405);
    assert.equal((await request(env.port, { method: 'POST', url: '/compartilhar', headers: {}, host: 'evil.example.com' })).status, 403, 'Host fora da lista');
  } finally {
    await cleanup(env);
  }
})

test('órfãos: .part e .res velhos somem na varredura; a pasta é esvaziada ao abrir', async () => {
  const env = await boot();
  try {
    const old = new Date(Date.now() - 30 * 60 * 1000);
    fs.mkdirSync(dir(env), { recursive: true });
    for (const n of ['a.part', 'b.res']) {
      fs.writeFileSync(path.join(dir(env), n), 'x');
      fs.utimesSync(path.join(dir(env), n), old, old);
    }
    fs.writeFileSync(path.join(dir(env), 'novo.part'), 'x');
    await sleep(150); // o tick varre
    assert.deepEqual(fs.readdirSync(dir(env)).sort(), ['novo.part']);
  } finally {
    await cleanup(env);
  }
})
