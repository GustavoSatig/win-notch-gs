// Celular › Aviso some quando já foi respondido (parte 6): o push { t: 'clear', r } só sai quando TODAS as condições valem, e o acerto da parte 1
// (aparelhos.json / push.json com conteúdo inválido igual por 60 s vão para .ilegivel e a lista recomeça vazia). Tudo em pasta temporária e com
// servidor de push falso: nunca o LOCALAPPDATA de verdade, nunca um push de verdade.
// Rodar: node --test notch2/phone/testes/avisos-some.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const claude = require('../claude');
const push = require('../push');
const { createAuth } = require('../auth');
const { createNotice } = require('../notice');
const { phonePaths } = require('../paths');
const { startBridge } = require('../server');
const { boot, call, cleanup, fakeDevice, fakePushServer, freePort, fx, pairDevice, sleep, writeRequest } = require('./ajuda');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'celular-some-'));
const ID_A = 'a'.repeat(16);
const realRead = fs.readFileSync;

// ---------- o aviso "respondido" (unidade: avisador + memória do aviso, com envio falso) ----------

/**
 * Monta o avisador de pedidos com a memória de avisos de verdade (notice.js) e um envio falso. `devices`: aparelho -> nível do service worker.
 * `delivered`: a quem o servidor de push "aceita" o aviso do pedido.
 */
function rig({ devices = { d1: 3 }, alive = true, withNotice = true } = {}) {
  const base = tmp();
  const dist = path.join(base, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist });
  fs.mkdirSync(paths.claudeRequests, { recursive: true });
  const state = { clock: Date.now(), alive, delivered: Object.keys(devices), sent: [], broadcasts: [], log: [] };
  const subs = () => Object.entries(devices).map(([deviceId, v]) => ({ deviceId, endpoint: 'https://fcm.googleapis.com/fcm/send/' + deviceId, v }));
  const pusher = {
    broadcast: async (payload, opts) => {
      state.broadcasts.push({ payload, opts });
      for (const id of state.delivered) opts.onDelivered(id);
      return state.delivered.length;
    },
    send: async (sub, payload, opts) => {
      state.sent.push({ to: sub.deviceId, payload, opts });
      return { ok: true };
    },
  };
  const notice = withNotice
    ? createNotice({ paths, now: () => state.clock, listPending: () => claude.listRequests(paths, { now: () => state.clock, alive: true, gameMode: false }), limitMs: (view) => claude.answerableLimitMs(view.kind) })
    : null;
  const notifier = claude.createClaudeNotifier({ paths, pusher, store: { list: subs }, isAlive: () => state.alive, isGameMode: () => false, now: () => state.clock, log: (m) => state.log.push(m), notice });
  const tick = async () => {
    notice?.tick();
    notifier.tick();
    await notifier.idle();
  };
  const open = (id, extra = {}) => writeRequest(paths, id, { criado: new Date(state.clock - 30e3).toISOString(), ...extra });
  const close = (id) => fs.rmSync(path.join(paths.claudeRequests, id + '.json'));
  const cleared = () => state.sent.filter((s) => s.payload.t === 'clear');
  return { base, paths, state, notice, notifier, tick, open, close, cleared };
}

test('clear: pedido respondido no PC, aparelho de nível 3 que recebeu o aviso e não consultou a ponte = recebe { t: "clear", r }, ttl 120, normal, sem repetir', async () => {
  const r = rig();
  try {
    r.open('perm-1');
    await r.tick();
    assert.equal(r.state.broadcasts.length, 1, 'o aviso do pedido saiu');
    r.state.clock += 8000;
    r.close('perm-1'); // respondido no notch (o hook apaga o arquivo)
    await r.tick();
    assert.equal(r.cleared().length, 1);
    const sent = r.cleared()[0];
    assert.equal(sent.to, 'd1');
    assert.deepEqual(sent.payload, { t: 'clear', r: 'perm-1' }, 'só o id opaco do pedido');
    assert.deepEqual(sent.opts, { ttl: 120, urgency: 'normal', retry: false });
    // não repete
    await r.tick();
    r.state.clock += 5000;
    await r.tick();
    assert.equal(r.cleared().length, 1);
    assert.ok(r.state.log.includes('push de "respondido" enviado'));
    assert.ok(!r.state.log.join('\n').includes('perm-1'), 'o log não leva id');
  } finally {
    fs.rmSync(r.base, { recursive: true, force: true });
  }
});

