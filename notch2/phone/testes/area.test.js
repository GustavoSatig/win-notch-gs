// Área de transferência (transfer.js + rotas /api/clipboard): uso único, vencimento, 410, limites (20 000 caracteres; corpo de 96 KB só nesta rota),
// segurança igual às outras rotas, celular -> PC com um host falso, e a sentinela: o texto nunca vai a ponte.log, estado.json, push.json nem ao payload do push.
// Rodar: node --test notch2/phone/testes/area.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { boot, asOwner, bearer, pairDevice, call, request, fakePushServer, fakeDevice, sleep, cleanup } = require('./ajuda');
const { createTransfer, validateText, TEXT_MAX, ITEM_TTL_MS } = require('../transfer');

const ID = 'a1b2c3d4e5f60718';
const SEGREDO = 'SEGREDO-AREA';
const fast = { transferOptions: { waitMs: 400, pollMs: 15 } };

/** O host grava o texto do PC como o phone-transfer.ps1 (`.tmp` + renomear) */
function hostSend(areaDir, { id = ID, text, ttlMs = ITEM_TTL_MS, now = Date.now(), v = 1 } = {}) {
  fs.mkdirSync(areaDir, { recursive: true });
  const file = path.join(areaDir, 'para-celular.json');
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ v, id, text, createdAt: new Date(now).toISOString(), expiresAt: new Date(now + ttlMs).toISOString() }));
  fs.renameSync(`${file}.tmp`, file);
}

/** Host falso do celular -> PC: lê e APAGA cada para-pc-<id>.json e responde (`.tmp` + renomear). `handle(pedido)` devolve a resposta ({ ok, erro }) ou null (mudo) */
function fakeAreaHost(areaDir, handle) {
  fs.mkdirSync(areaDir, { recursive: true });
  /** @type {any[]} */
  const requests = [];
  const timer = setInterval(() => {
    for (const name of fs.readdirSync(areaDir).filter((n) => /^para-pc-[0-9a-f]{16}\.json$/.test(n))) {
      const file = path.join(areaDir, name);
      let req;
      try {
        req = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        continue;
      }
      fs.rmSync(file, { force: true });
      requests.push(req);
      const answer = handle(req);
      if (!answer) continue;
      const out = path.join(areaDir, `resposta-${req.id}.json`);
      fs.writeFileSync(`${out}.tmp`, JSON.stringify({ v: 1, id: req.id, ok: answer.ok, erro: answer.erro ?? null }));
      fs.renameSync(`${out}.tmp`, out);
    }
  }, 10);
  return { requests, stop: () => clearInterval(timer) };
}

/** Espera o texto do PC aparecer em GET /api/clipboard (a ponte lê a pasta a cada tick) */
async function waitWaiting(env, token) {
  for (let i = 0; i < 100; i++) {
    const res = await call(env, token, 'GET', '/api/clipboard');
    if (res.status === 200) return res;
    await sleep(20);
  }
  throw new Error('o texto do PC não chegou à ponte');
}

const readState = (env) => JSON.parse(fs.readFileSync(env.paths.state, 'utf8'));
const allOutputs = (env) => ['log', 'state', 'push'].map((k) => (fs.existsSync(env.paths[k]) ? fs.readFileSync(env.paths[k], 'utf8') : '')).join('\n');

// ---------- transfer.js sem servidor, com relógio falso ----------

