// Espelho do notch no celular (ponte): GET /api/mirror e POST /api/ui com um host falso que grava lotes como o host de verdade.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { boot, pairDevice, call, request, asOwner, sleep, cleanup } = require('./ajuda');
const { createMirror, sanitize } = require('../mirror');
const { createRelay } = require('../relay');

/** Host falso: grava um lote em espelho\<seq>.json com a época do marcador espelho.ativo (como phone-mirror.ps1) */
let hostSeq = 0;
function hostBatch(paths, msgs, { reset = false, epoch } = {}) {
  const ep = epoch ?? JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8')).epoch;
  fs.mkdirSync(paths.mirror, { recursive: true });
  hostSeq += 1;
  const name = String(hostSeq).padStart(12, '0');
  fs.writeFileSync(path.join(paths.mirror, `${name}.tmp`), JSON.stringify({ v: 1, epoch: ep, seq: hostSeq, reset, msgs }));
  fs.renameSync(path.join(paths.mirror, `${name}.tmp`), path.join(paths.mirror, `${name}.json`));
}
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const mirrorGet = (env, token, query = '') => call(env, token, 'GET', `/api/mirror${query}`);

test('espelho: segurança igual às outras rotas e desligado por padrão', async () => {
  const env = await boot({ mirrorHoldMs: 200 });
  try {
    const { token } = await pairDevice(env);
    assert.equal((await request(env.port, { url: '/api/mirror', headers: asOwner() })).status, 401, 'sem Bearer');
    assert.equal((await request(env.port, { url: '/api/mirror', headers: { Authorization: `Bearer ${token}` } })).status, 403, 'sem dono');
    const off = await mirrorGet(env, token);
    assert.equal(off.status, 200);
    assert.equal(off.json.problem, 'desligado');
    assert.deepEqual(off.json.msgs, []);
    assert.ok(!fs.existsSync(env.paths.mirrorLease), 'ajuste desligado: nada de marcador');
    const post = await call(env, token, 'POST', '/api/ui', { message: { type: 'media', id: 'a', action: 'next' } });
    assert.equal(post.status, 409);
    assert.equal(post.json.error, 'desligado');
  } finally {
    await cleanup(env);
  }
});

test('espelho: lease, época, lote do host saneado, long-poll acorda e sentinelas fora do log', async () => {
  const env = await boot({ mirrorHoldMs: 3000 });
  try {
    const { token } = await pairDevice(env);
    fs.writeFileSync(env.paths.mirrorOn, '');
    await sleep(100);
    // 1ª consulta: cria a época e o marcador; ainda sem lote do host
    const p1 = await mirrorGet(env, token, '?epoch=&since=0');
    assert.equal(p1.status, 200);
    assert.match(p1.json.epoch, /^[0-9a-f]{16}$/);
    assert.equal(p1.json.reset, true);
    assert.equal(p1.json.problem, null);
    assert.ok(fs.existsSync(env.paths.mirrorLease), 'marcador espelho.ativo criado');
    const lease = JSON.parse(fs.readFileSync(env.paths.mirrorLease, 'utf8'));
    assert.equal(lease.epoch, p1.json.epoch);
    assert.deepEqual(lease.watches, []);
    // long-poll segura e acorda quando o host grava
    const waiting = mirrorGet(env, token, `?epoch=${p1.json.epoch}&since=${p1.json.seq}`);
    await sleep(300);
    hostBatch(env.paths, [
      { type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: '2.0', caps: { avell: true } },
      { type: 'claude', sessions: [{ id: 's1', estado: 'trabalhando', projeto: 'proj', cwd: 'C:\\SEGREDO-CWD', entrada: 'SEGREDO-ENTRADA', prompt: 'SEGREDO-PROMPT ' + 'x'.repeat(800), atualizado: '2026-12-12T10:00:00Z' }], requests: [{ id: 'desk-1', alvo: 'SEGREDO-DESK' }, { id: 'r-1', alvo: 'ls' }], limit: null },
      { type: 'notifFeed', items: ['SEGREDO-NOTIF'] },
      { type: 'hotspotPassword', value: 'SEGREDO-SENHA' },
      { type: 'phone', state: { devices: [] } },
      { type: 'image', key: 'media:1', data: PNG },
      { type: 'image', key: 'app:x', data: PNG },
      { type: 'image', key: 'media:2', data: 'data:text/html;base64,AAAA' },
      { type: 'game', on: true },
    ]);
    const p2 = await waiting;
    assert.equal(p2.status, 200);
    assert.equal(p2.json.reset, false);
    const types = p2.json.msgs.map((m) => m.type);
    assert.deepEqual(types, ['capabilities', 'claude', 'image', 'game'], 'só a lista fechada, imagem boa e sem ícone de app');
    const claude = p2.json.msgs.find((m) => m.type === 'claude');
    assert.deepEqual(claude.requests.map((r) => r.id), ['r-1'], 'pedido desk- fica fora');
    assert.ok(!('cwd' in claude.sessions[0]) && !('entrada' in claude.sessions[0]));
    assert.ok(claude.sessions[0].prompt.length <= 400, 'texto cortado');
    assert.ok(!p2.text.includes('SEGREDO-CWD') && !p2.text.includes('SEGREDO-NOTIF') && !p2.text.includes('SEGREDO-SENHA') && !p2.text.includes('SEGREDO-DESK'));
    assert.ok(fs.readdirSync(env.paths.mirror).length === 0, 'a ponte apaga o lote que leu');
    // quem chega depois recebe o estado completo na ordem: capabilities, imagens, resto
    const late = await mirrorGet(env, token, '?epoch=outra&since=0');
    assert.equal(late.json.reset, true);
    assert.deepEqual(late.json.msgs.map((m) => m.type), ['capabilities', 'image', 'claude', 'game']);
    // log: só tipos, nunca conteúdo
    const log = fs.readFileSync(env.paths.log, 'utf8');
    for (const s of [token, 'SEGREDO']) assert.ok(!log.includes(s), `log vazou ${s}`);
    assert.match(log, /tipo descartado \(notifFeed\)/);
    const st = await call(env, token, 'GET', '/api/state');
    assert.equal(st.status, 200);
    // estado.json mostra quantos aparelhos olham
    await sleep(120);
    assert.equal(JSON.parse(fs.readFileSync(env.paths.state, 'utf8')).mirror.viewers, 1);
  } finally {
    await cleanup(env);
  }
});