test('clear: nível 2 (ou sem nível) nunca recebe; sem o aviso aceito pelo servidor de push também não', async () => {
  for (const level of [1, 2]) {
    const r = rig({ devices: { d1: level } });
    try {
      r.open('perm-1');
      await r.tick();
      r.state.clock += 5000;
      r.close('perm-1');
      await r.tick();
      assert.equal(r.cleared().length, 0, 'nível ' + level);
    } finally {
      fs.rmSync(r.base, { recursive: true, force: true });
    }
  }
  const r = rig();
  try {
    r.state.delivered = []; // o servidor de push recusou o aviso do pedido
    r.open('perm-1');
    await r.tick();
    r.state.clock += 5000;
    r.close('perm-1');
    await r.tick();
    assert.equal(r.cleared().length, 0);
  } finally {
    fs.rmSync(r.base, { recursive: true, force: true });
  }
});

test('clear: quem respondeu pelo celular não recebe; o outro aparelho recebe', async () => {
  const r = rig({ devices: { d1: 3, d2: 3 } });
  try {
    r.open('perm-1');
    await r.tick();
    r.state.clock += 6000;
    r.notice.markAnswered('perm-1', 'd1'); // POST /api/claude/answer do aparelho d1 deu certo
    r.close('perm-1');
    await r.tick();
    assert.deepEqual(r.cleared().map((s) => s.to), ['d2']);
  } finally {
    fs.rmSync(r.base, { recursive: true, force: true });
  }
});

test('clear: aparelho que consultou a ponte depois do push não recebe (o app aberto fecha o aviso sozinho); consulta de antes do push não conta', async () => {
  const r = rig({ devices: { d1: 3, d2: 3 } });
  try {
    r.notice.deviceSeen('d2'); // antes do push
    r.state.clock += 1000;
    r.open('perm-1');
    await r.tick();
    r.state.clock += 4000;
    r.notice.deviceSeen('d1'); // depois do push: o app está aberto
    r.state.clock += 1000;
    r.close('perm-1');
    await r.tick();
    assert.deepEqual(r.cleared().map((s) => s.to), ['d2']);
  } finally {
    fs.rmSync(r.base, { recursive: true, force: true });
  }
});

test('clear: com outro pedido aberto espera; sai quando nada mais está aberto, uma vez só, para o aviso mais novo', async () => {
  const r = rig();
  try {
    r.open('perm-1');
    await r.tick();
    r.state.clock += 3000;
    r.open('perm-2', { criado: new Date(r.state.clock - 30e3).toISOString() });
    await r.tick(); // segundo aviso (n = 2)
    assert.equal(r.state.broadcasts.length, 2);
    r.state.clock += 3000;
    r.close('perm-1');
    await r.tick();
    assert.equal(r.cleared().length, 0, 'ainda há um pedido aberto');
    r.state.clock += 3000;
    r.close('perm-2');
    await r.tick();
    assert.equal(r.cleared().length, 1);
    assert.equal(r.cleared()[0].payload.r, 'perm-2', 'o aviso que está na bandeja é o do último push (r = o pedido mais recente)');
    // até uma pergunta da fila (que não tem push) mantém o "respondido" esperando
    r.open('perm-3');
    r.state.clock += 100;
    await r.tick();
    r.open('fila-1', { tipo: 'fila', criado: new Date(r.state.clock).toISOString() });
    r.close('perm-3');
    await r.tick();
    assert.equal(r.cleared().length, 1);
  } finally {
    fs.rmSync(r.base, { recursive: true, force: true });
  }
});

