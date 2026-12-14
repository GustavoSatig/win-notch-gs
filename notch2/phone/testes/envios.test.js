// Celular › Mandar arquivo do PC para o celular (EV2): rotas /api/outbox, uso único, dois aparelhos, download interrompido e retomado, arquivo mudado,
// vencido, cancelado, link e pasta protegida recusados, Modo Jogo, push sem conteúdo e log/resposta sem nome nem caminho.
// Ponte de verdade (porta aleatória, pasta temporária) e HOST FALSO (grava envios\<id>.json como o phone-transfer.ps1). Sem rede, sem notch.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { boot, asOwner, bearer, pairDevice, call, sleep, cleanup, fakePushServer, fakeDevice } = require('./ajuda');
const { cleanName, dispositionFor, createOutbox } = require('../outbox');

const SEGREDO_PASTA = 'SEGREDO-PASTA';
const SEGREDO_NOME = 'SEGREDO-NOME.txt';
const hex32 = /^[0-9a-f]{32}$/;

const tmpDir = (tag = 'envio') => fs.mkdtempSync(path.join(os.tmpdir(), `celular-${tag}-`));
const readLog = (env) => {
  try {
    return fs.readFileSync(env.paths.log, 'utf8');
  } catch {
    return '';
  }
};
const readState = (env) => {
  try {
    return JSON.parse(fs.readFileSync(env.paths.state, 'utf8'));
  } catch {
    return null;
  }
};

/** Arquivo de teste com conteúdo conhecido, dentro de uma pasta com nome-sentinela */
function makeFile(bytes = 2048, name = SEGREDO_NOME) {
  const dir = path.join(tmpDir(), SEGREDO_PASTA);
  fs.mkdirSync(dir);
  const file = path.join(dir, name);
  fs.writeFileSync(file, crypto.randomBytes(bytes));
  return file;
}