test('espelho: lote de outra época é ignorado; ajuste desligado apaga marcador e esvazia', async () => {
  const env = await boot({ mirrorHoldMs: 150 });
  try {
    const { token } = await pairDevice(env);
    fs.writeFileSync(env.paths.mirrorOn, '');
    const p1 = await mirrorGet(env, token);
    hostBatch(env.paths, [{ type: 'game', on: true }], { epoch: 'ffffffffffffffff' });
    await sleep(200);
    const p2 = await mirrorGet(env, token, `?epoch=${p1.json.epoch}&since=${p1.json.seq}`);
    assert.deepEqual(p2.json.msgs, [], 'época velha: nada entra');
    fs.rmSync(env.paths.mirrorOn);
    await sleep(150);
    const p3 = await mirrorGet(env, token, `?epoch=${p1.json.epoch}&since=0`);
    assert.equal(p3.json.problem, 'desligado');
    assert.deepEqual(p3.json.msgs, []);
    assert.ok(!fs.existsSync(env.paths.mirrorLease));
  } finally {
    await cleanup(env);
  }
});

test('espelho: notch fechado vira problema "fechado"', async () => {
  const env = await boot({ mirrorHoldMs: 100 });
  try {
    const { token } = await pairDevice(env);
    fs.writeFileSync(env.paths.mirrorOn, '');
    fs.rmSync(env.paths.heartbeat, { force: true });
    const p = await mirrorGet(env, token);
    assert.equal(p.json.problem, 'fechado');
  } finally {
    await cleanup(env);
  }
});

test('POST /api/ui: só media e notchConfig, validado, 409 sem ajuste ou com notch fechado, 429 e arquivo para o host', async () => {
  const env = await boot();
  try {
    const { token } = await pairDevice(env);
    fs.writeFileSync(env.paths.mirrorOn, '');
    const ok = await call(env, token, 'POST', '/api/ui', { message: { type: 'media', id: 'spotify|1', action: 'next', extra: 'SEGREDO' } });
    assert.equal(ok.status, 202);
    const files = fs.readdirSync(env.paths.interface);
    assert.equal(files.length, 1);
    const written = JSON.parse(fs.readFileSync(path.join(env.paths.interface, files[0]), 'utf8'));
    assert.equal(written.v, 1);
    assert.deepEqual(written.message, { type: 'media', id: 'spotify|1', action: 'next' }, 'só os campos validados');
    assert.equal(written.confirm, false);
    assert.equal((await call(env, token, 'POST', '/api/ui', { message: { type: 'notchConfig' } })).status, 202);
    // recusas
    const bad = async (body) => (await call(env, token, 'POST', '/api/ui', body)).json.error;
    assert.equal(await bad({ message: { type: 'permission', id: 'x', decision: 'permitir' } }), 'tipo');
    assert.equal(await bad({ message: { type: 'bounds' } }), 'tipo');
    assert.equal(await bad({ message: { type: 'launch', target: 'lock' } }), 'tipo');
    assert.equal(await bad({ message: { type: 'media', id: 'x y', action: 'next' } }), 'campo');
    assert.equal(await bad({ message: { type: 'media', id: 'a', action: 'explodir' } }), 'campo');
    assert.equal(await bad({ message: { type: 'media', id: 'a', action: 'next' }, confirm: 'sim' }), 'confirmacao');
    assert.equal(await bad('lixo'), 'tipo');
    // corpo grande
    assert.equal((await request(env.port, { method: 'POST', url: '/api/ui', headers: asOwner({ Authorization: `Bearer ${token}` }), body: JSON.stringify({ message: { type: 'media', id: 'a'.repeat(5000), action: 'next' } }) })).status, 413);
    // notch fechado
    fs.rmSync(env.paths.heartbeat);
    assert.equal(await bad({ message: { type: 'media', id: 'a', action: 'next' } }), 'fechado');
    fs.writeFileSync(env.paths.heartbeat, '');
    // ajuste desligado
    fs.rmSync(env.paths.mirrorOn);
    assert.equal(await bad({ message: { type: 'media', id: 'a', action: 'next' } }), 'desligado');
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.ok(!log.includes('SEGREDO') && !log.includes('spotify'));
  } finally {
    await cleanup(env);
  }
});