test('clear: pedido que passou do prazo do hook (ninguém respondeu), notch fechado e avisador sem a memória de avisos = não manda (na dúvida, não manda)', async () => {
  // passou do prazo: o hook desistiu
  let r = rig();
  try {
    r.open('perm-1');
    await r.tick();
    r.state.clock += 5 * 60e3 - 10e3; // 4 min 50 s depois do pedido nascer... + os 30 s de antes = 5 min 20 s: dentro da folga do hook
    r.close('perm-1');
    await r.tick();
    assert.equal(r.cleared().length, 0, 'saiu perto do prazo do hook: pode ter sido o hook desistindo');
  } finally {
    fs.rmSync(r.base, { recursive: true, force: true });
  }
  // saiu bem antes do prazo, mas com o notch fechado
  r = rig();
  try {
    r.open('perm-1');
    await r.tick();
    r.state.clock += 4000;
    r.state.alive = false;
    r.close('perm-1');
    await r.tick();
    assert.equal(r.cleared().length, 0);
  } finally {
    fs.rmSync(r.base, { recursive: true, force: true });
  }
  // sem a memória de avisos (notice) o avisador não tem como saber como o pedido saiu
  r = rig({ withNotice: false });
  try {
    r.open('perm-1');
    await r.tick();
    r.state.clock += 4000;
    r.close('perm-1');
    await r.tick();
    assert.equal(r.cleared().length, 0);
  } finally {
    fs.rmSync(r.base, { recursive: true, force: true });
  }
});

// ---------- ponte inteira, com servidor de push falso ----------

async function waitFor(check, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = check();
    if (value) return value;
    await sleep(30);
  }
  return check();
}

test('ponte inteira: o aviso do pedido chega aos dois aparelhos; ao responder no PC só quem não consultou a ponte (e é de nível 3) recebe o "respondido"; o texto do aviso e o push não contam como consulta', async () => {
  const server = await fakePushServer(201);
  const env = await boot({ pushTransport: server.transport });
  try {
    const devices = [];
    for (const [name, tail, level] of [['A', 'ENDPOINT-A', 3], ['B', 'ENDPOINT-B', 3], ['C', 'ENDPOINT-C', 2]]) {
      const { token, deviceId } = await pairDevice(env, name);
      const dev = fakeDevice(tail);
      assert.equal((await call(env, token, 'POST', '/api/push/subscribe', { ...dev.subscription, v: level })).status, 200);
      devices.push({ token, deviceId, dev, tail });
    }
    const [a, b] = devices;
    writeRequest(env.paths, 'perm-9-abc', { criado: new Date().toISOString() });
    const claudePushes = () => server.received.filter((x) => JSON.parse(devices.find((d) => x.url.endsWith(d.tail)).dev.decrypt(x.body).text).t === 'claude');
    assert.equal(await waitFor(() => claudePushes().length === 3), true, 'os três aparelhos receberam o aviso do pedido');
    // A abre o app (resumo/estado): consultou a ponte depois do push. B só busca o texto do aviso e o estado do push, como o service worker faz sozinho
    assert.equal((await call(env, a.token, 'GET', '/api/state')).status, 200);
    assert.equal((await call(env, b.token, 'GET', '/api/notice?r=perm-9-abc')).status, 200);
    assert.equal((await call(env, b.token, 'GET', '/api/push/status')).status, 200);
    // respondido no PC: o hook apaga o arquivo
    fs.rmSync(path.join(env.paths.claudeRequests, 'perm-9-abc.json'));
    const clears = () => server.received.filter((x) => JSON.parse(devices.find((d) => x.url.endsWith(d.tail)).dev.decrypt(x.body).text).t === 'clear');
    assert.equal(await waitFor(() => clears().length >= 1), true);
    await sleep(300);
    assert.equal(clears().length, 1, 'só um aparelho');
    assert.match(clears()[0].url, /ENDPOINT-B$/, 'A consultou a ponte, C é nível 2: sobra o B');
    const payload = JSON.parse(b.dev.decrypt(clears()[0].body).text);
    assert.deepEqual(payload, { t: 'clear', r: 'perm-9-abc' });
    assert.equal(clears()[0].headers.ttl, '120');
    assert.equal(clears()[0].headers.urgency, 'normal');
    // log: só o evento
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.match(log, /push de "respondido" enviado/);
    for (const secret of ['ENDPOINT', 'perm-9-abc', a.token, b.token, a.deviceId, b.deviceId, 'fcm.googleapis']) assert.ok(!log.includes(secret), 'o log vazou ' + secret);
  } finally {
    cleanup(env);
    server.close();
  }
});

// ---------- acerto da parte 1: conteúdo inválido igual por 60 s ----------

