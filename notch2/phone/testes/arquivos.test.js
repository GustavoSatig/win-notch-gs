// Arquivos do app entregues ao celular (static-files.js, ligado no serveStatic da ponte): compressão brotli/gzip, ETag e 304, Cache-Control por tipo.
// Servidor de verdade numa porta aleatória de 127.0.0.1, pasta de dados temporária (nunca o LOCALAPPDATA real).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { boot, request, cleanup } = require('./ajuda');
const { pickEncoding, etagMatches, cacheControlFor, createStaticFiles } = require('../static-files');

const BIG_JS = `export const lista = [${Array.from({ length: 400 }, (_, i) => `'item-${i}'`).join(', ')}]\n`;
const BIG_CSS = Array.from({ length: 200 }, (_, i) => `.c${i}{color:#${(i * 4099).toString(16).padStart(6, '0').slice(0, 6)}}`).join('\n');
const HASHED = '/assets/phone-Dd1vk3x1.js';

/** Sobe a ponte com uma build de mentira: HTML grande e pequeno, JS com e sem hash, CSS, manifesto, PNG */
async function bootBuild() {
  const env = await boot();
  const dist = env.paths.dist;
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), `<!doctype html><title>pwa</title><script type="module" src="${HASHED}"></script>` + '<!-- ' + 'x'.repeat(2000) + ' -->');
  fs.writeFileSync(path.join(dist, 'assets/phone-Dd1vk3x1.js'), BIG_JS);
  fs.writeFileSync(path.join(dist, 'assets/phone-semhash.js'), BIG_JS);
  fs.writeFileSync(path.join(dist, 'assets/phone-Ab3dE5fG.css'), BIG_CSS);
  fs.writeFileSync(path.join(dist, 'manifest.webmanifest'), JSON.stringify({ name: 'Notch', icons: [], pad: 'y'.repeat(1500) }));
  fs.writeFileSync(path.join(dist, 'sw.js'), 'self.x = 1;\n' + '// '.repeat(600));
  fs.writeFileSync(path.join(dist, 'pequeno.js'), 'export const a = 1\n');
  fs.writeFileSync(path.join(dist, 'icon-192.png'), Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(3000, 7)]));
  return env;
}

const get = (env, url, headers = {}, method = 'GET') => request(env.port, { url, headers, method });

test('mesmos bytes: brotli, gzip e sem compressão entregam o mesmo arquivo', async () => {
  const env = await bootBuild();
  try {
    const raw = fs.readFileSync(path.join(env.paths.dist, 'assets/phone-Dd1vk3x1.js'));
    const plain = await get(env, HASHED);
    assert.equal(plain.status, 200);
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.deepEqual(plain.buffer, raw);
    assert.equal(plain.headers['content-length'], String(raw.length));
    const br = await get(env, HASHED, { 'Accept-Encoding': 'gzip, deflate, br' });
    assert.equal(br.headers['content-encoding'], 'br');
    assert.deepEqual(zlib.brotliDecompressSync(br.buffer), raw);
    assert.ok(br.buffer.length < raw.length / 3, 'comprimiu de verdade');
    assert.equal(br.headers['content-length'], String(br.buffer.length));
    const gz = await get(env, HASHED, { 'Accept-Encoding': 'gzip' });
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.deepEqual(zlib.gunzipSync(gz.buffer), raw);
    for (const r of [plain, br, gz]) {
      assert.equal(r.headers['vary'], 'Accept-Encoding');
      assert.match(r.headers['content-type'], /javascript/);
    }
    // o mesmo vale para HTML, CSS e manifesto
    for (const [url, file] of [['/', 'index.html'], ['/assets/phone-Ab3dE5fG.css', 'assets/phone-Ab3dE5fG.css'], ['/manifest.webmanifest', 'manifest.webmanifest']]) {
      const original = fs.readFileSync(path.join(env.paths.dist, file));
      assert.deepEqual(zlib.brotliDecompressSync((await get(env, url, { 'Accept-Encoding': 'br' })).buffer), original, url);
      assert.deepEqual((await get(env, url)).buffer, original, url);
    }
  } finally {
    cleanup(env);
  }
});