function unit(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'area-unit-'));
  const area = path.join(dir, 'area');
  fs.mkdirSync(area);
  let t = 1_800_000_000_000;
  const clock = { now: () => t, advance: (ms) => (t += ms) };
  const logs = [];
  const transfer = createTransfer({ paths: { area }, now: clock.now, log: (m) => logs.push(m), isAlive: () => true, ...over });
  return { dir, area, clock, logs, transfer, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('uso único: o primeiro que pega leva; o segundo recebe 410; o texto nunca sai no peek', () => {
  const u = unit();
  try {
    hostSend(u.area, { text: `${SEGREDO} linha 1\nlinha 2`, now: u.clock.now() });
    u.transfer.tick();
    assert.ok(!fs.existsSync(path.join(u.area, 'para-celular.json')), 'o arquivo de passagem é apagado na hora');
    const seen = u.transfer.peek();
    assert.deepEqual(Object.keys(seen).sort(), ['createdAt', 'id', 'length']);
    assert.equal(seen.id, ID);
    assert.equal(seen.length, `${SEGREDO} linha 1\nlinha 2`.length);
    assert.ok(!JSON.stringify(seen).includes('SEGREDO'));
    assert.deepEqual(u.transfer.state(), { id: ID, kind: 'clip', state: 'waiting', by: null });

    assert.equal(u.transfer.take({ id: 'ffffffffffffffff' }, { name: 'Xiaomi' }).status, 410, 'id que não é o do item');
    assert.equal(u.transfer.take({ id: 'x' }, { name: 'Xiaomi' }).status, 400, 'id fora do formato');
    assert.equal(u.transfer.take(null, { name: 'Xiaomi' }).status, 400);
    const first = u.transfer.take({ id: ID }, { name: 'Xiaomi' });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, { text: `${SEGREDO} linha 1\nlinha 2` });
    const second = u.transfer.take({ id: ID }, { name: 'Outro' });
    assert.equal(second.status, 410);
    assert.deepEqual(second.body, { error: 'sumiu' });
    assert.equal(u.transfer.peek(), null);
    assert.deepEqual(u.transfer.state(), { id: ID, kind: 'clip', state: 'taken', by: 'Xiaomi' });
    assert.ok(u.logs.every((l) => !l.includes('SEGREDO')), 'log sem o texto');
    assert.ok(u.logs.includes('área: levada pelo celular'));
  } finally {
    u.done();
  }
});

test('vence em 2 min (relógio falso): some do peek, o take dá 410 e o estado vira expired; depois some do estado', () => {
  const u = unit();
  try {
    hostSend(u.area, { text: 'oi', now: u.clock.now() });
    u.transfer.tick();
    u.clock.advance(ITEM_TTL_MS - 1000);
    assert.notEqual(u.transfer.peek(), null, 'ainda vale com 1 s para vencer');
    u.clock.advance(1500);
    assert.equal(u.transfer.peek(), null);
    assert.equal(u.transfer.take({ id: ID }, { name: 'Xiaomi' }).status, 410);
    assert.deepEqual(u.transfer.state(), { id: ID, kind: 'clip', state: 'expired', by: null });
    u.clock.advance(61 * 1000);
    assert.equal(u.transfer.state(), null, 'o estado vencido também não fica para sempre');
  } finally {
    u.done();
  }
});

test('o prazo do arquivo não passa de 2 min e arquivo já vencido, de outra versão, sem id, vazio ou grande é ignorado e apagado', () => {
  const u = unit();
  try {
    hostSend(u.area, { text: 'longo', ttlMs: 60 * 60 * 1000, now: u.clock.now() });
    u.transfer.tick();
    u.clock.advance(ITEM_TTL_MS + 1);
    assert.equal(u.transfer.peek(), null, 'o host pediu 1 h, a ponte limita a 2 min');

    const bad = [
      { text: 'x', ttlMs: -1000 }, // já venceu
      { text: 'x', v: 2 },
      { text: 'x', id: 'curto' },
      { text: '   \n ' },
      { text: 'a'.repeat(TEXT_MAX + 1) },
      { text: 'tem\u0000nul' },
    ];
    for (const over of bad) {
      hostSend(u.area, { now: u.clock.now(), ...over });
      u.transfer.tick();
      assert.ok(!fs.existsSync(path.join(u.area, 'para-celular.json')), `apagado: ${JSON.stringify(over).slice(0, 40)}`);
      assert.equal(u.transfer.peek(), null);
    }
    fs.writeFileSync(path.join(u.area, 'para-celular.json'), 'x'.repeat(200 * 1024));
    u.transfer.tick();
    assert.ok(!fs.existsSync(path.join(u.area, 'para-celular.json')), 'arquivo enorme é apagado sem ler');
    fs.writeFileSync(path.join(u.area, 'para-celular.json'), '{nao é json');
    u.transfer.tick();
    assert.equal(u.transfer.peek(), null);
    assert.ok(u.logs.every((l) => !l.includes('SEGREDO') && !l.includes('nul')));
  } finally {
    u.done();
  }
});