const readError = (endsWith) => {
  const state = { locked: true };
  fs.readFileSync = function (file, ...rest) {
    if (state.locked && String(file).endsWith(endsWith)) throw Object.assign(new Error('resource busy or locked'), { code: 'EBUSY' });
    return realRead.call(this, file, ...rest);
  };
  state.restore = () => {
    fs.readFileSync = realRead;
  };
  return state;
};

test('aparelhos.json: conteúdo inválido igual por 60 s vai para .ilegivel e a lista recomeça vazia; antes disso nada é gravado; erro de leitura só espera', () => {
  const dir = tmp();
  const file = path.join(dir, 'aparelhos.json');
  const broken = '{"devices": [ {"id": "SEGREDO-NO-ARQUIVO", ';
  fs.writeFileSync(file, broken);
  let clock = 1_000_000;
  const log = [];
  try {
    const auth = createAuth({ file, now: () => clock, log: (m) => log.push(m) });
    assert.equal(auth.ready(), false);
    clock += 59_000;
    assert.equal(auth.ready(), false, '59 s: ainda esperando');
    assert.equal(realRead(file, 'utf8'), broken, 'o arquivo não foi tocado');
    assert.equal(fs.existsSync(file + '.ilegivel'), false);
    // o conteúdo muda: a contagem recomeça
    const other = '{"devices": 7';
    fs.writeFileSync(file, other);
    assert.equal(auth.ready(), false);
    clock += 59_000;
    assert.equal(auth.ready(), false);
    // arquivo preso (erro de leitura) nunca copia, por mais que passe tempo
    const lock = readError('aparelhos.json');
    try {
      clock += 300_000;
      assert.equal(auth.ready(), false);
      assert.equal(fs.existsSync(file + '.ilegivel'), false);
    } finally {
      lock.restore();
    }
    // o mesmo conteúdo volta a abrir; a contagem do 2º conteúdo segue (começou há mais de 60 s)
    assert.equal(auth.ready(), true, 'passou de 60 s com o mesmo conteúdo inválido');
    assert.equal(realRead(file + '.ilegivel', 'utf8'), other, 'a cópia é o conteúdo inválido');
    assert.deepEqual(JSON.parse(realRead(file, 'utf8')), { v: 1, devices: [] });
    assert.deepEqual(auth.list(), []);
    assert.deepEqual(log, ['lista de aparelhos ilegível por 60 s: guardei uma cópia em .ilegivel e recomecei vazia']);
    assert.ok(!log.join('').includes('SEGREDO'), 'o log não leva o conteúdo');
    // e a lista nova funciona (pareia e grava)
    const { sha256, newCode } = require('../auth');
    const code = newCode();
    auth.startPairing(sha256(code), clock + 60_000);
    assert.equal(auth.pair(code, 'Celular').ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('aparelhos.json válido volta a contar do zero; formato que não é o nosso (devices fora de lista) também vai para .ilegivel', () => {
  const dir = tmp();
  const file = path.join(dir, 'aparelhos.json');
  let clock = 5_000_000;
  try {
    fs.writeFileSync(file, '{"devices": "nao-e-lista"}');
    const auth = createAuth({ file, now: () => clock, unreadableWaitMs: 10_000 });
    assert.equal(auth.ready(), false);
    clock += 9_000;
    assert.equal(auth.ready(), false);
    clock += 2_000;
    assert.equal(auth.ready(), true);
    assert.equal(realRead(file + '.ilegivel', 'utf8'), '{"devices": "nao-e-lista"}');
    // arquivo bom na partida: nunca vai para .ilegivel
    const good = path.join(dir, 'bom.json');
    fs.writeFileSync(good, '{"v":1,"devices":[]}');
    const ok = createAuth({ file: good, now: () => clock });
    assert.equal(ok.ready(), true);
    assert.equal(fs.existsSync(good + '.ilegivel'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('push.json: o mesmo acerto (JSON quebrado por 60 s = .ilegivel e lista vazia; arquivo preso só espera; sem log do conteúdo)', () => {
  const dir = tmp();
  const file = path.join(dir, 'push.json');
  fs.writeFileSync(file, '{"v":1,"subs":[{"endpoint":"SEGREDO-ENDPOINT"');
  let clock = 9_000_000;
  const log = [];
  try {
    const store = push.createPushStore({ file, now: () => clock, log: (m) => log.push(m) });
    assert.equal(store.ready(), false);
    assert.equal(store.set(ID_A, push.parseSubscription(fakeDevice('x').subscription), 3), false, 'não grava por cima enquanto espera');
    clock += 61_000;
    const lock = readError('push.json');
    try {
      assert.equal(store.ready(), false, 'arquivo preso: espera, não copia');
      assert.equal(fs.existsSync(file + '.ilegivel'), false);
    } finally {
      lock.restore();
    }
    assert.equal(store.ready(), true);
    assert.equal(realRead(file + '.ilegivel', 'utf8'), '{"v":1,"subs":[{"endpoint":"SEGREDO-ENDPOINT"');
    assert.deepEqual(JSON.parse(realRead(file, 'utf8')), { v: 1, subs: [], lost: [] });
    assert.deepEqual(store.list(), []);
    assert.deepEqual(log, ['lista de inscrições ilegível por 60 s: guardei uma cópia em .ilegivel e recomecei vazia']);
    assert.equal(store.set(ID_A, push.parseSubscription(fakeDevice('y').subscription), 3), true, 'a lista nova grava');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ponte inteira: aparelhos.json e push.json quebrados na partida = "iniciando" e, passado o prazo, recomeçam vazios (aparelho antigo vira 401), com a cópia em .ilegivel e log sem conteúdo', async () => {
  const base = tmp();
  const dist = path.join(base, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>pwa</title>');
  const paths = phonePaths({ env: { NOTCH_DATA_DIR: base }, dist });
  fs.mkdirSync(paths.claude, { recursive: true });
  fs.writeFileSync(paths.heartbeat, '');
  fs.mkdirSync(path.dirname(paths.devices), { recursive: true });
  fs.writeFileSync(paths.devices, '{"devices": [ "SEGREDO-APARELHOS"');
  fs.writeFileSync(paths.push, '{"subs": [ "SEGREDO-PUSH"');
  const port = await freePort();
  const exec = async (_e, args) => {
    const k = args.join(' ');
    if (k === 'status --json') return { stdout: fx('status-ok.json') };
    if (k === 'serve status --json') return { stdout: fx('serve-ok.json').replace('47630', String(port)) };
    throw new Error('?');
  };
  const bridge = await startBridge({ paths, port, exec, exe: 'ts-falso', onExit: () => {}, tickMs: 40, tailscaleEveryMs: 60000, mirrorFirstWaitMs: 0, unreadableWaitMs: 500 });
  await bridge.refreshTailscale();
  const env = { base, paths, port, bridge };
  try {
    const token = 'x'.repeat(43);
    const early = await call(env, token, 'GET', '/api/state');
    assert.equal(early.status, 503, 'lista de aparelhos ilegível: iniciando, não "revogado"');
    assert.deepEqual(early.json, { error: 'iniciando' });
    assert.equal(fs.existsSync(paths.devices + '.ilegivel'), false);
    await sleep(1000);
    const after = await call(env, token, 'GET', '/api/state');
    assert.equal(after.status, 401, 'lista nova e vazia: o token antigo não vale mais');
    assert.equal(realRead(paths.devices + '.ilegivel', 'utf8'), '{"devices": [ "SEGREDO-APARELHOS"');
    assert.equal(realRead(paths.push + '.ilegivel', 'utf8'), '{"subs": [ "SEGREDO-PUSH"');
    assert.deepEqual(JSON.parse(realRead(paths.devices, 'utf8')), { v: 1, devices: [] });
    assert.deepEqual(JSON.parse(realRead(paths.push, 'utf8')), { v: 1, subs: [], lost: [] });
    const log = realRead(paths.log, 'utf8');
    assert.match(log, /lista de aparelhos ilegível por 60 s/);
    assert.match(log, /lista de inscrições ilegível por 60 s/);
    assert.ok(!log.includes('SEGREDO'), 'o log não leva o conteúdo');
    // e dá para parear de novo
    const { token: fresh } = await pairDevice(env, 'Xiaomi');
    assert.equal((await call(env, fresh, 'GET', '/api/state')).status, 200);
  } finally {
    cleanup(env);
  }
});