test('o que não vale comprimir vai como está: PNG, arquivo pequeno, codificação recusada ou desconhecida', async () => {
  const env = await bootBuild();
  try {
    const png = await get(env, '/icon-192.png', { 'Accept-Encoding': 'br, gzip' });
    assert.equal(png.headers['content-encoding'], undefined);
    assert.equal(png.headers['vary'], undefined);
    assert.deepEqual(png.buffer, fs.readFileSync(path.join(env.paths.dist, 'icon-192.png')));
    const small = await get(env, '/pequeno.js', { 'Accept-Encoding': 'br' });
    assert.equal(small.headers['content-encoding'], undefined);
    assert.equal(small.text, 'export const a = 1\n');
    assert.equal(small.headers['vary'], 'Accept-Encoding', 'texto sempre avisa que a resposta depende da codificação');
    for (const ae of ['identity', 'br;q=0, gzip;q=0', 'deflate', 'zstd']) assert.equal((await get(env, HASHED, { 'Accept-Encoding': ae })).headers['content-encoding'], undefined, ae);
    assert.equal((await get(env, HASHED, { 'Accept-Encoding': 'br;q=0, gzip' })).headers['content-encoding'], 'gzip')
    assert.equal((await get(env, HASHED, { 'Accept-Encoding': 'gzip;q=1, br;q=0.5' })).headers['content-encoding'], 'gzip', 'respeita a preferência do cliente');
  } finally {
    cleanup(env);
  }
});

test('ETag e 304: confere em vez de baixar de novo, por codificação, com os mesmos cabeçalhos (inclusive segurança)', async () => {
  const env = await bootBuild();
  try {
    const first = await get(env, '/', { 'Accept-Encoding': 'br' });
    const etag = first.headers['etag'];
    assert.match(etag, /^"[0-9a-f]+-[0-9a-f]+-br"$/);
    const hit = await get(env, '/', { 'Accept-Encoding': 'br', 'If-None-Match': etag });
    assert.equal(hit.status, 304);
    assert.equal(hit.buffer.length, 0);
    assert.equal(hit.headers['etag'], etag);
    assert.equal(hit.headers['cache-control'], 'no-cache');
    assert.equal(hit.headers['vary'], 'Accept-Encoding');
    assert.equal(hit.headers['content-security-policy'], first.headers['content-security-policy'], 'o CSP continua no 304');
    assert.equal(hit.headers['x-content-type-options'], 'nosniff');
    assert.equal((await get(env, '/', { 'Accept-Encoding': 'br', 'If-None-Match': 'W/' + etag + ', "outro"' })).status, 304, 'comparação fraca e lista');
    assert.equal((await get(env, '/', { 'Accept-Encoding': 'br', 'If-None-Match': '*' })).status, 304);
    // outra codificação = outro corpo = outro ETag: o do brotli não vale para o gzip nem para o texto puro
    assert.equal((await get(env, '/', { 'Accept-Encoding': 'gzip', 'If-None-Match': etag })).status, 200)
    assert.equal((await get(env, '/', { 'If-None-Match': etag })).status, 200);
    const plain = await get(env, '/icon-192.png');
    assert.match(plain.headers['etag'], /^"[0-9a-f]+-[0-9a-f]+"$/);
    assert.equal((await get(env, '/icon-192.png', { 'If-None-Match': plain.headers['etag'] })).status, 304);
    // arquivo trocado = ETag novo: o celular baixa de novo
    const file = path.join(env.paths.dist, 'index.html');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8') + '<!-- mudou -->');
    const changed = await get(env, '/', { 'Accept-Encoding': 'br', 'If-None-Match': etag });
    assert.equal(changed.status, 200);
    assert.notEqual(changed.headers['etag'], etag);
    assert.match(zlib.brotliDecompressSync(changed.buffer).toString(), /mudou/, 'a compressão velha não ficou presa');
    // HEAD: cabeçalhos iguais, sem corpo
    const head = await get(env, HASHED, { 'Accept-Encoding': 'br' }, 'HEAD');
    const full = await get(env, HASHED, { 'Accept-Encoding': 'br' });
    assert.equal(head.status, 200);
    assert.equal(head.buffer.length, 0);
    assert.equal(head.headers['content-length'], full.headers['content-length']);
    assert.equal(head.headers['etag'], full.headers['etag']);
  } finally {
    cleanup(env);
  }
});

test('Cache-Control: arquivo com hash = imutável por um ano; HTML, manifesto, sw.js e o resto = no-cache', async () => {
  const env = await bootBuild();
  try {
    const immutable = 'public, max-age=31536000, immutable';
    assert.equal((await get(env, HASHED)).headers['cache-control'], immutable);
    assert.equal((await get(env, '/assets/phone-Ab3dE5fG.css', { 'Accept-Encoding': 'br' })).headers['cache-control'], immutable);
    for (const url of ['/', '/index.html', '/manifest.webmanifest', '/sw.js', '/assets/phone-semhash.js', '/icon-192.png', '/pequeno.js']) assert.equal((await get(env, url)).headers['cache-control'], 'no-cache', url);
    assert.equal(cacheControlFor('/assets/phone-Dd1vk3x1.js'), immutable);
    assert.equal(cacheControlFor('/sw.js'), 'no-cache');
    assert.equal(cacheControlFor('/assets/app.js'), 'no-cache');
    assert.equal(cacheControlFor('/outra/pasta/phone-Dd1vk3x1.js'), 'no-cache', 'só a pasta assets/ do build');
  } finally {
    cleanup(env);
  }
});