test('um texto novo do PC troca o anterior; shutdown e clearFolder esvaziam só os arquivos da área', () => {
  const u = unit();
  try {
    hostSend(u.area, { id: '1111111111111111', text: 'um', now: u.clock.now() });
    u.transfer.tick();
    hostSend(u.area, { id: '2222222222222222', text: 'dois', now: u.clock.now() });
    u.transfer.tick();
    assert.equal(u.transfer.peek().id, '2222222222222222');
    assert.equal(u.transfer.take({ id: '1111111111111111' }, { name: 'X' }).status, 410, 'o anterior foi trocado');

    for (const name of ['para-celular.json', 'para-celular.json.tmp', 'para-pc-0123456789abcdef.json', 'para-pc-0123456789abcdef.json.4242.tmp', 'resposta-0123456789abcdef.json']) fs.writeFileSync(path.join(u.area, name), 'x');
    fs.writeFileSync(path.join(u.area, 'outro.txt'), 'fica');
    u.transfer.shutdown();
    assert.deepEqual(fs.readdirSync(u.area), ['outro.txt']);
    assert.equal(u.transfer.peek(), null);
    assert.equal(u.transfer.state(), null);
  } finally {
    u.done();
  }
});

test('validateText: \\r\\n vira \\n; recusa vazio, só espaço, NUL, não texto e mais de 20 000 caracteres', () => {
  assert.deepEqual(validateText('a\r\nb'), { ok: true, text: 'a\nb' });
  assert.deepEqual(validateText('x'.repeat(TEXT_MAX)), { ok: true, text: 'x'.repeat(TEXT_MAX) });
  for (const bad of ['', '   ', '\n\t', 'x'.repeat(TEXT_MAX + 1), 'a\u0000b', 42, null, undefined, {}, ['a']]) assert.deepEqual(validateText(bad), { ok: false, error: 'texto' });
  assert.equal(validateText('\r\n'.repeat(TEXT_MAX / 2 + 5)).ok, false, 'conta o texto depois de trocar o fim de linha: tudo espaço = vazio');
  assert.equal(validateText('😀'.repeat(TEXT_MAX / 2)).ok, true, 'conta em unidades UTF-16: 10 000 emojis = 20 000');
  assert.equal(validateText('😀'.repeat(TEXT_MAX / 2 + 1)).ok, false);
});

// ---------- pela ponte de verdade ----------