test('relay: 30 pedidos em 10 s por aparelho, o 31º dá 429', () => {
  const base = fs.mkdtempSync(path.join(require('os').tmpdir(), 'relay-'));
  const paths = { interface: path.join(base, 'interface'), mirrorOn: path.join(base, 'on'), gameFlag: path.join(base, 'jogo') };
  fs.writeFileSync(paths.mirrorOn, '');
  let t = 1000;
  const relay = createRelay({ paths, now: () => t, alive: () => true });
  for (let i = 0; i < 30; i++) assert.equal(relay.send('d1', { message: { type: 'notchConfig' } }).status, 202);
  assert.equal(relay.send('d1', { message: { type: 'notchConfig' } }).status, 429);
  assert.equal(relay.send('d2', { message: { type: 'notchConfig' } }).status, 202, 'outro aparelho não é afetado');
  t += 10001;
  assert.equal(relay.send('d1', { message: { type: 'notchConfig' } }).status, 202);
  fs.rmSync(base, { recursive: true, force: true });
});

test('mirror: sanitize corta, tira chaves e só deixa passar a lista; notchConfig só com as chaves do celular', () => {
  assert.equal(sanitize({ type: 'dock', apps: [] }), null);
  assert.equal(sanitize({ type: 'image', key: 'a b', data: PNG }), null);
  assert.equal(sanitize({ type: 'image', key: 'k', data: 'data:image/png;base64,' + 'A'.repeat(400 * 1024) }), null, 'imagem grande');
  const cfg = sanitize({ type: 'notchConfig', size: 'm', phone: { enabled: true }, api: { enabled: true }, dock: { x: 1 }, winKey: { on: true }, neko: { enabled: true }, modules: { claude: true } });
  assert.deepEqual(Object.keys(cfg).sort(), ['modules', 'neko', 'size', 'type']);
  const huge = sanitize({ type: 'media', sessions: Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, title: 'T'.repeat(1000) })) });
  assert.equal(huge.sessions.length, 10);
  assert.equal(huge.sessions[0].title.length, 200);
  assert.deepEqual(sanitize({ type: 'game', on: 'sim' }), { type: 'game', on: false });
});

test('mirror: aparelho que some por 30 s apaga o marcador e a época recomeça', async () => {
  const base = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mirror-'));
  const paths = { dir: base, mirrorOn: path.join(base, 'on'), mirrorLease: path.join(base, 'ativo'), mirror: path.join(base, 'espelho'), heartbeat: path.join(base, 'vivo') };
  fs.writeFileSync(paths.mirrorOn, '');
  let t = 1_000_000;
  const mirror = createMirror({ paths, now: () => t, alive: () => true, holdMs: 10 });
  const first = await mirror.poll('d1', {});
  assert.ok(fs.existsSync(paths.mirrorLease));
  t += 12000;
  mirror.tick();
  assert.ok(fs.existsSync(paths.mirrorLease), '12 s: ainda vale');
  t += 20000;
  mirror.tick();
  assert.ok(!fs.existsSync(paths.mirrorLease), '30 s sem consulta: apagado');
  const second = await mirror.poll('d1', { epoch: first.epoch, since: first.seq });
  assert.notEqual(second.epoch, first.epoch, 'época nova');
  assert.equal(second.reset, true);
  fs.rmSync(base, { recursive: true, force: true });
});
