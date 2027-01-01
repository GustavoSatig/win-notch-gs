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

test('POST /api/ui: lista fechada, validado, 409 sem ajuste ou com notch fechado, 429 e arquivo para o host', async () => {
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
    assert.equal(await bad({ message: { type: 'launch', target: 'taskmgr' } }), 'campo', 'atalho que abre janela no PC não sai do celular');
    assert.equal(await bad({ message: { type: 'maintenance', action: 'openData' } }), 'tipo');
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

test('mirror: os pacotes do tipo do note vão ao celular (só leitura), como booleanos', () => {
  assert.deepEqual(sanitize({ type: 'notchConfig', packs: { games: false, work: true } }).packs, { games: false, work: true });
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
  const mirror = createMirror({ paths, now: () => t, alive: () => true, holdMs: 10, firstWaitMs: 0 });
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

test('mirror: sanitize da aba Note — controles sem teclado, som sem ícone de app, impressora sem caminho nem modelo, listas com teto', () => {
  const controls = sanitize({ type: 'controls', brightness: 40, volume: 20, wifi: { on: true, name: 'N'.repeat(100) }, keyboard: { current: 'ABNT', layouts: [{ id: 'x' }] } });
  assert.equal(controls.keyboard, null, 'layouts do teclado ficam no PC');
  assert.equal(controls.wifi.name.length, 40);
  assert.equal(controls.volume, 20);
  const audio = sanitize({
    type: 'audio',
    outputs: [{ id: 'render:a', name: 'Alto-falante' }],
    inputs: [],
    mic: { level: 3 },
    apps: [
      { pid: 1, name: 'Spotify', icon: 'app:C:\\Users\\x\\spotify.exe' },
      { pid: 2, name: 'Chrome', icon: 'chrome' },
      { pid: 3, name: 'Sem ícone' },
      ...Array.from({ length: 60 }, (_, i) => ({ pid: 100 + i, name: `app${i}`, icon: null })),
    ],
  });
  assert.equal(audio.apps.length, 40);
  assert.equal(audio.apps[0].icon, null, 'ícone `app:` (caminho do exe) não sai do PC');
  assert.equal(audio.apps[1].icon, 'chrome');
  assert.equal(audio.apps[2].icon, null);
  const printer = sanitize({ type: 'printer', status: 'unconfigured', name: 'Ender', hasKey: true, configPath: 'C:\\Users\\x\\AppData\\octoprint.json', template: '{ "apiKey": "COLE-AQUI" }', tool: { actual: 20, target: 0 } });
  assert.equal(printer.configPath, '');
  assert.equal(printer.template, null);
  assert.equal(printer.hasKey, true);
  assert.equal(printer.tool.actual, 20);
  const docker = sanitize({
    type: 'docker',
    installed: true,
    running: true,
    containers: Array.from({ length: 150 }, (_, i) => ({ id: `abcdef${String(i).padStart(6, '0')}`, name: `c${i}` })),
    images: [],
    busy: ['abcdef000001', 42, 'x'.repeat(200)],
    segredo: 'SEGREDO',
  });
  assert.equal(docker.containers.length, 100);
  assert.deepEqual(docker.busy.map((id) => id.length), [12, 64]);
  assert.ok(!('segredo' in docker), 'só os campos conhecidos');
  assert.equal(sanitize({ type: 'battery', devices: Array.from({ length: 30 }, (_, i) => ({ id: `b${i}`, level: 50 })) }).devices.length, 20);
  assert.deepEqual(sanitize({ type: 'dockerInstalled', installed: 'sim' }), { type: 'dockerInstalled', installed: false });
  assert.equal(sanitize({ type: 'bluetooth', radio: null, devices: 'x' }).radio.on, false);
  // o que não está na lista continua fora
  assert.equal(sanitize({ type: 'audioPeaks', peaks: [1] }), null);
  assert.equal(sanitize({ type: 'quick', airplane: false }), null);
});

/** Ponte de verdade com o espelho ligado e um aparelho já consultando */
async function withMirror(fn) {
  const env = await boot({ mirrorHoldMs: 100 });
  try {
    const { token } = await pairDevice(env);
    fs.writeFileSync(env.paths.mirrorOn, '');
    await mirrorGet(env, token);
    const post = (message, confirm) => call(env, token, 'POST', '/api/ui', confirm === undefined ? { message } : { message, confirm });
    const written = () => (fs.existsSync(env.paths.interface) ? fs.readdirSync(env.paths.interface).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(env.paths.interface, f), 'utf8'))) : []);
    await fn({ env, token, post, written });
  } finally {
    await cleanup(env);
  }
}

test('POST /api/ui: controles da aba Note saem limpos; Wi-Fi só liga; atalho só bloqueia; campo inválido = 400', async () => {
  await withMirror(async ({ post, written }) => {
    assert.equal((await post({ type: 'volume', value: 41.6, extra: 'SEGREDO' })).status, 202);
    assert.equal((await post({ type: 'brightness', value: 250 })).status, 202);
    assert.equal((await post({ type: 'radio', kind: 'wifi', on: true })).status, 202);
    assert.equal((await post({ type: 'radio', kind: 'bluetooth', on: false })).status, 202);
    assert.equal((await post({ type: 'launch', target: 'lock' })).status, 202);
    assert.equal((await post({ type: 'audioApp', pid: 4242, volume: 30 })).status, 202);
    assert.equal((await post({ type: 'dockerAction', id: 'abcdef012345', action: 'restart' })).status, 202);
    const messages = written().map((w) => w.message);
    assert.deepEqual(messages.find((m) => m.type === 'volume'), { type: 'volume', value: 42 }, 'só os campos validados');
    assert.equal(messages.find((m) => m.type === 'brightness').value, 100);
    assert.deepEqual(messages.find((m) => m.type === 'audioApp'), { type: 'audioApp', pid: 4242, volume: 30 });
    // recusas
    const bad = async (message) => (await post(message)).json.error;
    assert.equal(await bad({ type: 'radio', kind: 'wifi', on: false }), 'campo', 'desligar o Wi-Fi cortaria o caminho de volta');
    assert.equal(await bad({ type: 'radio', kind: 'airplane', on: true }), 'campo');
    assert.equal(await bad({ type: 'volume', value: 'alto' }), 'campo');
    assert.equal(await bad({ type: 'avell', mode: 'Qualquer' }), 'campo');
    assert.equal(await bad({ type: 'audioApp', pid: -1, volume: 3 }), 'campo');
    assert.equal(await bad({ type: 'audioApp', pid: 5 }), 'campo', 'sem volume nem mudo');
    assert.equal(await bad({ type: 'btLink', id: 'qualquer', on: true }), 'campo');
    assert.equal(await bad({ type: 'dockerAction', id: 'abc', action: 'restart' }), 'campo');
    assert.equal(await bad({ type: 'dockerAction', id: 'abcdef012345', action: 'rm' }), 'campo');
    assert.equal(await bad({ type: 'dockerProject', project: '../x', action: 'stop' }), 'campo');
    assert.equal(await bad({ type: 'printerAction', action: 'copyTemplate' }), 'campo');
    assert.equal(await bad({ type: 'keyboard' }), 'tipo');
    assert.equal(await bad({ type: 'kbLayout', id: 'x' }), 'tipo');
  });
});

test('POST /api/ui: ligar o Modo Jogo e esfriar a impressora exigem confirm no pedido', async () => {
  await withMirror(async ({ post, written }) => {
    assert.equal((await post({ type: 'gameMode', on: true })).json.error, 'confirmacao');
    assert.equal((await post({ type: 'gameMode', on: true }, false)).json.error, 'confirmacao');
    assert.equal((await post({ type: 'printerAction', action: 'cool' })).json.error, 'confirmacao');
    assert.equal(written().length, 0, 'nada gravado sem a confirmação');
    assert.equal((await post({ type: 'gameMode', on: true }, true)).status, 202);
    assert.equal((await post({ type: 'printerAction', action: 'cool' }, true)).status, 202);
    assert.equal((await post({ type: 'gameMode', on: false })).status, 202, 'desligar não pede');
    assert.equal((await post({ type: 'printerAction', action: 'refresh' })).status, 202);
    const files = written();
    const game = files.find((w) => w.message.type === 'gameMode' && w.message.on === true);
    assert.equal(game.confirm, true);
    assert.equal(files.find((w) => w.message.type === 'printerAction' && w.message.action === 'cool').message.confirm, true);
    assert.equal(files.find((w) => w.message.type === 'gameMode' && w.message.on === false).confirm, false);
  });
});

test('POST /api/ui: no Modo Jogo só passa o leve (mídia, volume, mudo, desligar o jogo); o resto dá 409 jogo', async () => {
  await withMirror(async ({ env, post }) => {
    fs.writeFileSync(env.paths.gameFlag, '');
    for (const message of [{ type: 'volume', value: 10 }, { type: 'mute', on: true }, { type: 'micMute', on: true }, { type: 'gameMode', on: false }, { type: 'media', id: 'a', action: 'next' }, { type: 'notchConfig' }]) {
      assert.equal((await post(message)).status, 202, message.type);
    }
    for (const message of [{ type: 'brightness', value: 10 }, { type: 'radio', kind: 'bluetooth', on: true }, { type: 'avell', mode: 'Turbo' }, { type: 'powerMode', mode: 'balanced' }, { type: 'launch', target: 'lock' }, { type: 'audioDefault', id: 'render:x' }, { type: 'dockerCheck' }, { type: 'battery' }]) {
      const r = await post(message);
      assert.equal(r.status, 409, message.type);
      assert.equal(r.json.error, 'jogo', message.type);
    }
    assert.equal((await post({ type: 'printerAction', action: 'cool' }, true)).status, 409);
  });
});

test('mirror: sanitize da fila — só { id, text, session }, 50 itens, texto cortado em 1000, id e sessão ruins caem', () => {
  assert.deepEqual(sanitize({ type: 'queue', items: {} }), { type: 'queue', items: [] }, '{} do PowerShell vira lista vazia');
  assert.deepEqual(sanitize({ type: 'queue' }), { type: 'queue', items: [] });
  const out = sanitize({
    type: 'queue',
    items: [
      { id: 'a1b2c3d4e5f6', text: 'linha 1\nlinha 2', session: 'sessao-1', criado: '2026-12-17T10:00:00', texto: 'SEGREDO-FILA', extra: 'SEGREDO-FILA' },
      { id: 'b1', text: 'z'.repeat(5000), session: 'a/b' },
      { id: 'c1', text: 'sem sessão' },
      { id: 'a b', text: 'id com espaço' },
      { id: '', text: 'id vazio' },
      { id: 'd1', text: 7 },
      { id: 'e1', text: 'sessão longa', session: 's'.repeat(65) },
      { id: 'f1', text: 'controle\u0007aqui' },
      null,
      'texto solto',
    ],
  });
  assert.deepEqual(out.items.map((i) => i.id), ['a1b2c3d4e5f6', 'b1', 'c1', 'e1', 'f1']);
  assert.deepEqual(Object.keys(out.items[0]), ['id', 'text', 'session']);
  assert.equal(out.items[0].text, 'linha 1\nlinha 2', 'a quebra de linha fica');
  assert.equal(out.items[0].session, 'sessao-1');
  assert.equal(out.items[1].text.length, 1000);
  assert.equal(out.items[1].session, '', 'sessão fora do formato vira vazia');
  assert.equal(out.items[2].session, '');
  assert.equal(out.items[3].session, '');
  assert.equal(out.items[4].text, 'controle aqui', 'controle vira espaço');
  assert.ok(!JSON.stringify(out).includes('SEGREDO-FILA'), 'campos fora dos três não passam');
  const many = sanitize({ type: 'queue', items: Array.from({ length: 80 }, (_, i) => ({ id: `i${i}`, text: 'x', session: '' })) });
  assert.equal(many.items.length, 50);
});

test('espelho: a fila do host chega saneada pelo long-poll e o pior caso cabe no lote', async () => {
  const env = await boot({ mirrorHoldMs: 100 });
  try {
    const { token } = await pairDevice(env);
    fs.writeFileSync(env.paths.mirrorOn, '');
    const p1 = await mirrorGet(env, token, '?epoch=&since=0');
    hostBatch(env.paths, [{ type: 'queue', items: Array.from({ length: 60 }, (_, i) => ({ id: `id${i}`, text: 'ç'.repeat(2000), session: i % 2 ? 'sessao' : '', texto: 'SEGREDO-FILA' })) }, { type: 'queueSent', id: 'id1', session: '', text: 'SEGREDO-FILA' }]);
    const p2 = await mirrorGet(env, token, `?epoch=${p1.json.epoch}&since=${p1.json.seq}`);
    assert.deepEqual(p2.json.msgs.map((m) => m.type), ['queue'], 'queueSent (aviso do hook) continua no PC');
    assert.equal(p2.json.msgs[0].items.length, 50);
    assert.equal(p2.json.msgs[0].items[0].text.length, 1000);
    assert.ok(!p2.text.includes('SEGREDO-FILA'));
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.ok(!log.includes('SEGREDO-FILA') && !log.includes('ççç'), 'o log nunca leva o texto da fila');
  } finally {
    await cleanup(env);
  }
});

test('POST /api/ui: fila — 5 tipos leves (valem no Modo Jogo), campos exatos, recusas e o texto nunca no log', async () => {
  await withMirror(async ({ env, post, written }) => {
    fs.writeFileSync(env.paths.gameFlag, ''); // Modo Jogo ligado: a fila só mexe no fila.json, então passa
    assert.equal((await post({ type: 'queue', extra: 'SEGREDO-FILA' })).status, 202);
    assert.equal((await post({ type: 'queueAdd', text: 'SEGREDO-FILA linha 1\nlinha 2', session: '', extra: 'SEGREDO-FILA' })).status, 202);
    assert.equal((await post({ type: 'queueRemove', id: 'a1b2c3d4e5f6', extra: 1 })).status, 202);
    assert.equal((await post({ type: 'queueUp', id: 'a1b2c3d4e5f6' })).status, 202);
    assert.equal((await post({ type: 'queueTarget', id: 'a1b2c3d4e5f6', session: 'sessao-1', extra: 1 })).status, 202);
    const messages = written().map((w) => w.message);
    assert.deepEqual(messages.map((m) => m.type).sort(), ['queue', 'queueAdd', 'queueRemove', 'queueTarget', 'queueUp']);
    assert.deepEqual(messages.find((m) => m.type === 'queue'), { type: 'queue' });
    assert.deepEqual(messages.find((m) => m.type === 'queueAdd'), { type: 'queueAdd', text: 'SEGREDO-FILA linha 1\nlinha 2', session: '' }, 'exatamente type, text e session');
    assert.deepEqual(messages.find((m) => m.type === 'queueRemove'), { type: 'queueRemove', id: 'a1b2c3d4e5f6' });
    assert.deepEqual(messages.find((m) => m.type === 'queueUp'), { type: 'queueUp', id: 'a1b2c3d4e5f6' });
    assert.deepEqual(messages.find((m) => m.type === 'queueTarget'), { type: 'queueTarget', id: 'a1b2c3d4e5f6', session: 'sessao-1' });
    // recusas: 400 campo
    const bad = async (message) => (await post(message)).json.error;
    assert.equal(await bad({ type: 'queueAdd', text: 'x'.repeat(2001), session: '' }), 'campo', '2001 caracteres');
    assert.equal(await bad({ type: 'queueAdd', text: 'SEGREDO-FILA\u0007', session: '' }), 'campo', 'controle');
    assert.equal(await bad({ type: 'queueAdd', text: 'SEGREDO-FILA\r\nmais', session: '' }), 'campo', '\\r não passa (a interface já troca por \\n)');
    assert.equal(await bad({ type: 'queueAdd', text: '   \n ', session: '' }), 'campo', 'só espaços');
    assert.equal(await bad({ type: 'queueAdd', text: 12345, session: '' }), 'campo', 'texto que não é string');
    assert.equal(await bad({ type: 'queueAdd', text: 'ok' }), 'campo', 'sem session');
    assert.equal(await bad({ type: 'queueAdd', text: 'ok', session: 'a/b' }), 'campo');
    assert.equal(await bad({ type: 'queueAdd', text: 'ok', session: 'a\n' }), 'campo', 'sessão com \\n no fim');
    assert.equal(await bad({ type: 'queueAdd', text: 'ok', session: 'a'.repeat(65) }), 'campo');
    assert.equal(await bad({ type: 'queueRemove', id: '' }), 'campo');
    assert.equal(await bad({ type: 'queueUp', id: 'a b' }), 'campo');
    assert.equal(await bad({ type: 'queueTarget', id: 'abc', session: 'a/b' }), 'campo');
    assert.equal(await bad({ type: 'queueTarget', id: 'abc' }), 'campo');
    // colar e usar mexem na área de transferência e nas janelas do PC: nunca saem do celular
    assert.equal(await bad({ type: 'queuePaste', session: '' }), 'tipo');
    assert.equal(await bad({ type: 'queueUse', id: 'abc', project: 'x' }), 'tipo');
    assert.equal(written().length, 5, 'nada além dos 5 válidos foi gravado');
    // 409 desligado e fechado valem para a fila (e não existe 409 jogo para ela: já passou acima com o jogo ligado)
    fs.rmSync(env.paths.heartbeat);
    assert.equal(await bad({ type: 'queueAdd', text: 'SEGREDO-FILA', session: '' }), 'fechado');
    fs.writeFileSync(env.paths.heartbeat, '');
    fs.rmSync(env.paths.mirrorOn);
    assert.equal(await bad({ type: 'queueAdd', text: 'SEGREDO-FILA', session: '' }), 'desligado');
    // sentinela: aceito ou recusado, o texto da fila nunca aparece no ponte.log
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.ok(!log.includes('SEGREDO-FILA'), 'o log vazou o texto da fila');
  });
});

test('POST /api/ui: vigias vão para o espelho.ativo (não viram arquivo), por aparelho, e são aceitos até no Modo Jogo (o host ignora)', async () => {
  await withMirror(async ({ env, post, written }) => {
    const lease = () => JSON.parse(fs.readFileSync(env.paths.mirrorLease, 'utf8')).watches;
    assert.deepEqual(lease(), []);
    assert.equal((await post({ type: 'audioWatch', on: true })).status, 202);
    assert.equal((await post({ type: 'btWatch', on: true, extra: 'x' })).status, 202);
    assert.deepEqual(lease(), ['audioWatch', 'btWatch'], 'na ordem da lista');
    assert.equal((await post({ type: 'audioWatch', on: false })).status, 202);
    assert.deepEqual(lease(), ['btWatch']);
    assert.equal((await post({ type: 'dockerWatch', on: 'sim' })).json.error, 'campo');
    assert.equal((await post({ type: 'dockerWatch' })).json.error, 'campo');
    assert.equal(written().length, 0, 'vigia não vira arquivo em interface\\');
    fs.writeFileSync(env.paths.gameFlag, '');
    assert.equal((await post({ type: 'deviceWatch', on: true })).status, 202);
    assert.deepEqual(lease(), ['deviceWatch', 'btWatch']);
    // espelho desligado ou notch fechado: 409 como os outros pedidos
    fs.rmSync(env.paths.heartbeat);
    assert.equal((await post({ type: 'printerWatch', on: true })).json.error, 'fechado');
    fs.writeFileSync(env.paths.heartbeat, '');
    fs.rmSync(env.paths.mirrorOn);
    assert.equal((await post({ type: 'printerWatch', on: true })).json.error, 'desligado');
  });
});

test('relay: vigias entram no limite de 30 pedidos em 10 s e chamam onWatch com aparelho, tipo e valor', () => {
  const base = fs.mkdtempSync(path.join(require('os').tmpdir(), 'relay-'));
  const paths = { interface: path.join(base, 'interface'), mirrorOn: path.join(base, 'on'), gameFlag: path.join(base, 'jogo') };
  fs.writeFileSync(paths.mirrorOn, '');
  const heard = [];
  const relay = createRelay({ paths, now: () => 1000, alive: () => true, onWatch: (id, type, on) => heard.push([id, type, on]) });
  assert.equal(relay.send('d1', { message: { type: 'dockerWatch', on: true } }).status, 202);
  assert.deepEqual(heard, [['d1', 'dockerWatch', true]]);
  for (let i = 0; i < 29; i++) relay.send('d1', { message: { type: 'deviceWatch', on: true } });
  assert.equal(relay.send('d1', { message: { type: 'deviceWatch', on: false } }).status, 429);
  assert.equal(heard.length, 30, 'o pedido barrado não chega ao espelho');
  fs.rmSync(base, { recursive: true, force: true });
});

test('mirror: vigias por aparelho; a união vai no marcador e o do aparelho que some (30 s sem consulta nem pedido) cai', async () => {
  const base = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mirror-'));
  const paths = { dir: base, mirrorOn: path.join(base, 'on'), mirrorLease: path.join(base, 'ativo'), mirror: path.join(base, 'espelho'), heartbeat: path.join(base, 'vivo') };
  fs.writeFileSync(paths.mirrorOn, '');
  let t = 1_000_000;
  const mirror = createMirror({ paths, now: () => t, alive: () => true, holdMs: 10, firstWaitMs: 0 });
  const first = await mirror.poll('d1', {});
  await mirror.poll('d2', {});
  const lease = () => JSON.parse(fs.readFileSync(paths.mirrorLease, 'utf8')).watches;
  assert.equal(mirror.setWatch('d1', 'volume', true), false, 'só os vigias da lista');
  assert.equal(mirror.setWatch('d1', 'audioWatch', true), true);
  mirror.setWatch('d2', 'dockerWatch', true);
  mirror.setWatch('d2', 'audioWatch', true);
  assert.deepEqual(lease(), ['audioWatch', 'dockerWatch']);
  mirror.setWatch('d2', 'audioWatch', false);
  assert.deepEqual(lease(), ['audioWatch', 'dockerWatch'], 'o d1 ainda segura o áudio');
  mirror.setWatch('d1', 'audioWatch', false);
  assert.deepEqual(lease(), ['dockerWatch']);
  mirror.setWatch('d1', 'btWatch', true);
  // d1 continua consultando; d2 some
  t += 15000;
  await mirror.poll('d1', { epoch: first.epoch, since: first.seq });
  t += 16000;
  assert.deepEqual(mirror.watches(), ['btWatch'], 'o vigia do d2 caiu com o aparelho');
  mirror.tick();
  assert.deepEqual(lease(), ['btWatch']);
  fs.rmSync(base, { recursive: true, force: true });
});

test('POST /api/ui: notchConfigPatch — campos exatos, layout com confirm, nada no Modo Jogo, chaves de fora = 400 e o log só com tipo e motivo', async () => {
  await withMirror(async ({ env, post, written }) => {
    assert.equal((await post({ type: 'notchConfigPatch', patch: { thin: true, extra: 1 } })).json.error, 'campo', 'chave fora da lista recusa o pedido inteiro');
    assert.equal((await post({ type: 'notchConfigPatch', patch: { thin: true, style: { notch: 'SEGREDO-AJUSTE' } } })).status, 202, 'style com texto vai (o host valida o resto)');
    assert.equal((await post({ type: 'notchConfigPatch', patch: { size: 'G', modules: { docker: false }, junk: 1, ...{} }, extra: 'SEGREDO-AJUSTE' })).json.error, 'campo');
    assert.equal((await post({ type: 'notchConfigPatch', patch: { size: 'G', modules: { docker: false } }, extra: 'SEGREDO-AJUSTE' })).status, 202);
    const files = written().map((w) => w.message).filter((m) => m.type === 'notchConfigPatch');
    assert.deepEqual(files.find((m) => m.patch.size), { type: 'notchConfigPatch', patch: { size: 'G', modules: { docker: false } } }, 'exatamente type e patch, só as chaves enviadas');
    assert.deepEqual(Object.keys(files.find((m) => m.patch.style).patch).sort(), ['style', 'thin']);
    // layout só com confirm
    assert.equal((await post({ type: 'notchConfigPatch', patch: { layout: 'dock' } })).json.error, 'confirmacao');
    assert.equal((await post({ type: 'notchConfigPatch', patch: { layout: 'dock' } }, false)).json.error, 'confirmacao');
    assert.equal((await post({ type: 'notchConfigPatch', patch: { layout: 'dock' } }, true)).status, 202);
    const dock = written().find((w) => w.message.type === 'notchConfigPatch' && w.message.patch.layout);
    assert.equal(dock.confirm, true);
    // Os dois (both): a mesma confirmação; o resto do valor continua recusado
    assert.equal((await post({ type: 'notchConfigPatch', patch: { layout: 'both' } })).json.error, 'confirmacao');
    assert.equal((await post({ type: 'notchConfigPatch', patch: { layout: 'both' } }, true)).status, 202);
    assert.equal(written().filter((w) => w.message.type === 'notchConfigPatch' && w.message.patch.layout === 'both').at(-1).confirm, true);
    for (const layout of ['ambos', 'Both', 'janela', 1, null]) assert.equal((await post({ type: 'notchConfigPatch', patch: { layout } }, true)).json.error, 'campo', String(layout));
    // chaves proibidas e módulos que só o PC mexe
    for (const patch of [{ phone: { on: true } }, { Phone: {} }, { api: {} }, { winKey: {} }, { dock: {} }, { shortcuts: [] }, { control: {} }, { usageAccounts: {} }, JSON.parse('{"__proto__":{"x":1}}'), { modules: { chat: false } }, { modules: { work: false } }, {}, [], 'x']) {
      assert.equal((await post({ type: 'notchConfigPatch', patch })).json.error, 'campo', JSON.stringify(patch));
    }
    assert.equal((await post({ type: 'notchConfigPatch', patch: { style: { notch: 'x'.repeat(17000) } } })).status, 413);
    // Modo Jogo: 409 jogo, mesmo sendo um pedido válido
    fs.writeFileSync(env.paths.gameFlag, '');
    assert.equal((await post({ type: 'notchConfigPatch', patch: { thin: true } })).json.error, 'jogo');
    fs.rmSync(env.paths.gameFlag);
    // 409 fechado e desligado
    fs.rmSync(env.paths.heartbeat);
    assert.equal((await post({ type: 'notchConfigPatch', patch: { thin: true } })).json.error, 'fechado');
    fs.writeFileSync(env.paths.heartbeat, '');
    fs.rmSync(env.paths.mirrorOn);
    assert.equal((await post({ type: 'notchConfigPatch', patch: { thin: true } })).json.error, 'desligado');
    // sentinela: aceito ou recusado, o conteúdo nunca aparece no ponte.log; o tipo e o motivo sim
    const log = fs.readFileSync(env.paths.log, 'utf8');
    assert.ok(!log.includes('SEGREDO-AJUSTE'), 'o log vazou o valor do ajuste');
    assert.ok(log.includes('celular (notch): notchConfigPatch ok') && log.includes('notchConfigPatch recusado (campo)'));
  });
});

test('espelho: o pedido de plano passa sem o texto do plano e sem formato (o celular não manda texto nem lê o plano)', () => {
  const { sanitize } = require('../mirror');
  const msg = sanitize({ type: 'claude', sessions: [], requests: [{ id: 'r-1', tipo: 'plano', ferramenta: 'ExitPlanMode', titulo: 'Plano pronto para revisar', alvo: 'Primeira linha', formato: 2, plano: { texto: 'SEGREDO-DO-PLANO', cortado: false, aprovar: true }, cwd: 'C:\\x' }], limit: null });
  const r = msg.requests[0];
  assert.equal(r.tipo, 'plano');
  assert.equal(r.titulo, 'Plano pronto para revisar');
  assert.ok(!('plano' in r) && !('formato' in r) && !('cwd' in r));
  assert.ok(!JSON.stringify(msg).includes('SEGREDO-DO-PLANO'));
});

test('espelho: o pedido perigoso mantém perigo e alvoCortado; as regras do Sempre e o comando inteiro ficam no PC', () => {
  const { sanitize } = require('../mirror');
  const msg = sanitize({ type: 'claude', sessions: [], requests: [{ id: 'r-1', tipo: 'comando', ferramenta: 'Bash', titulo: 'Rodando comando', alvo: 'git reset --hard', formato: 2, perigo: { motivo: 'pode perder trabalho do git' }, alvoCortado: true, alvoInteiro: 'SEGREDO-COMANDO-INTEIRO', sempre: ['Bash(SEGREDO-REGRA)'], cwd: 'C:\\x' }, { id: 'r-2', tipo: 'comando', ferramenta: 'Bash', titulo: 't', alvo: 'npm test', perigo: null }], limit: null });
  const [perigoso, normal] = msg.requests;
  assert.deepEqual(perigoso.perigo, { motivo: 'pode perder trabalho do git' });
  assert.equal(perigoso.alvoCortado, true);
  assert.ok(!('alvoInteiro' in perigoso) && !('sempre' in perigoso) && !('formato' in perigoso) && !('cwd' in perigoso));
  assert.equal(normal.perigo, null, 'conferido e normal segue null');
  assert.ok(!JSON.stringify(msg).includes('SEGREDO'));
});

// ---------- App volta e responde na hora (parte 5) ----------

/** Timeouts e intervalos vivos no processo (o teste compara antes e depois: nenhum temporizador pode sobrar) */
const timeouts = () => process.getActiveResourcesInfo().filter((n) => n === 'Timeout').length;

/** Espelho direto (sem ponte), pasta temporária, ajuste ligado; o tick da ponte NÃO roda: só a leitura rápida lê os lotes */
function directMirror(opts = {}) {
  const base = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mirror-rapido-'));
  const paths = { dir: base, mirrorOn: path.join(base, 'on'), mirrorLease: path.join(base, 'ativo'), mirror: path.join(base, 'espelho'), heartbeat: path.join(base, 'vivo') };
  fs.writeFileSync(paths.mirrorOn, '');
  const mirror = createMirror({ paths, alive: () => true, holdMs: 3000, ...opts });
  return {
    paths,
    mirror,
    done() {
      mirror.shutdown();
      fs.rmSync(base, { recursive: true, force: true });
    },
  };
}

test('espelho: a 1ª resposta de uma época nova espera o 1º lote do host (no máximo firstWaitMs) e não manda cartões vazios', async () => {
  const d = directMirror({ firstWaitMs: 1500, fastMs: 20 });
  try {
    const t0 = Date.now();
    const poll = d.mirror.poll('d1', { epoch: '', since: 0 });
    await sleep(100);
    hostBatch(d.paths, [{ type: 'game', on: true }, { type: 'capabilities', platform: 'win32', shell: 'x', hostVersion: '1', caps: {} }], { reset: true });
    const r = await poll;
    assert.equal(r.reset, true);
    assert.ok(r.msgs.length >= 2, 'já vem com o 1º lote');
    assert.ok(Date.now() - t0 < 1000, `voltou assim que o lote chegou (${Date.now() - t0} ms)`);
    // época nova e o host mudo: espera o prazo e responde vazio como antes (o problema "sem-resposta" é do app)
    const mute = directMirror({ firstWaitMs: 300, fastMs: 20 });
    const t1 = Date.now();
    const empty = await mute.mirror.poll('d1', { epoch: '', since: 0 });
    const took = Date.now() - t1;
    assert.ok(took >= 250 && took < 1200, `esperou o prazo (${took} ms)`);
    assert.deepEqual(empty.msgs, []);
    mute.done();
    // com firstWaitMs 0 (testes e ponte antiga) responde na hora
    const off = directMirror({ firstWaitMs: 0 });
    const t2 = Date.now();
    await off.mirror.poll('d1', { epoch: '', since: 0 });
    assert.ok(Date.now() - t2 < 100);
    off.done();
  } finally {
    d.done();
  }
});

test('espelho: com alguém esperando o lote do host chega em menos de 300 ms, sem o tick da ponte (leitura a cada 125 ms)', async () => {
  const d = directMirror({ firstWaitMs: 0 });
  try {
    const first = await d.mirror.poll('d1', { epoch: '', since: 0 });
    const held = d.mirror.poll('d1', { epoch: first.epoch, since: first.seq });
    await sleep(50);
    const t0 = Date.now();
    hostBatch(d.paths, [{ type: 'game', on: true }]);
    const r = await held;
    const took = Date.now() - t0;
    assert.equal(r.msgs[0].type, 'game');
    assert.ok(took < 300, `lote → resposta em ${took} ms`);
  } finally {
    d.done();
  }
});

test('espelho: mesmo `c` troca a consulta antiga (replaced); `c` diferente convive até 2; a 3ª e a sem `c` com outras abertas dão null', async () => {
  const d = directMirror({ firstWaitMs: 0, holdMs: 3000 });
  try {
    const first = await d.mirror.poll('d1', { epoch: '', since: 0 });
    const q = (c) => ({ epoch: first.epoch, since: first.seq, ...(c ? { c } : {}) });
    const old = d.mirror.poll('d1', q('aaaaaaaa'));
    await sleep(40);
    const t0 = Date.now();
    const fresh = d.mirror.poll('d1', q('aaaaaaaa'));
    assert.deepEqual(await old, { replaced: true });
    assert.ok(Date.now() - t0 < 300, 'termina na hora');
    const other = d.mirror.poll('d1', q('bbbbbbbb'));
    await sleep(20);
    assert.equal(await d.mirror.poll('d1', q('cccccccc')), null, 'a 3ª página = 429');
    assert.equal(await d.mirror.poll('d1', q()), null, 'sem c com outras abertas = 429');
    assert.equal(await d.mirror.poll('d1', q('../../..')), null, 'c fora do formato vale como sem c');
    d.mirror.shutdown();
    await fresh;
    await other;
    // sem c: regra de antes (uma por aparelho)
    const d2 = directMirror({ firstWaitMs: 0, holdMs: 400 });
    const f2 = await d2.mirror.poll('x', { epoch: '', since: 0 });
    const held = d2.mirror.poll('x', { epoch: f2.epoch, since: f2.seq });
    await sleep(30);
    assert.equal(await d2.mirror.poll('x', { epoch: f2.epoch, since: f2.seq }), null);
    await held;
    d2.done();
  } finally {
    d.done();
  }
});

test('espelho: nenhum temporizador vivo sem ninguém esperando, com a conexão caindo ou depois de encerrar', async () => {
  const before = timeouts();
  const d = directMirror({ firstWaitMs: 500, fastMs: 20 });
  try {
    assert.equal(d.mirror.timers(), 0, 'recém-criado: nada vivo');
    const first = await d.mirror.poll('d1', { epoch: '', since: 0 }); // 1ª resposta esperou o prazo e acabou
    assert.equal(d.mirror.timers(), 0, 'prazo da 1ª resposta acabou: nada vivo');
    let abort = () => {};
    const held = d.mirror.poll('d1', { epoch: first.epoch, since: first.seq, c: '11111111' }, { onAbort: (fn) => (abort = fn) });
    await sleep(60);
    assert.ok(d.mirror.timers() >= 2, 'esperando: espera e leitura rápida vivas');
    abort();
    await held;
    assert.equal(d.mirror.timers(), 0, 'conexão caiu: solto');
    const held2 = d.mirror.poll('d1', { epoch: first.epoch, since: first.seq, c: '22222222' });
    await sleep(40);
    d.mirror.shutdown();
    await held2;
    assert.equal(d.mirror.timers(), 0, 'encerrada: nada vivo');
    assert.equal(await d.mirror.poll('d1', { epoch: first.epoch, since: first.seq }), null, 'depois de encerrar não aceita mais');
  } finally {
    d.done();
  }
  assert.equal(timeouts(), before, 'nenhum temporizador do espelho sobrou no processo');
});

test('espelho (ponte): `c` troca a consulta (204 na antiga), 429 sem `c` com outras abertas e a ponte encerrando não deixa nada vivo', async () => {
  const env = await boot({ mirrorHoldMs: 5000, mirrorFirstWaitMs: 0 });
  try {
    const { token } = await pairDevice(env);
    fs.writeFileSync(env.paths.mirrorOn, '');
    await sleep(100);
    const p1 = await mirrorGet(env, token, '?epoch=&since=0&c=aaaaaaaa');
    assert.equal(p1.status, 200);
    const query = (c) => `?epoch=${p1.json.epoch}&since=${p1.json.seq}${c ? `&c=${c}` : ''}`;
    const old = mirrorGet(env, token, query('aaaaaaaa'));
    await sleep(100);
    const t0 = Date.now();
    const fresh = mirrorGet(env, token, query('aaaaaaaa'));
    assert.equal((await old).status, 204);
    assert.ok(Date.now() - t0 < 1000);
    const other = mirrorGet(env, token, query('bbbbbbbb'));
    await sleep(100);
    assert.equal((await mirrorGet(env, token, query('cccccccc'))).status, 429);
    assert.equal((await mirrorGet(env, token, query())).status, 429);
    hostBatch(env.paths, [{ type: 'game', on: true }]);
    const woke = await fresh;
    assert.equal(woke.status, 200);
    assert.equal(woke.json.msgs[0].type, 'game');
    assert.equal((await other).status, 200);
  } finally {
    await cleanup(env);
  }
});