test('rotas: segurança igual às outras (Host, dono, Bearer), métodos e corpo de 96 KB só em POST /api/clipboard', async () => {
  const env = await boot(fast);
  try {
    const { token } = await pairDevice(env);
    for (const [method, url] of [['GET', '/api/clipboard'], ['POST', '/api/clipboard'], ['POST', '/api/clipboard/take']]) {
      assert.equal((await request(env.port, { method, url, headers: asOwner(), body: method === 'POST' ? '{}' : undefined })).status, 401, `sem Bearer: ${method} ${url}`);
      assert.equal((await request(env.port, { method, url, headers: bearer(token), body: method === 'POST' ? '{}' : undefined })).status, 403, `sem dono: ${method} ${url}`);
      assert.equal((await request(env.port, { method, url, headers: asOwner(bearer(token)), host: 'evil.example.com', body: method === 'POST' ? '{}' : undefined })).status, 403, `Host fora: ${method} ${url}`);
    }
    assert.equal((await call(env, token, 'GET', '/api/clipboard')).status, 204, 'nada esperando');
    assert.equal((await call(env, token, 'DELETE', '/api/clipboard')).status, 405);
    assert.equal((await call(env, token, 'PUT', '/api/clipboard/take')).status, 405);
    assert.equal((await call(env, token, 'GET', '/api/clipboard/take')).status, 405);
    assert.equal((await request(env.port, { method: 'POST', url: '/api/clipboard', headers: asOwner(bearer(token)), body: '{nao' })).status, 400);

    // corpo: 96 KB aceitos só aqui; as outras rotas continuam em 4 KB
    assert.equal((await call(env, token, 'POST', '/api/clipboard/take', { id: ID, lixo: 'x'.repeat(5000) })).status, 413, 'take: 4 KB');
    assert.equal((await call(env, token, 'POST', '/api/action', { action: 'x', lixo: 'x'.repeat(5000) })).status, 413, 'action: 4 KB');
    assert.equal((await call(env, token, 'POST', '/api/clipboard', { text: 'x'.repeat(97 * 1024) })).status, 413, 'clipboard: acima de 96 KB');
    // 5 KB no clipboard passam do 4 KB das outras rotas e chegam à validação do texto (a pasta area\ não existe: o recurso está desligado)
    const five = await call(env, token, 'POST', '/api/clipboard', { text: 'x'.repeat(5000) });
    assert.equal(five.status, 409);
    assert.equal(five.json.error, 'desligada');
  } finally {
    cleanup(env);
  }
});

test('PC -> celular pela ponte: peek sem texto, take uma vez só, estado.json com o estado e o nome do aparelho, 410 depois', async () => {
  const env = await boot(fast);
  try {
    const { token } = await pairDevice(env, 'Xiaomi 2201');
    fs.mkdirSync(env.paths.area, { recursive: true });
    hostSend(env.paths.area, { text: `${SEGREDO}\ncom acento: ação` });
    const peek = await waitWaiting(env, token);
    assert.deepEqual(Object.keys(peek.json).sort(), ['createdAt', 'id', 'length']);
    assert.equal(peek.json.id, ID);
    assert.equal(peek.json.length, `${SEGREDO}\ncom acento: ação`.length);
    assert.ok(!peek.text.includes('SEGREDO'), 'GET nunca leva o texto');
    await sleep(120);
    assert.deepEqual(readState(env).transfer, { out: { id: ID, kind: 'clip', state: 'waiting', by: null } });

    assert.equal((await call(env, token, 'POST', '/api/clipboard/take', { id: 'ffffffffffffffff' })).status, 410, 'outro id não leva');
    assert.equal((await call(env, token, 'POST', '/api/clipboard/take', {})).status, 400);
    const take = await call(env, token, 'POST', '/api/clipboard/take', { id: ID });
    assert.equal(take.status, 200);
    assert.deepEqual(take.json, { text: `${SEGREDO}\ncom acento: ação` });
    const again = await call(env, token, 'POST', '/api/clipboard/take', { id: ID });
    assert.equal(again.status, 410);
    assert.deepEqual(again.json, { error: 'sumiu' });
    assert.equal((await call(env, token, 'GET', '/api/clipboard')).status, 204);
    await sleep(120);
    assert.deepEqual(readState(env).transfer, { out: { id: ID, kind: 'clip', state: 'taken', by: 'Xiaomi 2201' } });
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.match(log, /área: levada pelo celular/);
    assert.ok(!allOutputs(env).includes('SEGREDO'), 'sentinela: o texto não está no log, no estado nem no push.json');
  } finally {
    cleanup(env);
  }
});

test('vence pela ponte: ttl curto, depois do prazo 204, 410 e estado expired', async () => {
  const env = await boot({ transferOptions: { waitMs: 400, pollMs: 15, ttlMs: 250 } });
  try {
    const { token } = await pairDevice(env);
    fs.mkdirSync(env.paths.area, { recursive: true });
    hostSend(env.paths.area, { text: 'curto' });
    const peek = await waitWaiting(env, token);
    await sleep(400);
    assert.equal((await call(env, token, 'GET', '/api/clipboard')).status, 204);
    assert.equal((await call(env, token, 'POST', '/api/clipboard/take', { id: peek.json.id })).status, 410);
    await sleep(120);
    assert.deepEqual(readState(env).transfer, { out: { id: ID, kind: 'clip', state: 'expired', by: null } });
  } finally {
    cleanup(env);
  }
});

