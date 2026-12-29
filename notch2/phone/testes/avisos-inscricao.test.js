// Celular › Avisos que não se perdem (parte 1): lista de aparelhos e de inscrições que não se perdem por erro de leitura, inscrição "perdida"
// (404/410), nível do service worker (v), GET /api/push/status e POST /api/push/test. Tudo em pasta temporária e com servidor de push falso:
// nunca o LOCALAPPDATA de verdade, nunca um push de verdade.
// Rodar: node --test notch2/phone/testes/avisos-inscricao.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const push = require('../push');
const { createAuth, newCode, sha256 } = require('../auth');
const { startBridge } = require('../server');
const { boot, call, cleanup, fakeDevice, fakePushServer, freePort, fx, pairDevice, request, asOwner, bearer, sleep } = require('./ajuda');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'celular-avisos-'));
const ID_A = 'a'.repeat(16);
const ID_B = 'b'.repeat(16);
const realRead = fs.readFileSync;

/** Faz a leitura de um arquivo falhar (como o Windows faz com arquivo preso por outro processo) enquanto `state.locked` for verdade */
function lockReads(endsWith, code = 'EBUSY') {
  const state = { locked: true };
  fs.readFileSync = function (file, ...rest) {
    if (state.locked && String(file).endsWith(endsWith)) throw Object.assign(new Error('resource busy or locked'), { code });
    return realRead.call(this, file, ...rest);
  };
  state.restore = () => {
    fs.readFileSync = realRead;
  };
  return state;
}
const readJson = (file) => JSON.parse(realRead(file, 'utf8'));