test('cabeçalhos de segurança e CSP iguais com e sem compressão, em toda resposta de arquivo', async () => {
  const env = await bootBuild();
  try {
    const keys = ['content-security-policy', 'x-content-type-options', 'referrer-policy'];
    const plain = await get(env, '/');
    for (const headers of [{ 'Accept-Encoding': 'br' }, { 'Accept-Encoding': 'gzip' }]) {
      const r = await get(env, '/', headers);
      for (const k of keys) assert.equal(r.headers[k], plain.headers[k], k);
    }
    for (const url of ['/', HASHED, '/icon-192.png', '/sw.js']) {
      const r = await get(env, url, { 'Accept-Encoding': 'br' });
      for (const k of keys) assert.ok(r.headers[k], `${url} ${k}`);
    }
    assert.match(plain.headers['content-security-policy'], /default-src 'self'/);
  } finally {
    cleanup(env);
  }
});

test('comprime UMA vez por arquivo e versão, só quando pedem, e respeita o teto de memória', async () => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'estaticos-'));
  try {
    const a = path.join(dir, 'a.js');
    const b = path.join(dir, 'b.js');
    fs.writeFileSync(a, BIG_JS);
    fs.writeFileSync(b, BIG_JS + '// b\n');
    const statics = createStaticFiles({ maxBytes: 2500 });
    assert.equal(statics.compressions(), 0, 'parada não gasta nada');
    const fakeRes = () => {
      const res = { chunks: [], headers: null, destroyed: false, writeHead(status, headers) { res.status = status; res.headers = headers }, end(body) { res.body = body; res.done() } };
      res.finished = new Promise((resolve) => (res.done = resolve));
      return res;
    };
    const send = async (file, ae = 'br') => {
      const res = fakeRes();
      statics.send({ method: 'GET', headers: { 'accept-encoding': ae } }, res, { file, stat: fs.statSync(file), rel: '/' + path.basename(file), ext: '.js', type: 'text/javascript' });
      await res.finished;
      return res;
    };
    await send(a);
    await Promise.all([send(a), send(a), send(a)]);
    assert.equal(statics.compressions(), 1, 'quatro pedidos, uma compressão');
    const kept = statics.bytes();
    assert.ok(kept > 0 && kept <= 2500);
    await send(a, 'gzip');
    assert.equal(statics.compressions(), 2, 'outra codificação, outra compressão');
    // arquivo que mudou comprime de novo e a versão velha sai da memória
    fs.writeFileSync(a, BIG_JS + '// novo\n');
    fs.utimesSync(a, new Date(), new Date(Date.now() + 5000));
    const res = await send(a);
    assert.equal(zlib.brotliDecompressSync(res.body).toString(), BIG_JS + '// novo\n');
    // teto: com 2500 bytes não cabe tudo; nunca passa do teto
    await send(b);
    await send(b, 'gzip');
    assert.ok(statics.bytes() <= 2500, 'bytes guardados ' + statics.bytes());
    // arquivo que some no meio do caminho derruba só a resposta
    const gone = path.join(dir, 'gone.js');
    fs.writeFileSync(gone, BIG_JS);
    const stat = fs.statSync(gone);
    fs.rmSync(gone);
    const bad = { destroyed: false, writeHead() { throw new Error('não devia responder') }, end() {}, destroy() { bad.destroyed = true } };
    statics.send({ method: 'GET', headers: { 'accept-encoding': 'br' } }, bad, { file: gone, stat, rel: '/gone.js', ext: '.js', type: 'text/javascript' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(bad.destroyed, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pickEncoding e etagMatches', () => {
  assert.equal(pickEncoding(undefined), null);
  assert.equal(pickEncoding(''), null);
  assert.equal(pickEncoding('gzip, deflate, br'), 'br');
  assert.equal(pickEncoding('gzip, deflate'), 'gzip');
  assert.equal(pickEncoding('gzip;q=0.9, br;q=0.8'), 'gzip');
  assert.equal(pickEncoding('br;q=0'), null);
  assert.equal(pickEncoding('*'), null, 'curinga não escolhe: serve sem compressão');
  assert.equal(pickEncoding('BR'), 'br');
  assert.equal(etagMatches('"a"', '"a"'), true);
  assert.equal(etagMatches('W/"a"', '"a"'), true);
  assert.equal(etagMatches('"b", "a"', '"a"'), true);
  assert.equal(etagMatches('"b"', '"a"'), false);
  assert.equal(etagMatches(undefined, '"a"'), false);
});