test('celular -> PC: o host recebe texto, aparelho e id; 200; respostas de erro do host viram 409; texto ruim vira 400', async () => {
  const env = await boot(fast);
  const host = fakeAreaHost(env.paths.area, (req) => (req.text === 'recusa-fechado' ? { ok: false, erro: 'fechado' } : req.text === 'recusa-falhou' ? { ok: false, erro: 'falhou' } : req.text === 'recusa-estranha' ? { ok: false, erro: 'outra-coisa' } : { ok: true }));
  try {
    const { token } = await pairDevice(env, 'Xiaomi 2201');
    const ok = await call(env, token, 'POST', '/api/clipboard', { text: `${SEGREDO} a\r\nb` });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.json, { ok: true });
    assert.equal(host.requests.length, 1);
    assert.deepEqual(Object.keys(host.requests[0]).sort(), ['device', 'id', 'text', 'v']);
    assert.equal(host.requests[0].v, 1);
    assert.match(host.requests[0].id, /^[0-9a-f]{16}$/);
    assert.equal(host.requests[0].text, `${SEGREDO} a\nb`, '\\r\\n vira \\n');
    assert.equal(host.requests[0].device, 'Xiaomi 2201');
    assert.deepEqual(fs.readdirSync(env.paths.area), [], 'a pasta fica vazia: pedido e resposta apagados');

    assert.deepEqual((await call(env, token, 'POST', '/api/clipboard', { text: 'recusa-fechado' })).json, { error: 'fechado' });
    assert.equal((await call(env, token, 'POST', '/api/clipboard', { text: 'recusa-fechado' })).status, 409);
    assert.deepEqual((await call(env, token, 'POST', '/api/clipboard', { text: 'recusa-falhou' })).json, { error: 'falhou' });
    assert.deepEqual((await call(env, token, 'POST', '/api/clipboard', { text: 'recusa-estranha' })).json, { error: 'falhou' });

    for (const bad of [{}, { text: '' }, { text: '   ' }, { text: 5 }, { text: 'a\u0000b' }, { text: 'x'.repeat(TEXT_MAX + 1) }, null, [], 'texto']) {
      const res = await call(env, token, 'POST', '/api/clipboard', bad);
      assert.equal(res.status, 400, JSON.stringify(bad)?.slice(0, 40));
      assert.deepEqual(res.json, { error: 'texto' });
    }
    assert.equal(host.requests.length, 5, 'texto ruim nem chega ao host (só os 5 envios bons)');
    // o limite: 20 000 caracteres de 2 bytes (40 KB no corpo) passam
    assert.equal((await call(env, token, 'POST', '/api/clipboard', { text: 'é'.repeat(TEXT_MAX) })).status, 200);
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.match(log, /área: recebida do celular/);
    assert.ok(!allOutputs(env).includes('SEGREDO'), 'sentinela: o texto do celular não está no log nem no estado');
  } finally {
    host.stop();
    cleanup(env);
  }
});

test('celular -> PC: host mudo vira 504 e o pedido é apagado; notch fechado 409 fechado; sem a pasta 409 desligada', async () => {
  const env = await boot(fast);
  try {
    const { token } = await pairDevice(env);
    assert.deepEqual((await call(env, token, 'POST', '/api/clipboard', { text: 'oi' })).json, { error: 'desligada' }, 'sem a pasta area\\');
    fs.mkdirSync(env.paths.area, { recursive: true });
    const mute = await call(env, token, 'POST', '/api/clipboard', { text: 'oi' });
    assert.equal(mute.status, 504);
    assert.deepEqual(mute.json, { error: 'sem-resposta' });
    assert.deepEqual(fs.readdirSync(env.paths.area), [], 'o pedido que ninguém leu foi apagado');
    // notch fechado = batimento com mais de 15 s; abaixo de 30 s, senão o vigia da ponte encerra o processo no meio do teste
    fs.utimesSync(env.paths.heartbeat, new Date(Date.now() - 20000), new Date(Date.now() - 20000));
    const closed = await call(env, token, 'POST', '/api/clipboard', { text: 'oi' });
    assert.equal(closed.status, 409);
    assert.deepEqual(closed.json, { error: 'fechado' });
    assert.deepEqual(fs.readdirSync(env.paths.area), []);
  } finally {
    cleanup(env);
  }
});