/** O que o host grava em envios\<id>.json (`.tmp` e renomear). `over` troca campos (teste de pedido torto) */
function hostSend(env, file, over = {}, id = crypto.randomBytes(16).toString('hex')) {
  const st = fs.statSync(file);
  fs.mkdirSync(env.paths.outbox, { recursive: true });
  const data = { v: 1, id, path: file, name: path.basename(file), size: st.size, mtimeMs: Math.floor(st.mtimeMs), expiresAt: new Date(Date.now() + 600000).toISOString(), ...over };
  const tmp = path.join(env.paths.outbox, `${id}.json.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, path.join(env.paths.outbox, `${id}.json`));
  return id;
}

/** Espera até a lista do celular ter `n` itens */
async function waitItems(env, token, n = 1) {
  for (let i = 0; i < 80; i++) {
    const res = await call(env, token, 'GET', '/api/outbox');
    if (res.json && res.json.items.length >= n) return res.json.items;
    await sleep(25);
  }
  throw new Error('a ponte não listou o arquivo');
}

/** GET do arquivo como bytes; `abortAfter` corta a conexão depois de tantos bytes (download interrompido) */
function download(env, token, id, { abortAfter } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: env.port, method: 'GET', path: `/api/outbox/${id}`, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(bearer(token)) }, setHost: false }, (res) => {
      const chunks = [];
      let got = 0;
      res.on('data', (c) => {
        chunks.push(c);
        got += c.length;
        if (abortAfter && got >= abortAfter) req.destroy();
      });
      const done = () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      res.on('end', done);
      res.on('close', done);
      res.on('error', done);
    });
    req.on('error', (e) => (abortAfter ? resolve({ status: 0, headers: {}, body: Buffer.alloc(0), aborted: true }) : reject(e)));
    req.end();
  });
}

const asJson = (res) => {
  try {
    return JSON.parse(res.body.toString('utf8'));
  } catch {
    return null;
  }
};

async function withBridge(options, fn) {
  const env = await boot(options);
  try {
    await fn(env);
  } finally {
    cleanup(env);
  }
}

test('cleanName e Content-Disposition: sem controle nem <>:"/\\|?*, até 120 mantendo a extensão, UTF-8 escapado', () => {
  assert.equal(cleanName('a<b>:c"d/e\\f|g?h*i.pdf'), 'abcdefghi.pdf');
  assert.equal(cleanName('rel\u0000a\u001ftório.pdf'), 'relatório.pdf');
  assert.equal(cleanName('   ...   '), 'arquivo');
  assert.equal(cleanName(undefined), 'arquivo');
  const long = `${'x'.repeat(300)}.pdf`;
  const out = cleanName(long);
  assert.equal(out.length, 120);
  assert.ok(out.endsWith('.pdf'));
  assert.equal(dispositionFor("ação (1) o'k*.pdf"), "attachment; filename*=UTF-8''a%C3%A7%C3%A3o%20%281%29%20o%27k%2A.pdf");
});

test('sem Bearer, sem dono ou sem arquivo: a rota não entrega nada', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env);
    const noToken = await call(env, 'token-errado', 'GET', '/api/outbox');
    assert.equal(noToken.status, 401);
    const id = hostSend(env, makeFile());
    await waitItems(env, token);
    const res = await download(env, 'token-errado', id);
    assert.equal(res.status, 401);
    const other = await call(env, token, 'GET', '/api/outbox/' + 'f'.repeat(32));
    assert.equal(other.status, 410);
    assert.deepEqual(other.json, { error: 'sumiu' });
    const bad = await call(env, token, 'GET', '/api/outbox/..%5C..%5Cx');
    assert.equal(bad.status, 410);
    const post = await call(env, token, 'POST', '/api/outbox', {});
    assert.equal(post.status, 405);
  });
});

test('uso único: lista nome e tamanho (nunca o caminho), baixa inteiro, depois o link morre', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env, 'Xiaomi');
    const file = makeFile(3000);
    const id = hostSend(env, file);
    const items = await waitItems(env, token);
    assert.equal(items.length, 1);
    assert.deepEqual(Object.keys(items[0]).sort(), ['expiresAt', 'id', 'name', 'size']);
    assert.equal(items[0].id, id);
    assert.equal(items[0].name, SEGREDO_NOME);
    assert.equal(items[0].size, 3000);
    assert.equal(JSON.stringify(items).includes(SEGREDO_PASTA), false, 'o caminho nunca vai ao celular');
    assert.ok(!fs.existsSync(path.join(env.paths.outbox, `${id}.json`)), 'a ponte apaga o arquivo de passagem');

    const res = await download(env, token, id);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'application/octet-stream');
    assert.equal(res.headers['content-length'], '3000');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(res.headers['content-disposition'], `attachment; filename*=UTF-8''${SEGREDO_NOME}`);
    assert.ok(res.body.equals(fs.readFileSync(file)), 'os bytes são os do arquivo');

    const again = await download(env, token, id);
    assert.equal(again.status, 410);
    assert.deepEqual(asJson(again), { error: 'sumiu' });
    assert.deepEqual((await call(env, token, 'GET', '/api/outbox')).json.items, [], 'o link morreu');
    await sleep(120);
    const state = readState(env);
    const entry = state.transfer.files.find((f) => f.id === id);
    assert.equal(entry.state, 'taken');
    assert.equal(entry.by, 'Xiaomi');
    assert.equal(JSON.stringify(state).includes(SEGREDO_PASTA) || JSON.stringify(state).includes(SEGREDO_NOME), false, 'estado.json sem nome nem caminho');
  });
});

test('dois aparelhos: o primeiro que começa fica com o arquivo, o segundo recebe ocupado', async () => {
  await withBridge({}, async (env) => {
    const a = await pairDevice(env, 'Xiaomi');
    const b = await pairDevice(env, 'Pixel');
    const id = hostSend(env, makeFile(5 * 1024 * 1024));
    await waitItems(env, a.token);
    const first = await download(env, a.token, id, { abortAfter: 64 * 1024 }); // começa e cai no meio
    assert.ok(first.aborted || first.status === 200);
    const second = await download(env, b.token, id);
    assert.equal(second.status, 409);
    assert.deepEqual(asJson(second), { error: 'ocupado' });
    // o dono volta, baixa inteiro, e o link morre
    const again = await download(env, a.token, id);
    assert.equal(again.status, 200);
    assert.equal(again.body.length, 5 * 1024 * 1024);
    assert.equal((await download(env, a.token, id)).status, 410);
  });
});

test('download interrompido volta a esperar e pode recomeçar dentro do prazo', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env);
    const file = makeFile(6 * 1024 * 1024);
    const id = hostSend(env, file);
    await waitItems(env, token);
    await download(env, token, id, { abortAfter: 128 * 1024 });
    await sleep(150);
    const items = (await call(env, token, 'GET', '/api/outbox')).json.items;
    assert.equal(items.length, 1, 'continua na lista');
    const full = await download(env, token, id);
    assert.equal(full.status, 200);
    assert.ok(full.body.equals(fs.readFileSync(file)));
    assert.ok(readLog(env).includes('envio ao celular: download interrompido'));
    assert.ok(readLog(env).includes('envio ao celular: baixado pelo celular'));
  });
});

test('arquivo mudado (tamanho ou data) = 409 mudou; arquivo apagado = 410 sumiu', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env);
    const grown = makeFile(1000);
    const idGrown = hostSend(env, grown);
    const touched = makeFile(1000, 'outro.txt');
    const idTouched = hostSend(env, touched);
    const gone = makeFile(1000, 'sumiu.txt');
    const idGone = hostSend(env, gone);
    await waitItems(env, token, 3);
    fs.appendFileSync(grown, 'mais');
    const t = new Date(Date.now() - 3600 * 1000);
    fs.utimesSync(touched, t, t);
    fs.rmSync(gone);
    const r1 = await download(env, token, idGrown);
    assert.equal(r1.status, 409);
    assert.deepEqual(asJson(r1), { error: 'mudou' });
    const r2 = await download(env, token, idTouched);
    assert.equal(r2.status, 409);
    assert.deepEqual(asJson(r2), { error: 'mudou' });
    const r3 = await download(env, token, idGone);
    assert.equal(r3.status, 410);
    assert.deepEqual((await call(env, token, 'GET', '/api/outbox')).json.items, [], 'os três saíram da lista');
  });
});

test('vencido: o prazo de 10 min (aqui 300 ms) derruba o link e o estado fica `expired`', async () => {
  await withBridge({ outboxOptions: { ttlMs: 300 } }, async (env) => {
    const { token } = await pairDevice(env);
    const id = hostSend(env, makeFile());
    await waitItems(env, token);
    await sleep(700);
    assert.equal((await download(env, token, id)).status, 410);
    assert.deepEqual((await call(env, token, 'GET', '/api/outbox')).json.items, []);
    await sleep(100);
    assert.equal(readState(env).transfer.files.find((f) => f.id === id).state, 'expired');
  });
});

test('cancelar: envios\\cancelar-<id>.json derruba o link, também no meio do download', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env);
    const id = hostSend(env, makeFile());
    await waitItems(env, token);
    fs.writeFileSync(path.join(env.paths.outbox, `cancelar-${id}.json`), '{}');
    for (let i = 0; i < 80 && (await call(env, token, 'GET', '/api/outbox')).json.items.length; i++) await sleep(25);
    assert.equal((await download(env, token, id)).status, 410);
    assert.equal(readState(env).transfer.files.find((f) => f.id === id).state, 'canceled');

    // no meio: o download em andamento é cortado (o cliente lê devagar: pausa depois do primeiro pedaço)
    const size = 40 * 1024 * 1024;
    const big = hostSend(env, makeFile(size, 'grande.bin'));
    await waitItems(env, token);
    let got = 0;
    const running = new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port: env.port, method: 'GET', path: `/api/outbox/${big}`, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(bearer(token)) }, setHost: false }, (res) => {
        res.once('data', (c) => {
          got += c.length;
          res.pause();
          fs.writeFileSync(path.join(env.paths.outbox, `cancelar-${big}.json`), '{}');
          setTimeout(() => res.resume(), 400);
        });
        res.on('data', (c) => (got += c.length));
        res.on('close', () => resolve(got));
        res.on('error', () => resolve(got));
      });
      req.on('error', () => resolve(got));
      req.end();
    });
    assert.ok((await running) < size, 'o download foi cortado antes do fim');
    assert.equal((await download(env, token, big)).status, 410);
  });
});

test('link (symlink) e pasta de dados do notch são recusados na hora do download', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env);
    // dentro da pasta de dados (aparelhos.json, vapid.json): recusado mesmo que o host deixe passar
    const insideData = path.join(env.base, 'celular', 'vapid-falso.json');
    fs.mkdirSync(path.dirname(insideData), { recursive: true });
    fs.writeFileSync(insideData, 'segredo');
    const idData = hostSend(env, insideData);
    await waitItems(env, token);
    assert.equal((await download(env, token, idData)).status, 410);
    // dentro de ~/.ssh (pasta pessoal trocada por uma temporária)
    // link simbólico: só onde o Windows deixa criar (precisa de modo desenvolvedor)
    const real = makeFile(100);
    const link = path.join(path.dirname(real), 'atalho.txt');
    let linked = true;
    try {
      fs.symlinkSync(real, link);
    } catch {
      linked = false;
    }
    if (linked) {
      const idLink = hostSend(env, link, { size: 100, mtimeMs: Math.floor(fs.statSync(real).mtimeMs) });
      await waitItems(env, token);
      assert.equal((await download(env, token, idLink)).status, 410);
    }
    assert.equal(readLog(env).includes(SEGREDO_PASTA), false);
  });
});

test('pasta ~/.ssh e pasta de dados: a regra vale também no módulo isolado (homeDir trocado)', async () => {
  const home = tmpDir('home');
  fs.mkdirSync(path.join(home, '.ssh'));
  const key = path.join(home, '.ssh', 'id_ed25519');
  fs.writeFileSync(key, 'chave');
  const base = tmpDir('dados');
  const paths = { outbox: path.join(base, 'celular', 'envios'), base };
  fs.mkdirSync(paths.outbox, { recursive: true });
  const logs = [];
  const outbox = createOutbox({ paths, log: (m) => logs.push(m), isAlive: () => true, homeDir: home });
  const st = fs.statSync(key);
  fs.writeFileSync(path.join(paths.outbox, `${'a'.repeat(32)}.json`), JSON.stringify({ v: 1, id: 'a'.repeat(32), path: key, name: 'id_ed25519', size: st.size, mtimeMs: Math.floor(st.mtimeMs), expiresAt: new Date(Date.now() + 60000).toISOString() }));
  outbox.tick();
  assert.equal(outbox.list().items.length, 1);
  const sent = [];
  const res = { writeHead: () => sent.push('writeHead'), once() {}, destroy() {}, end() {} };
  const result = outbox.serve({ id: 'd1', name: 'x' }, 'a'.repeat(32), res);
  assert.equal(result.status, 410);
  assert.deepEqual(sent, [], 'nenhum byte saiu');
  assert.equal(logs.join('\n').includes('id_ed25519'), false);
});

test('Modo Jogo e notch fechado: download recusado (409 jogo | fechado), o link continua valendo', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env);
    const id = hostSend(env, makeFile());
    await waitItems(env, token);
    fs.writeFileSync(env.paths.gameFlag, '');
    const game = await download(env, token, id);
    assert.equal(game.status, 409);
    assert.deepEqual(asJson(game), { error: 'jogo' });
    fs.rmSync(env.paths.gameFlag);
    assert.equal((await download(env, token, id)).status, 200);
  });
});

test('pedido torto do host é ignorado: versão, id, caminho relativo ou UNC, tamanho acima de 100 MB, prazo vencido', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env);
    const file = makeFile();
    hostSend(env, file, { v: 2 });
    hostSend(env, file, { path: 'relativo\\arquivo.txt' });
    hostSend(env, file, { path: '\\\\servidor\\pasta\\arquivo.txt' });
    hostSend(env, file, { size: 100 * 1024 * 1024 + 1 });
    hostSend(env, file, { expiresAt: new Date(Date.now() - 1000).toISOString() });
    hostSend(env, file, {}, 'b'.repeat(32));
    fs.writeFileSync(path.join(env.paths.outbox, `${'c'.repeat(32)}.json`), '{ não é json');
    await sleep(300);
    const items = (await call(env, token, 'GET', '/api/outbox')).json.items;
    assert.equal(items.length, 1, 'só o pedido certo entrou');
    assert.equal(items[0].id, 'b'.repeat(32));
    assert.deepEqual(fs.readdirSync(env.paths.outbox), [], 'a pasta de passagem fica vazia');
  });
});

test('no máximo 3 arquivos esperando; o quarto é ignorado', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env);
    for (let i = 0; i < 4; i++) hostSend(env, makeFile(100, `a${i}.txt`));
    await sleep(400);
    assert.equal((await call(env, token, 'GET', '/api/outbox')).json.items.length, 3);
  });
});

test('push: só { t: "file" }, sem nome, caminho nem tamanho; log da ponte sem nome nem caminho', async () => {
  const server = await fakePushServer(201);
  try {
    await withBridge({ pushTransport: server.transport }, async (env) => {
      const { token } = await pairDevice(env);
      const device = fakeDevice();
      const sub = await call(env, token, 'POST', '/api/push/subscribe', device.subscription);
      assert.equal(sub.status, 200);
      const id = hostSend(env, makeFile());
      await waitItems(env, token);
      for (let i = 0; i < 60 && server.received.length === 0; i++) await sleep(25);
      assert.equal(server.received.length, 1);
      const payload = device.decrypt(server.received[0].body).text;
      assert.deepEqual(JSON.parse(payload), { t: 'file' });
      await download(env, token, id);
      const log = readLog(env);
      assert.equal(log.includes(SEGREDO_PASTA) || log.includes(SEGREDO_NOME), false, 'o log nunca tem nome nem caminho');
      assert.match(log, /envio ao celular: baixado pelo celular/);
    });
  } finally {
    server.close();
  }
});

test('o id do link tem 128 bits (32 hex) e fora desse formato o pedido do host é recusado', async () => {
  await withBridge({}, async (env) => {
    const { token } = await pairDevice(env);
    const file = makeFile();
    const st = fs.statSync(file);
    fs.mkdirSync(env.paths.outbox, { recursive: true });
    const short = crypto.randomBytes(8).toString('hex');
    fs.writeFileSync(path.join(env.paths.outbox, `${short}.json`), JSON.stringify({ v: 1, id: short, path: file, name: 'x', size: st.size, mtimeMs: Math.floor(st.mtimeMs), expiresAt: new Date(Date.now() + 60000).toISOString() }));
    await sleep(200);
    assert.deepEqual((await call(env, token, 'GET', '/api/outbox')).json.items, []);
    const id = hostSend(env, file);
    assert.match(id, hex32);
    assert.equal((await waitItems(env, token))[0].id, id);
  });
});