test('inscrições: arquivo preso (EBUSY) ou JSON quebrado não poda nem grava por cima; sem o arquivo (ENOENT) é vazio de verdade', () => {
  const dir = tmp();
  const file = path.join(dir, 'push.json');
  const lock = lockReads('push.json');
  lock.locked = false;
  try {
    // ENOENT: confiável e vazio
    const first = push.createPushStore({ file });
    assert.equal(first.ready(), true);
    assert.deepEqual(first.list(), []);
    const sub = push.parseSubscription(fakeDevice('um').subscription);
    assert.equal(first.set(ID_A, sub, 2), true);
    const saved = realRead(file, 'utf8');

    // arquivo preso: a ponte sobe sem lista confiável e não mexe em nada
    lock.locked = true;
    const busy = push.createPushStore({ file });
    assert.equal(busy.ready(), false);
    assert.deepEqual(busy.list(), []);
    assert.equal(busy.prune([ID_B]), 0, 'poda com lista ilegível não faz nada');
    assert.equal(busy.set(ID_B, sub), false);
    assert.equal(busy.remove(ID_A), false);
    assert.equal(busy.removeEndpoint(sub.endpoint), false);
    assert.equal(busy.markLost(sub.endpoint), false);
    assert.equal(busy.touchOk(sub.endpoint), false);
    assert.equal(busy.status(ID_A), null);
    lock.restore();
    assert.equal(realRead(file, 'utf8'), saved, 'nada foi gravado por cima');

    // o arquivo volta: a próxima tentativa lê e passa a valer
    assert.equal(busy.ready(), true);
    assert.deepEqual(busy.list().map((s) => [s.deviceId, s.v]), [[ID_A, 2]]);
    assert.equal(busy.prune(null), 0, 'lista de aparelhos não confiável (null) também não poda');
    assert.equal(busy.list().length, 1);

    // JSON quebrado (e JSON de outro formato): também não é confiável e também não é sobrescrito
    for (const broken of ['não é json', '', '[]', '{"v":1}', 'null']) {
      fs.writeFileSync(file, broken);
      const bad = push.createPushStore({ file });
      assert.equal(bad.ready(), false, JSON.stringify(broken));
      assert.equal(bad.set(ID_A, sub), false);
      assert.equal(bad.prune([]), 0);
      assert.equal(realRead(file, 'utf8'), broken, 'o arquivo estragado fica como está (nada de gravar lista vazia por cima)');
      fs.writeFileSync(file, saved);
      assert.equal(bad.ready(), true, 'arrumou o arquivo: lê na próxima tentativa');
      assert.equal(bad.list().length, 1);
    }
    // depois de ler bem, a memória é a verdade: arquivo estragado depois não derruba o que já se sabe
    fs.writeFileSync(file, 'lixo');
    assert.equal(busy.ready(), true);
    assert.equal(busy.list().length, 1);
  } finally {
    lock.restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('inscrições: v ausente ou fora do formato vale 1; lastOkAt; 404/410 vira "perdida" e a nova inscrição, o Desligar e a poda limpam', () => {
  const dir = tmp();
  const file = path.join(dir, 'push.json');
  let clock = Date.UTC(2026, 11, 29, 12, 0, 0);
  try {
    const store = push.createPushStore({ file, now: () => clock });
    const a = push.parseSubscription(fakeDevice('a').subscription);
    const b = push.parseSubscription(fakeDevice('b').subscription);
    store.set(ID_A, a);
    assert.equal(store.list()[0].v, 1, 'v ausente = 1');
    for (const bad of [0, 100, 1.5, '2', null, -1, NaN]) {
      store.set(ID_A, a, bad);
      assert.equal(store.list()[0].v, 1, `v=${String(bad)} = 1`);
    }
    store.set(ID_A, a, 2);
    assert.equal(store.list()[0].v, 2);
    assert.deepEqual(store.status(ID_A), { state: 'on', level: 2, lastOkAt: null });
    assert.deepEqual(store.status(ID_B), { state: 'off', level: 1, lastOkAt: null });

    // entrega aceita: guarda a hora; inscrever de novo no mesmo endereço mantém a hora
    clock += 5000;
    assert.equal(store.touchOk(a.endpoint), true);
    const okAt = new Date(clock).toISOString();
    assert.deepEqual(store.status(ID_A), { state: 'on', level: 2, lastOkAt: okAt });
    store.set(ID_A, a, 2);
    assert.equal(store.status(ID_A).lastOkAt, okAt);
    store.set(ID_A, b, 2);
    assert.equal(store.status(ID_A).lastOkAt, null, 'outro endereço = inscrição nova, sem entrega ainda');
    store.set(ID_A, a, 2);
    store.touchOk(a.endpoint);

    // 404/410: apaga a inscrição e guarda só { deviceId, lostAt }
    clock += 1000;
    assert.equal(store.markLost(a.endpoint), true);
    assert.equal(store.list().length, 0);
    assert.equal(store.has(ID_A), false);
    assert.equal(store.status(ID_A).state, 'lost');
    const onDisk = readJson(file);
    assert.deepEqual(onDisk.subs, []);
    assert.equal(onDisk.lost.length, 1);
    assert.equal(onDisk.lost[0].deviceId, ID_A);
    assert.equal(onDisk.lost[0].lostAt, new Date(clock).toISOString());
    assert.equal(JSON.stringify(onDisk).includes(a.endpoint), false, 'o endereço da inscrição perdida não fica guardado');
    // sobrevive a reiniciar a ponte
    assert.equal(push.createPushStore({ file }).status(ID_A).state, 'lost');
    assert.equal(store.markLost(a.endpoint), false, 'já perdida');

    // nova inscrição limpa
    store.set(ID_A, a, 2);
    assert.equal(store.status(ID_A).state, 'on');
    assert.deepEqual(readJson(file).lost, []);
    // Desligar (remove) também limpa a marca: foi escolha, não perda
    store.markLost(a.endpoint);
    assert.equal(store.status(ID_A).state, 'lost');
    store.remove(ID_A);
    assert.equal(store.status(ID_A).state, 'off');
    // aparelho desconectado leva a marca junto
    store.set(ID_A, a);
    store.markLost(a.endpoint);
    store.set(ID_B, b);
    assert.equal(store.prune([ID_B]), 0, 'a perdida não conta como inscrição podada');
    assert.equal(store.status(ID_A).state, 'off');
    assert.equal(store.status(ID_B).state, 'on');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('envio: aceito guarda a hora da entrega; 404 e 410 viram "perdida"; teste sem repetir (retry: false) tenta uma vez só', async () => {
  const dir = tmp();
  const ok = await fakePushServer(201);
  const flaky = await fakePushServer(503);
  const gone = await fakePushServer(404);
  try {
    const vapid = push.loadOrCreateVapid(path.join(dir, 'vapid.json'));
    let clock = Date.UTC(2026, 11, 29, 12, 0, 0);
    const store = push.createPushStore({ file: path.join(dir, 'push.json'), now: () => clock });
    store.set(ID_A, push.parseSubscription(fakeDevice('x').subscription), 2);
    const sub = () => store.list()[0];
    const make = (server) => push.createPusher({ vapid, store, transport: server.transport, now: () => clock, retryDelaysMs: [1, 1] });

    assert.equal((await make(ok).send(sub(), { t: 'test' }, { ttl: 60, urgency: 'normal', retry: false })).ok, true);
    assert.equal(ok.received[0].headers.ttl, '60');
    assert.equal(ok.received[0].headers.urgency, 'normal');
    assert.equal(sub().lastOkAt, new Date(clock).toISOString());

    assert.equal((await make(flaky).send(sub(), { t: 'test' }, { retry: false })).ok, false);
    assert.equal(flaky.received.length, 1, 'sem repetir');
    assert.equal((await make(flaky).send(sub(), { t: 'claude' })).ok, false);
    assert.equal(flaky.received.length, 4, 'o envio normal segue repetindo (1 + 3 tentativas)');
    assert.equal(store.list().length, 1, '5xx não apaga');

    const result = await make(gone).send(sub(), { t: 'claude' });
    assert.equal(result.gone, true);
    assert.equal(store.list().length, 0);
    assert.equal(store.status(ID_A).state, 'lost');
  } finally {
    for (const s of [ok, flaky, gone]) s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('aparelhos: sem o arquivo é lista vazia; arquivo preso ou JSON quebrado não é confiável (não pareia, não revoga, não grava) até ler de novo', () => {
  const dir = tmp();
  const file = path.join(dir, 'aparelhos.json');
  const lock = lockReads('aparelhos.json');
  lock.locked = false;
  try {
    const code = newCode();
    const first = createAuth({ file });
    assert.equal(first.ready(), true, 'ENOENT = ainda não pareou ninguém');
    assert.deepEqual(first.list(), []);
    first.startPairing(sha256(code), Date.now() + 1e5);
    const paired = first.pair(code, 'Xiaomi');
    assert.equal(paired.ok, true);
    const saved = realRead(file, 'utf8');

    lock.locked = true;
    const busy = createAuth({ file });
    assert.equal(busy.ready(), false);
    assert.deepEqual(busy.list(), []);
    assert.equal(busy.check(paired.token), null, 'sem a lista, ninguém passa (a ponte responde "iniciando", não "revogado")');
    assert.equal(busy.forget(paired.deviceId), false);
    const code2 = newCode();
    busy.startPairing(sha256(code2), Date.now() + 1e5);
    assert.deepEqual(busy.pair(code2, 'Outro'), { ok: false, error: 'ocupado' });
    assert.equal(realRead(file, 'utf8'), saved, 'nada gravado por cima');
    lock.restore();
    assert.equal(busy.ready(), true);
    assert.equal(busy.list().length, 1);
    assert.ok(busy.check(paired.token));
    assert.ok(busy.pairing(), 'o código de pareamento não foi gasto pela recusa "ocupado"');
    assert.equal(busy.pair(code2, 'Outro').ok, true);

    for (const broken of ['não é json', '', '{}', '[]']) {
      fs.writeFileSync(file, broken);
      assert.equal(createAuth({ file }).ready(), false, JSON.stringify(broken));
    }
    fs.writeFileSync(file, saved);
    assert.equal(createAuth({ file }).ready(), true);
  } finally {
    lock.restore();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** Dois aparelhos pareados, cada um com a própria inscrição num endereço de push diferente */
async function twoDevices(env, level = 2) {
  const out = [];
  for (const [name, tail] of [['Xiaomi', 'ENDPOINT-DO-A'], ['Samsung', 'ENDPOINT-DO-B']]) {
    const { token, deviceId } = await pairDevice(env, name);
    const dev = fakeDevice(tail);
    const body = level === undefined ? dev.subscription : { ...dev.subscription, v: level };
    assert.equal((await call(env, token, 'POST', '/api/push/subscribe', body)).status, 200);
    out.push({ token, deviceId, dev, tail });
  }
  return out;
}

test('GET /api/push/status e POST /api/push/test: estados, erros, 1 a cada 10 s, só para o próprio aparelho, sem endereço no log', async () => {
  const server = await fakePushServer(201);
  let clock = Date.now();
  const env = await boot({ pushTransport: server.transport, now: () => clock });
  try {
    const [a, b] = await twoDevices(env);
    // status: só o aparelho do Bearer
    const status = await call(env, a.token, 'GET', '/api/push/status');
    assert.equal(status.status, 200);
    assert.deepEqual(status.json, { state: 'on', level: 2, lastOkAt: null });
    assert.equal((await call(env, a.token, 'POST', '/api/push/status')).status, 405);
    assert.equal((await request(env.port, { url: '/api/push/status', headers: asOwner() })).status, 401, 'sem Bearer');
    assert.equal((await request(env.port, { url: '/api/push/status', headers: bearer(a.token) })).status, 403, 'sem o dono do Tailscale');
    assert.equal((await request(env.port, { url: '/api/push/status', headers: { ...asOwner(bearer(a.token)), Origin: 'https://evil.example.com' } })).status, 403, 'Origin de fora');
    assert.equal((await call(env, a.token, 'GET', '/api/push/test')).status, 405);

    // teste: chega só ao aparelho que pediu, com payload { t: 'test' }, ttl 60 e urgência normal
    const sent = await call(env, a.token, 'POST', '/api/push/test');
    assert.equal(sent.status, 200);
    assert.deepEqual(sent.json, { ok: true });
    assert.equal(server.received.length, 1);
    assert.match(server.received[0].url, /ENDPOINT-DO-A$/);
    assert.deepEqual(JSON.parse(a.dev.decrypt(server.received[0].body).text), { t: 'test' });
    assert.equal(server.received[0].headers.ttl, '60');
    assert.equal(server.received[0].headers.urgency, 'normal');
    assert.equal((await call(env, a.token, 'GET', '/api/push/status')).json.lastOkAt !== null, true, 'a entrega aceita fica registrada');
    assert.equal((await call(env, b.token, 'GET', '/api/push/status')).json.lastOkAt, null, 'o outro aparelho não mudou');

    // 1 a cada 10 s por aparelho; o outro aparelho não é afetado; depois de 10 s libera
    const again = await call(env, a.token, 'POST', '/api/push/test');
    assert.equal(again.status, 429);
    assert.deepEqual(again.json, { error: 'espere' });
    assert.equal((await call(env, b.token, 'POST', '/api/push/test')).status, 200);
    assert.match(server.received[1].url, /ENDPOINT-DO-B$/);
    clock += 10001;
    assert.equal((await call(env, a.token, 'POST', '/api/push/test')).status, 200);
    assert.equal(server.received.length, 3);

    // log: só evento e código
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.match(log, /aviso de teste enviado/);
    for (const secret of ['ENDPOINT', a.token, b.token, a.deviceId, b.deviceId, 'fcm.googleapis']) assert.ok(!log.includes(secret), `o log vazou ${secret}`);
    for (const file of [env.paths.state]) assert.ok(!fs.readFileSync(file, 'utf8').includes('ENDPOINT'));
  } finally {
    cleanup(env);
    server.close();
  }
});

test('POST /api/push/test: sem inscrição = 404 sem-inscricao; app antigo (v ausente) = 409 app-antigo; envio recusado = 502 e sem repetir', async () => {
  const server = await fakePushServer(500);
  let clock = Date.now();
  const env = await boot({ pushTransport: server.transport, now: () => clock });
  try {
    const { token } = await pairDevice(env);
    const none = await call(env, token, 'POST', '/api/push/test');
    assert.equal(none.status, 404);
    assert.deepEqual(none.json, { error: 'sem-inscricao' });
    assert.deepEqual((await call(env, token, 'GET', '/api/push/status')).json, { state: 'off', level: 1, lastOkAt: null });

    // inscrição de app antigo: sem `v` = nível 1
    const dev = fakeDevice('ENDPOINT-ANTIGO');
    assert.equal((await call(env, token, 'POST', '/api/push/subscribe', dev.subscription)).status, 200);
    assert.deepEqual((await call(env, token, 'GET', '/api/push/status')).json, { state: 'on', level: 1, lastOkAt: null });
    const old = await call(env, token, 'POST', '/api/push/test');
    assert.equal(old.status, 409);
    assert.deepEqual(old.json, { error: 'app-antigo' });
    assert.equal(server.received.length, 0, 'não manda teste para quem não entende');

    // `v` fora do formato = 400 (e a inscrição anterior fica como estava)
    for (const v of [0, 100, 1.5, '2', null, -3]) assert.equal((await call(env, token, 'POST', '/api/push/subscribe', { ...dev.subscription, v })).status, 400, `v=${String(v)}`);
    assert.equal((await call(env, token, 'GET', '/api/push/status')).json.level, 1);
    assert.equal((await call(env, token, 'POST', '/api/push/subscribe', { ...dev.subscription, v: 2 })).status, 200);
    assert.equal((await call(env, token, 'GET', '/api/push/status')).json.level, 2);

    // o servidor de push recusa (500): 502, uma tentativa só, e a inscrição continua
    const failed = await call(env, token, 'POST', '/api/push/test');
    assert.equal(failed.status, 502);
    assert.deepEqual(failed.json, { error: 'envio' });
    assert.equal(server.received.length, 1, 'o teste não repete');
    assert.equal((await call(env, token, 'GET', '/api/push/status')).json.state, 'on');
    assert.match(fs.readFileSync(env.paths.log, 'utf8'), /aviso de teste: recusado \(500\)/);
  } finally {
    cleanup(env);
    server.close();
  }
});

test('410 do servidor de push: o teste devolve 410 perdida, o status vira "lost" e a nova inscrição (ou o Desligar) limpa', async () => {
  const server = await fakePushServer(410);
  let clock = Date.now();
  const env = await boot({ pushTransport: server.transport, now: () => clock });
  try {
    const { token } = await pairDevice(env);
    const dev = fakeDevice('ENDPOINT-PERDIDO');
    await call(env, token, 'POST', '/api/push/subscribe', { ...dev.subscription, v: 2 });
    const lost = await call(env, token, 'POST', '/api/push/test');
    assert.equal(lost.status, 410);
    assert.deepEqual(lost.json, { error: 'perdida' });
    assert.deepEqual((await call(env, token, 'GET', '/api/push/status')).json, { state: 'lost', level: 2, lastOkAt: null });
    assert.equal((await call(env, token, 'POST', '/api/push/test')).status, 410, 'continua perdida até inscrever de novo');
    assert.equal(server.received.length, 1, 'perdida não tenta enviar');
    assert.match(fs.readFileSync(env.paths.log, 'utf8'), /inscrição encerrada pelo servidor \(410\)/);
    // nova inscrição limpa
    await call(env, token, 'POST', '/api/push/subscribe', { ...fakeDevice('ENDPOINT-NOVO').subscription, v: 2 });
    assert.equal((await call(env, token, 'GET', '/api/push/status')).json.state, 'on');
    // Desligar depois de perder também limpa: vira "off" e não "lost"
    clock += 10001; // passou o intervalo do teste
    assert.equal((await call(env, token, 'POST', '/api/push/test')).status, 410); // 410 de novo
    assert.equal((await call(env, token, 'GET', '/api/push/status')).json.state, 'lost');
    assert.equal((await call(env, token, 'DELETE', '/api/push/subscribe')).status, 200);
    assert.equal((await call(env, token, 'GET', '/api/push/status')).json.state, 'off');
  } finally {
    cleanup(env);
    server.close();
  }
});

test('partida com aparelhos.json preso: não poda as inscrições, a API diz "iniciando" (não "revogado") e tudo volta quando o arquivo volta', async () => {
  const server = await fakePushServer(201);
  const env = await boot({ pushTransport: server.transport });
  let lock = null;
  let second = null;
  try {
    const { token, deviceId } = await pairDevice(env);
    const dev = fakeDevice('ENDPOINT-PRESO');
    assert.equal((await call(env, token, 'POST', '/api/push/subscribe', { ...dev.subscription, v: 2 })).status, 200);
    env.bridge.stop(); // a ponte "reinicia": mesma pasta, mesmo aparelho, mesma inscrição
    await sleep(100);

    lock = lockReads('aparelhos.json');
    const port = await freePort();
    const exec = async (_e, args) => {
      const k = args.join(' ');
      if (k === 'status --json') return { stdout: fx('status-ok.json') };
      if (k === 'serve status --json') return { stdout: fx('serve-ok.json').replace('47630', String(port)) };
      throw new Error('?');
    };
    second = await startBridge({ paths: env.paths, port, exec, exe: 'ts-falso', onExit: () => {}, tickMs: 30, tailscaleEveryMs: 60000, pushTransport: server.transport, pushRetryDelaysMs: [5] });
    await second.refreshTailscale();
    fs.writeFileSync(env.paths.heartbeat, '');
    await sleep(250); // vários ticks com a lista de aparelhos ilegível

    const onDisk = () => readJson(env.paths.push);
    assert.equal(onDisk().subs.length, 1, 'a inscrição não foi podada');
    assert.equal(onDisk().subs[0].deviceId, deviceId);
    const busy = await request(port, { url: '/api/push/status', headers: asOwner(bearer(token)) });
    assert.equal(busy.status, 503, 'não é 401: o app não deve achar que perdeu o acesso');
    assert.deepEqual(busy.json, { error: 'iniciando' });
    const pairing = await request(port, { method: 'POST', url: '/api/pair', headers: asOwner(), body: JSON.stringify({ code: 'x'.repeat(30) }) });
    assert.ok([401, 503].includes(pairing.status));
    assert.equal(realRead(env.paths.devices, 'utf8').includes(deviceId), true, 'aparelhos.json continua com o aparelho');
    assert.match(fs.readFileSync(env.paths.log, 'utf8'), /lista de aparelhos ilegível/);

    lock.locked = false; // o arquivo solta: o próximo tick lê
    await sleep(200);
    const back = await request(port, { url: '/api/push/status', headers: asOwner(bearer(token)) });
    assert.equal(back.status, 200);
    assert.deepEqual(back.json, { state: 'on', level: 2, lastOkAt: null });
    assert.equal(onDisk().subs.length, 1);
    assert.match(fs.readFileSync(env.paths.log, 'utf8'), /lista de aparelhos lida de novo/);
    assert.ok(!fs.readFileSync(env.paths.log, 'utf8').includes(token));
  } finally {
    if (lock) lock.restore();
    if (second) second.stop();
    server.close();
    fs.rmSync(env.base, { recursive: true, force: true });
  }
});

test('aparelho realmente desconectado ainda leva a inscrição junto (a poda segue funcionando com a lista confiável)', async () => {
  const server = await fakePushServer(201);
  const env = await boot({ pushTransport: server.transport });
  try {
    const { token, deviceId } = await pairDevice(env);
    await call(env, token, 'POST', '/api/push/subscribe', { ...fakeDevice('ENDPOINT-SAI').subscription, v: 2 });
    assert.equal(readJson(env.paths.push).subs.length, 1);
    fs.writeFileSync(path.join(env.paths.requests, 'f1.json'), JSON.stringify({ action: 'forget', id: deviceId }));
    await sleep(250);
    assert.equal(readJson(env.paths.push).subs.length, 0);
    assert.equal((await call(env, token, 'GET', '/api/push/status')).status, 401, 'revogado de verdade = 401');
  } finally {
    cleanup(env);
    server.close();
  }
});