test('celular -> PC: 10 por minuto, o 11º é 429; texto recusado não conta', async () => {
  const env = await boot(fast);
  const host = fakeAreaHost(env.paths.area, () => ({ ok: true }));
  try {
    const { token } = await pairDevice(env);
    for (let i = 0; i < 3; i++) assert.equal((await call(env, token, 'POST', '/api/clipboard', { text: '' })).status, 400);
    for (let i = 0; i < 10; i++) assert.equal((await call(env, token, 'POST', '/api/clipboard', { text: `t${i}` })).status, 200, `envio ${i + 1}`);
    const limit = await call(env, token, 'POST', '/api/clipboard', { text: 'extra' });
    assert.equal(limit.status, 429);
    assert.deepEqual(limit.json, { error: 'limite' });
    assert.equal(host.requests.length, 10);
  } finally {
    host.stop();
    cleanup(env);
  }
});

test('push do texto do PC: payload só { t: "clip" }, sem o texto; texto do PC e do celular nunca em ponte.log, estado.json nem push.json', async () => {
  const fake = await fakePushServer(201);
  const env = await boot({ ...fast, pushTransport: fake.transport });
  const host = fakeAreaHost(env.paths.area, () => ({ ok: true }));
  try {
    const { token } = await pairDevice(env);
    const dev = fakeDevice();
    assert.equal((await call(env, token, 'POST', '/api/push/subscribe', dev.subscription)).status, 200);
    hostSend(env.paths.area, { text: `${SEGREDO}-DO-PC` });
    await waitWaiting(env, token);
    await env.bridge.notifier.idle();
    for (let i = 0; i < 50 && fake.received.length === 0; i++) await sleep(20);
    assert.equal(fake.received.length, 1, 'um aviso por texto');
    const plain = dev.decrypt(fake.received[0].body).text;
    assert.deepEqual(JSON.parse(plain), { t: 'clip' });
    assert.ok(!plain.includes('SEGREDO'));
    assert.equal(fake.received[0].origHost, 'fcm.googleapis.com');
    assert.match(fake.received[0].headers.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
    assert.equal(fake.received[0].headers.urgency, 'high');
    assert.ok(Number(fake.received[0].headers.ttl) <= 120);

    assert.equal((await call(env, token, 'POST', '/api/clipboard', { text: `${SEGREDO}-DO-CELULAR` })).status, 200);
    await sleep(150);
    const all = allOutputs(env);
    assert.ok(!all.includes('SEGREDO'), 'nenhum dos dois textos nos arquivos da ponte');
    assert.ok(!fs.readFileSync(env.paths.log, 'utf8').includes('ENDPOINT-SENTINELA'), 'e o log segue sem o endereço do push');
  } finally {
    host.stop();
    cleanup(env);
    fake.close();
  }
});

test('sem aparelho inscrito não há push (e o texto fica esperando do mesmo jeito); ao abrir a ponte esvazia a área', async () => {
  const fake = await fakePushServer(201);
  const env = await boot({ ...fast, pushTransport: fake.transport });
  try {
    const { token } = await pairDevice(env);
    hostSend(env.paths.area, { text: 'sem push' });
    await waitWaiting(env, token);
    await sleep(100);
    assert.equal(fake.received.length, 0);
    assert.match(fs.readFileSync(env.paths.log, 'utf8'), /área: texto do PC guardado \(sem aviso/);
  } finally {
    cleanup(env);
    fake.close();
  }
});
