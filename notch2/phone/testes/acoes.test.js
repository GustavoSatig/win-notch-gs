// Celular › Controlar o PC (parte 4): lista branca, valores, confirmação, pedido à API local por arquivo, erros do host, estado do PC e cota.
// Ponte de verdade numa porta aleatória de 127.0.0.1, pasta de dados temporária, Tailscale falso e um HOST FALSO que faz o que o api.ps1 faz
// (lê e apaga o pedido, grava a resposta inteira). Nada de rede, nada de notch, nada de Tailscale de verdade.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { boot, asOwner, bearer, pairDevice, call, request, fakeApiHost, sleep, cleanup } = require('./ajuda');
const { ACTIONS, validateAction, normalizePcState, normalizeApps, normalizeRunning, readUsage, createActions } = require('../actions');

const HOST_API = path.join(__dirname, '..', '..', 'host', 'api.ps1');
const ID_RE = /^[a-z0-9-]{8,64}$/;

/** Lista de ações do api.ps1 ($API_ACTIONS): id -> { game } (lida do texto: a ponte e o host não podem andar sozinhos) */
function hostActions() {
  const text = fs.readFileSync(HOST_API, 'utf8');
  const block = text.slice(text.indexOf('$API_ACTIONS = [ordered]@{'), text.indexOf('$API_MEDIA_ACTION'));
  const out = new Map();
  for (const m of block.matchAll(/'([\w.]+)'\s*=\s*@\{[^}]*?game = \$(true|false)/g)) out.set(m[1], { game: m[2] === 'true' });
  return out;
}

const okHost = () => ({ ok: true });
/** Valor de exemplo de uma ação com `pattern`: id de app (12 hex) ou de atalho (8 letras/números) */
const sampleOf = (id) => (id === 'shortcut.run' ? 'abcd1234' : '0123456789ab');
const PC = { cpu: 12, ram: 48, bateria: { pct: 81, tomada: true, carregando: true }, volume: 35, mudo: false, microfoneMudo: false, energia: 'balanced', avell: { modo: 'Balance', ocupado: false }, jogoOcupado: false };

/** Sobe a ponte com host falso e um aparelho pareado */
async function setup(handle = okHost, extra = {}) {
  const env = await boot({ actionWaitMs: 400, stateCacheMs: 40, ...extra });
  const { token } = await pairDevice(env);
  const host = fakeApiHost(env, handle);
  const act = (body, headers) => request(env.port, { method: 'POST', url: '/api/action', headers: headers || asOwner(bearer(token)), body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { env, token, host, act, done: () => (host.stop(), cleanup(env)) };
}

test('lista da ponte: só ações do api.ps1, sem notch.*, sem ping, filtro do Modo Jogo igual ao do host', () => {
  const host = hostActions();
  assert.ok(host.size >= 20, `leu ${host.size} ações do api.ps1`);
  for (const [id, spec] of ACTIONS) {
    assert.ok(host.has(id), `${id} não existe no api.ps1`);
    assert.equal(spec.game, host.get(id).game, `${id}: o Modo Jogo diz outra coisa no host`);
  }
  for (const id of ACTIONS.keys()) assert.ok(!id.startsWith('notch.') && id !== 'ping' && id !== 'state.get', id);
  // tudo que o host aceita e a ponte não é decisão consciente: notch.*, o aviso de script, ping, state.get e as duas listas e o ícone dos abertos (rotas próprias: GET /api/apps, /api/running e /api/running/icon)
  const left = [...host.keys()].filter((id) => !ACTIONS.has(id)).sort();
  assert.deepEqual(left, ['apps.list', 'input.start', 'input.stop', 'notch.open', 'notch.reopen', 'notice.show', 'ping', 'running.icon', 'running.list', 'screen.control', 'screen.renew', 'screen.start', 'screen.stop', 'screen.switch', 'shortcuts.list', 'state.get']);
  // ligar o Modo Jogo (fecha apps) nunca passa sem confirmação
  assert.equal(ACTIONS.get('game.on').confirm, true);
  assert.equal(ACTIONS.get('game.toggle').confirm, true);
  assert.equal(ACTIONS.get('game.off').confirm, undefined);
  // tirar o PC da tailnet também (o celular perde o acesso): sempre com confirmação, e fora do Modo Jogo
  assert.deepEqual(ACTIONS.get('tailscale.down'), { game: false, confirm: true });
  // apps e energia: id opaco só em abrir/fechar/forçar; forçar e energia levam confirmação; só cancelar passa no Modo Jogo
  for (const id of ['apps.launch', 'running.close', 'running.kill']) assert.ok(ACTIONS.get(id).pattern instanceof RegExp, id);
  for (const id of ['running.kill', 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout']) assert.equal(ACTIONS.get(id).confirm, true, id);
  for (const id of ['apps.launch', 'running.close']) assert.equal(ACTIONS.get(id).confirm, undefined, id);
  assert.deepEqual([...ACTIONS].filter(([id, spec]) => /^(apps|running|pc)\./.test(id) && spec.game).map(([id]) => id), ['pc.cancel']);
});

test('validateAction: ação da lista, valor inteiro de 0 a 100 só no volume, confirmação', () => {
  for (const id of ACTIONS.keys()) {
    const body = { action: id };
    if (id === 'sound.volume') body.value = 40;
    if (ACTIONS.get(id).pattern) body.value = sampleOf(id);
    if (ACTIONS.get(id).confirm) body.confirm = true;
    assert.deepEqual(validateAction(body), { ok: true, action: id, value: id === 'sound.volume' ? 40 : ACTIONS.get(id).pattern ? sampleOf(id) : null }, id);
  }
  const err = (body) => {
    const r = validateAction(body);
    return r.ok ? 'ok' : r.error;
  };
  for (const bad of [null, undefined, 5, 'media.next', [], [{ action: 'media.next' }]]) assert.equal(err(bad), 'pedido', JSON.stringify(bad));
  for (const id of [undefined, null, 5, '', 'ping', 'state.get', 'notch.open', 'notch.reopen', 'MEDIA.NEXT', 'media.playpause', 'media.next ', '__proto__', 'constructor', 'toString', 'hasOwnProperty', ['media.next'], { toString: 1 }]) {
    assert.equal(err({ action: id }), 'acao', JSON.stringify(id));
  }
  // volume: só inteiro de 0 a 100
  for (const value of [undefined, null, -1, 101, 50.5, '50', true, NaN, Infinity, [], {}]) assert.equal(err({ action: 'sound.volume', value }), 'valor', String(value));
  for (const value of [0, 1, 100, 99]) assert.equal(err({ action: 'sound.volume', value }), 'ok', String(value));
  // ação sem valor não aceita valor
  for (const value of [0, 1, 'x', true, [], {}]) assert.equal(err({ action: 'media.next', value }), 'valor', String(value));
  assert.equal(err({ action: 'media.next', value: null }), 'ok');
  // confirmação
  assert.equal(err({ action: 'game.on' }), 'confirmacao');
  assert.equal(err({ action: 'game.on', confirm: false }), 'confirmacao');
  assert.equal(err({ action: 'game.on', confirm: 'true' }), 'confirmacao');
  assert.equal(err({ action: 'game.on', confirm: 1 }), 'confirmacao');
  assert.equal(err({ action: 'game.toggle' }), 'confirmacao');
  assert.equal(err({ action: 'media.next', confirm: 'sim' }), 'confirmacao', 'confirm que não é booleano vale recusa em qualquer ação');
  assert.equal(err({ action: 'media.next', confirm: true }), 'ok');
  assert.equal(err({ action: 'game.off' }), 'ok');
  // id de app: 12 hex minúsculos, texto; nada de maiúscula, espaço, quebra de linha no fim, número, lista ou objeto
  for (const value of [undefined, null, '', 'ABCDEF012345', '0123456789a', '0123456789abc', '0123456789ab\n', ' 0123456789ab', '0123456789ag', 0x0123456789ab, ['0123456789ab'], { id: '0123456789ab' }, true]) {
    for (const action of ['apps.launch', 'running.close']) assert.equal(err({ action, value }), 'valor', `${action} ${JSON.stringify(value)}`);
    assert.equal(err({ action: 'running.kill', value, confirm: true }), 'valor', `running.kill ${JSON.stringify(value)}`);
  }
  assert.equal(err({ action: 'apps.launch', value: '0123456789ab' }), 'ok');
  assert.equal(err({ action: 'running.kill', value: '0123456789ab' }), 'confirmacao', 'forçar sem confirmação');
  assert.equal(err({ action: 'running.kill', value: '0123456789ab', confirm: false }), 'confirmacao');
  for (const action of ['pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout']) {
    assert.equal(err({ action }), 'confirmacao', action);
    assert.equal(err({ action, confirm: 'true' }), 'confirmacao', action);
    assert.equal(err({ action, confirm: true }), 'ok', action);
    assert.equal(err({ action, confirm: true, value: 5 }), 'valor', `${action} não leva valor`);
  }
  assert.equal(err({ action: 'pc.cancel' }), 'ok', 'cancelar não pede confirmação');
  assert.equal(err({ action: 'PC.SHUTDOWN', confirm: true }), 'acao');
  assert.deepEqual(validateAction({ action: 'running.close', value: '0123456789ab', cmd: 'x' }), { ok: true, action: 'running.close', value: '0123456789ab' });
  // campos a mais são ignorados (nada vai ao host além de ação e valor)
  assert.deepEqual(validateAction({ action: 'media.next', value: null, cmd: 'calc.exe', formato: 2 }), { ok: true, action: 'media.next', value: null });
});

test('POST /api/action: pedido por arquivo no formato da API local, origem celular, resposta lida e apagada', async () => {
  const t = await setup();
  try {
    const res = await t.act({ action: 'media.playPause' });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { ok: true });
    assert.equal(t.host.requests.length, 1);
    assert.deepEqual(t.host.requests[0], { formato: 1, acao: 'media.playPause', valor: null, origem: 'celular' });
    assert.match(t.host.names[0].slice(0, -5), ID_RE, 'id no padrão da API local');
    assert.deepEqual(fs.readdirSync(t.env.paths.apiAnswers), [], 'a ponte apaga a resposta que leu');
    assert.deepEqual(fs.readdirSync(t.env.paths.apiRequests), [], 'nenhum .tmp nem pedido sobrando');

    const vol = await t.act({ action: 'sound.volume', value: 40 });
    assert.equal(vol.status, 200);
    assert.deepEqual(t.host.requests[1], { formato: 1, acao: 'sound.volume', valor: 40, origem: 'celular' });

    // ids diferentes a cada pedido
    await t.act({ action: 'media.next' });
    assert.equal(new Set(t.host.names).size, 3);

    // log: só o id da ação; nunca valor, token nem corpo
    const log = fs.readFileSync(t.env.paths.log, 'utf8');
    assert.match(log, /ação do celular: media\.playPause ok/);
    assert.match(log, /ação do celular: sound\.volume ok/);
    // só a mensagem de cada linha (o carimbo de hora do começo pode conter "40" e dava falha de vez em quando)
    assert.ok(!/40|Bearer|token/i.test(log.split('\n').filter((l) => l.includes('ação do celular')).map((l) => l.slice(l.indexOf('ação do celular'))).join('\n')), 'valor e token fora do log');
  } finally {
    t.done();
  }
});

test('POST /api/action: recusas da ponte nunca chegam ao host', async () => {
  const t = await setup();
  try {
    const cases = [
      [{ action: 'notch.open', value: 'apps' }, 'acao'],
      [{ action: 'notch.reopen' }, 'acao'],
      [{ action: 'ping' }, 'acao'],
      [{ action: 'state.get' }, 'acao'],
      [{ action: 'format.c' }, 'acao'],
      [{ action: 'sound.volume', value: 101 }, 'valor'],
      [{ action: 'sound.volume', value: 'alto' }, 'valor'],
      [{ action: 'media.next', value: 3 }, 'valor'],
      [{ action: 'game.on' }, 'confirmacao'],
      [{ action: 'game.on', confirm: false }, 'confirmacao'],
      [{ action: 'game.toggle', confirm: 'true' }, 'confirmacao'],
      [{ action: 'tailscale.down' }, 'confirmacao'],
      [{ action: 'tailscale.down', confirm: false }, 'confirmacao'],
      [{ action: 'tailscale.down', value: 1, confirm: true }, 'valor'],
      [{ action: 'tailscale.up', confirm: true }, 'acao'],
      [{}, 'acao'],
      [[], 'pedido'],
    ];
    for (const [body, error] of cases) {
      const res = await t.act(body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.deepEqual(res.json, { error }, JSON.stringify(body));
    }
    assert.equal((await t.act('{nao-json')).status, 400);
    assert.equal((await t.act('null')).status, 400);
    assert.equal((await t.act('x'.repeat(5000))).status, 413);
    assert.equal(t.host.requests.length, 0, 'nada chegou ao host');

    // confirmação certa passa
    assert.equal((await t.act({ action: 'game.on', confirm: true })).status, 200);
    assert.equal(t.host.requests[0].acao, 'game.on');
    assert.equal((await t.act({ action: 'tailscale.down', confirm: true })).status, 200);
    assert.deepEqual([t.host.requests[1].acao, t.host.requests[1].valor, t.host.requests[1].origem], ['tailscale.down', null, 'celular']);
  } finally {
    t.done();
  }
});

test('POST /api/action: Host, origem, dono e Bearer como nas outras rotas; método errado = 405', async () => {
  const t = await setup();
  try {
    const body = JSON.stringify({ action: 'media.next' });
    assert.equal((await request(t.env.port, { method: 'POST', url: '/api/action', headers: asOwner(), body })).status, 401, 'sem Bearer');
    assert.equal((await request(t.env.port, { method: 'POST', url: '/api/action', headers: asOwner(bearer('x'.repeat(43))), body })).status, 401, 'token que não existe');
    assert.equal((await request(t.env.port, { method: 'POST', url: '/api/action', headers: bearer(t.token), body })).status, 403, 'sem o dono do Tailscale');
    assert.equal((await request(t.env.port, { method: 'POST', url: '/api/action', headers: asOwner(bearer(t.token)), body, host: 'evil.example.com' })).status, 403, 'Host fora da lista');
    assert.equal((await request(t.env.port, { method: 'POST', url: '/api/action', headers: asOwner({ ...bearer(t.token), Origin: 'https://evil.example.com' }), body })).status, 403, 'origem fora da tailnet');
    assert.equal((await request(t.env.port, { method: 'POST', url: '/api/action', headers: asOwner({ ...bearer(t.token), Origin: 'null' }), body })).status, 403, 'Origin null');
    assert.equal((await call(t.env, t.token, 'GET', '/api/action')).status, 405);
    assert.equal((await call(t.env, t.token, 'DELETE', '/api/action')).status, 405);
    assert.equal((await call(t.env, t.token, 'POST', '/api/pc', {})).status, 405);
    assert.equal((await request(t.env.port, { method: 'GET', url: '/api/pc', headers: asOwner() })).status, 401);
    assert.equal((await request(t.env.port, { method: 'GET', url: '/api/pc', headers: bearer(t.token) })).status, 403);
    assert.equal(t.host.requests.length, 0, 'nenhuma tentativa barrada chegou ao host');
    // o aparelho revogado perde o controle
    assert.equal((await call(t.env, t.token, 'DELETE', '/api/device')).status, 204);
    assert.equal((await t.act({ action: 'media.next' })).status, 401);
    assert.equal(t.host.requests.length, 0);
  } finally {
    t.done();
  }
});

test('erros do host viram status e erro da ponte (nada de texto do host vai ao celular)', async () => {
  const expected = { desligada: [409, 'desligada'], jogo: [409, 'jogo'], modulo: [409, 'modulo'], falhou: [409, 'falhou'], limite: [429, 'limite'], velho: [504, 'velho'], acao: [502, 'host'], valor: [502, 'host'], 'texto-livre-do-host': [502, 'host'], __proto__: [502, 'host'], constructor: [502, 'host'] };
  // dois lotes: o limite da ponte é de 8 ações em 10 s
  for (const lote of [['desligada', 'jogo', 'modulo', 'falhou', 'limite', 'velho'], ['acao', 'valor', 'texto-livre-do-host', '__proto__', 'constructor']]) {
    /** @type {string | null} */
    let erro = null;
    const t = await setup(() => ({ ok: false, erro }));
    try {
      for (const e of lote) {
        erro = e;
        const res = await t.act({ action: 'media.next' });
        assert.deepEqual([res.status, res.json.error], expected[e], e);
        assert.ok(!JSON.stringify(res.json).includes('livre'), 'texto do host não passa');
      }
    } finally {
      t.done();
    }
  }
});

test('resposta fora do formato (outro id, formato 2, lixo) = 502 host, e o arquivo é apagado', async () => {
  const env = await boot({ actionWaitMs: 400 });
  try {
    const { token } = await pairDevice(env);
    fs.mkdirSync(env.paths.apiRequests, { recursive: true });
    fs.mkdirSync(env.paths.apiAnswers, { recursive: true });
    let mode = 'outro-id';
    const timer = setInterval(() => {
      for (const name of fs.readdirSync(env.paths.apiRequests).filter((n) => n.endsWith('.json'))) {
        fs.rmSync(path.join(env.paths.apiRequests, name), { force: true });
        const id = name.slice(0, -5);
        const body = mode === 'outro-id' ? { formato: 1, id: 'cel-outro-id-1234', ok: true } : mode === 'formato' ? { formato: 2, id, ok: true } : mode === 'ok-texto' ? { formato: 1, id, ok: 'sim' } : 'isto nao e json';
        fs.writeFileSync(path.join(env.paths.apiAnswers, `${id}.json`), typeof body === 'string' ? body : JSON.stringify(body));
      }
    }, 15);
    try {
      for (mode of ['outro-id', 'formato', 'ok-texto', 'lixo']) {
        const res = await call(env, token, 'POST', '/api/action', { action: 'media.next' });
        assert.deepEqual([res.status, res.json], [502, { error: 'host' }], mode);
        assert.deepEqual(fs.readdirSync(env.paths.apiAnswers).filter((n) => !n.startsWith('cel-outro')), [], `${mode}: resposta apagada`);
      }
    } finally {
      clearInterval(timer);
    }
  } finally {
    cleanup(env);
  }
});

test('host mudo: 504 sem-resposta no prazo e o pedido que ficou sem ler é apagado (nunca roda depois)', async () => {
  const t = await setup(() => null);
  try {
    const started = Date.now();
    const res = await t.act({ action: 'windows.lock' });
    const took = Date.now() - started;
    assert.deepEqual([res.status, res.json], [504, { error: 'sem-resposta' }]);
    assert.ok(took >= 350 && took < 2000, `esperou ${took} ms`);
    assert.equal(t.host.requests.length, 1, 'o host chegou a ler');
  } finally {
    t.done();
  }
  // sem host nenhum: o pedido fica na pasta ate o tempo acabar e some
  const env = await boot({ actionWaitMs: 250 });
  try {
    const { token } = await pairDevice(env);
    fs.mkdirSync(env.paths.apiRequests, { recursive: true });
    fs.mkdirSync(env.paths.apiAnswers, { recursive: true });
    const res = await call(env, token, 'POST', '/api/action', { action: 'windows.lock' });
    assert.equal(res.status, 504);
    assert.deepEqual(fs.readdirSync(env.paths.apiRequests), [], 'pedido sem leitura é retirado pela ponte');
  } finally {
    cleanup(env);
  }
});

test('notch fechado (sem batimento) = 409 fechado sem tocar na pasta; pasta da API ausente = 409 desligada', async () => {
  const t = await setup();
  try {
    fs.utimesSync(t.env.paths.heartbeat, new Date(Date.now() - 20e3), new Date(Date.now() - 20e3)); // 15 s = fechado; 30 s a própria ponte sai
    const res = await t.act({ action: 'media.next' });
    assert.deepEqual([res.status, res.json], [409, { error: 'fechado' }]);
    assert.equal(t.host.requests.length, 0);
    fs.rmSync(t.env.paths.heartbeat);
    assert.equal((await t.act({ action: 'media.next' })).json.error, 'fechado');
    fs.writeFileSync(t.env.paths.heartbeat, '');
    // aberto, mas o host não subiu a API (pasta insegura, versão antiga)
    t.host.stop();
    fs.rmSync(path.join(t.env.base, 'api'), { recursive: true, force: true });
    const off = await t.act({ action: 'media.next' });
    assert.deepEqual([off.status, off.json], [409, { error: 'desligada' }]);
    assert.equal(fs.existsSync(path.join(t.env.base, 'api')), false, 'a ponte não cria a pasta da API (quem confere o ACL é o host)');
  } finally {
    cleanup(t.env);
  }
});

test('Modo Jogo: ações pesadas recusadas na ponte (409 jogo, sem pedido); as leves passam', async () => {
  const t = await setup();
  try {
    fs.writeFileSync(t.env.paths.gameFlag, '');
    const heavy = ['game.on', 'power.efficiency', 'power.balanced', 'power.performance', 'avell.office', 'avell.balance', 'avell.turbo', 'windows.lock', 'tailscale.down', 'apps.launch', 'running.close', 'running.kill', 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout'];
    for (const a of heavy) {
      const body = { action: a };
      if (ACTIONS.get(a).confirm) body.confirm = true;
      if (ACTIONS.get(a).pattern) body.value = sampleOf(a);
      const res = await t.act(body);
      assert.deepEqual([res.status, res.json], [409, { error: 'jogo' }], a);
    }
    assert.equal(t.host.requests.length, 0);
    for (const a of ['media.playPause', 'media.next', 'media.previous', 'sound.muteToggle', 'mic.muteToggle', 'game.off', 'pc.cancel']) assert.equal((await t.act({ action: a })).status, 200, a);
    assert.equal((await t.act({ action: 'sound.volume', value: 20 })).status, 200);
    assert.equal(t.host.requests.length, 8);
    // o estado do PC não é recusado no Modo Jogo
    assert.equal((await call(t.env, t.token, 'GET', '/api/pc')).status, 200);
  } finally {
    t.done();
  }
});

test('limite da ponte: 8 ações em 10 s, o resto 429; recusa da lista não gasta limite', async () => {
  const t = await setup();
  try {
    for (let i = 0; i < 20; i++) assert.equal((await t.act({ action: 'format.c' })).status, 400); // recusa de formato não conta
    for (let i = 0; i < 8; i++) assert.equal((await t.act({ action: 'media.next' })).status, 200, `#${i + 1}`);
    const over = await t.act({ action: 'media.next' });
    assert.deepEqual([over.status, over.json], [429, { error: 'limite' }]);
    assert.equal(t.host.requests.length, 8, 'a nona nem chegou ao host');
    // o estado do PC fica fora do limite (3 s de tela = 1 consulta)
    assert.equal((await call(t.env, t.token, 'GET', '/api/pc')).status, 200);
  } finally {
    t.done();
  }
});

test('ações em paralelo: no máximo 4 esperando o host de uma vez (as outras 429)', async () => {
  const t = await setup(
    async () => {
      await sleep(100);
      return { ok: true };
    },
    { actionWaitMs: 3000 },
  );
  try {
    const all = await Promise.all([1, 2, 3, 4, 5, 6].map(() => t.act({ action: 'media.next' })));
    const codes = all.map((r) => r.status).sort();
    assert.deepEqual(codes.filter((c) => c === 200).length >= 4, true, JSON.stringify(codes));
    assert.ok(codes.includes(429), JSON.stringify(codes));
    assert.ok(codes.every((c) => c === 200 || c === 429));
  } finally {
    t.done();
  }
});

// ---------- estado do PC ----------

test('GET /api/pc: estado do host em inglês, só campos conferidos; cache de 2 s e um pedido só em chamadas juntas', async () => {
  let n = 0;
  const t = await setup(
    (req) => {
      if (req.acao !== 'state.get') return { ok: true };
      n++;
      return { ok: true, resultado: { ...PC, cpu: n === 1 ? 12 : 77 } };
    },
    { stateCacheMs: 150 },
  );
  try {
    const first = await call(t.env, t.token, 'GET', '/api/pc');
    assert.equal(first.status, 200);
    assert.deepEqual(first.json, {
      pc: { cpu: 12, ram: 48, battery: { pct: 81, plugged: true, charging: true }, volume: 35, muted: false, micMuted: false, powerMode: 'balanced', avell: { mode: 'Balance', busy: false }, gameBusy: false, canGame: true, pendingPower: null, screen: { enabled: false, count: 1, control: false }, shortcut: null, touchpad: false, vpn: null },
      problem: null,
      claude: { accounts: [] },
    });
    assert.deepEqual(t.host.requests[0], { formato: 1, acao: 'state.get', valor: null, origem: 'celular' });
    // dentro do cache: nada novo para o host
    const again = await call(t.env, t.token, 'GET', '/api/pc');
    assert.equal(again.json.pc.cpu, 12);
    assert.equal(n, 1);
    // passou o cache: pedido novo
    await sleep(200);
    const third = await call(t.env, t.token, 'GET', '/api/pc');
    assert.equal(third.json.pc.cpu, 77);
    assert.equal(n, 2);
    // três chamadas juntas depois do cache = um pedido só
    await sleep(200);
    const trio = await Promise.all([1, 2, 3].map(() => call(t.env, t.token, 'GET', '/api/pc')));
    assert.deepEqual(trio.map((r) => r.status), [200, 200, 200]);
    assert.equal(n, 3);
  } finally {
    t.done();
  }
});

test('GET /api/pc: problemas viram problem (200) e a cota do Claude segue aparecendo', async () => {
  const t = await setup(() => ({ ok: false, erro: 'desligada' }), { stateCacheMs: 10 });
  try {
    fs.mkdirSync(t.env.paths.usage, { recursive: true });
    const soon = new Date(Date.now() + 3600e3).toISOString();
    fs.writeFileSync(path.join(t.env.paths.usage, 'claude.json'), JSON.stringify({ versao: 1, fonte: 'claude', nome: 'Claude', atualizado: new Date().toISOString(), janelas: [{ id: '5h', rotulo: '5 h', uso: 42, volta: soon }] }));
    let res = await call(t.env, t.token, 'GET', '/api/pc');
    assert.deepEqual([res.status, res.json.pc, res.json.problem], [200, null, 'desligada']);
    assert.deepEqual(res.json.claude.accounts, [{ plan: '', windows: [{ id: '5h', label: '5 h', used: 42, resetsAt: soon }] }]);
    // erro sem texto do host
    await sleep(30);
    t.host.stop();
    const quiet = fakeApiHost(t.env, () => ({ ok: false, erro: 'falhou' }));
    await sleep(30);
    res = await call(t.env, t.token, 'GET', '/api/pc');
    assert.equal(res.json.problem, 'host');
    quiet.stop();
    // notch fechado
    fs.rmSync(t.env.paths.heartbeat);
    await sleep(30);
    res = await call(t.env, t.token, 'GET', '/api/pc');
    assert.deepEqual([res.json.pc, res.json.problem], [null, 'fechado']);
  } finally {
    t.done();
  }
});

test('GET /api/pc: host mudo = sem-resposta; resultado quebrado = host', async () => {
  let mode = 'mudo';
  const t = await setup(() => (mode === 'mudo' ? null : { ok: true, resultado: mode === 'nulo' ? null : mode === 'lista' ? [1] : 'texto' }), { actionWaitMs: 200, stateCacheMs: 10 });
  try {
    assert.equal((await call(t.env, t.token, 'GET', '/api/pc')).json.problem, 'sem-resposta');
    for (mode of ['nulo', 'lista', 'texto']) {
      await sleep(30);
      assert.equal((await call(t.env, t.token, 'GET', '/api/pc')).json.problem, 'host', mode);
    }
  } finally {
    t.done();
  }
});

test('normalizePcState: podeJogar vira canGame; só false desliga (host antigo não manda a chave)', () => {
  assert.equal(normalizePcState({ ...PC, podeJogar: false }).canGame, false);
  for (const value of [true, undefined, null, 'não', 0]) assert.equal(normalizePcState({ ...PC, podeJogar: value }).canGame, true, String(value));
});

test('normalizePcState: fora da faixa vira null, campo desconhecido não passa, texto do host nunca vai adiante', () => {
  assert.equal(normalizePcState(null), null);
  assert.equal(normalizePcState('x'), null);
  assert.equal(normalizePcState([]), null);
  const n = normalizePcState({ ...PC, cpu: 101, ram: -1, volume: 35.5, mudo: 'sim', microfoneMudo: null, energia: 'turbo', avell: { modo: 'Hack', ocupado: 'sim' }, bateria: { pct: 200 }, segredo: 'SENTINELA', jogoOcupado: 1 });
  assert.deepEqual(n, { cpu: null, ram: null, battery: null, volume: null, muted: null, micMuted: null, powerMode: null, avell: { mode: null, busy: false }, gameBusy: false, canGame: true, pendingPower: null, screen: { enabled: false, count: 1, control: false }, shortcut: null, touchpad: false, vpn: null });
  assert.ok(!JSON.stringify(n).includes('SENTINELA'));
  // VPNs ligadas: só a quantidade (inteiro de 0 a 20); nome de VPN, perfil ou túnel nunca passa
  assert.deepEqual(normalizePcState({ ...PC, vpn: { ativas: 2, nomes: ['SENTINELA'], perfil: 'SENTINELA' } }).vpn, { active: 2 });
  assert.deepEqual(normalizePcState({ ...PC, vpn: { ativas: 0 } }).vpn, { active: 0 });
  for (const bad of [null, 'x', 3, [], {}, { ativas: -1 }, { ativas: 21 }, { ativas: 1.5 }, { ativas: '2' }]) assert.equal(normalizePcState({ ...PC, vpn: bad }).vpn, null, JSON.stringify(bad));
  assert.ok(!JSON.stringify(normalizePcState({ ...PC, vpn: { ativas: 2, nomes: ['SENTINELA'] } })).includes('SENTINELA'));
  // sem Avell e sem bateria (desktop): campos nulos mas válidos
  const d = normalizePcState({ ...PC, bateria: null, avell: null, energia: 'efficiency' });
  assert.deepEqual([d.battery, d.avell, d.powerMode], [null, null, 'efficiency']);
});

test('readUsage: só os arquivos da status line, janela vencida some, plano limpo, texto livre nunca passa', () => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'celular-uso-'));
  try {
    const now = Date.parse('2026-12-12T12:00:00Z');
    const put = (name, obj) => fs.writeFileSync(path.join(dir, name), typeof obj === 'string' ? obj : JSON.stringify(obj));
    const win = (id, uso, volta) => ({ id, rotulo: 'ROTULO-LIVRE', uso, volta });
    put('claude-aaaaaaaaaaaa.json', { versao: 1, fonte: 'claude-aaaaaaaaaaaa', nome: 'NOME-LIVRE', atualizado: '2026-12-12T11:59:00Z', plano: 'Max 20x', conta: 'aaaaaaaaaaaa', janelas: [win('5h', 42.34, '2026-12-12T15:00:00Z'), win('semana', 18, '2026-12-14T00:00:00Z'), win('5h-velha', 5, '2026-12-12T15:00:00Z'), win('gasto', 7, '2026-12-12T11:00:00Z')] });
    put('claude-bbbbbbbbbbbb.json', { versao: 1, fonte: 'claude-bbbbbbbbbbbb', atualizado: '2026-12-12T10:00:00Z', plano: '<script>alert(1)</script>', janelas: [win('5h', 250, '2026-12-12T15:00:00Z')] });
    put('claude.json', { versao: 1, fonte: 'claude', atualizado: '2026-12-12T09:00:00Z', janelas: [win('semana', 'muito', null)] });
    put('codex.json', { versao: 1, fonte: 'codex', janelas: [win('5h', 1, '2026-12-12T15:00:00Z')] });
    put('claude-zzzz.json', { versao: 1, janelas: [win('5h', 1, '2026-12-12T15:00:00Z')] });
    put('claude-cccccccccccc.json', '{quebrado');
    put('claude-dddddddddddd.json', { versao: 2, janelas: [win('5h', 1, '2026-12-12T15:00:00Z')] });
    const out = readUsage(dir, now);
    assert.deepEqual(out, [
      { plan: 'Max 20x', windows: [{ id: '5h', label: '5 h', used: 42.3, resetsAt: '2026-12-12T15:00:00.000Z' }, { id: 'semana', label: 'Semana', used: 18, resetsAt: '2026-12-14T00:00:00.000Z' }] },
      { plan: '', windows: [{ id: '5h', label: '5 h', used: 100, resetsAt: '2026-12-12T15:00:00.000Z' }] },
    ]);
    assert.ok(!JSON.stringify(out).includes('LIVRE') && !JSON.stringify(out).includes('script'));
    assert.deepEqual(readUsage(path.join(dir, 'nao-existe'), now), []);
    // até 4 contas
    for (const k of ['1', '2', '3', '4', '5']) put(`claude-${k.repeat(12)}.json`, { versao: 1, janelas: [win('5h', 1, '2026-12-12T15:00:00Z')] });
    assert.equal(readUsage(dir, now).length, 4);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CORS: ação e estado pedidos de outro note da mesma tailnet passam; o preflight não leva dado', async () => {
  const env = await boot({ actionWaitMs: 300, dnsName: 'a.tailx.ts.net' });
  try {
    const { token } = await pairDevice(env);
    const host = fakeApiHost(env, () => ({ ok: true, resultado: PC }));
    try {
      const origin = 'https://b.tailx.ts.net';
      const pre = await request(env.port, { method: 'OPTIONS', url: '/api/action', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
      assert.equal(pre.status, 204);
      assert.equal(pre.text, '');
      assert.equal(pre.headers['access-control-allow-origin'], origin);
      const res = await request(env.port, { method: 'POST', url: '/api/action', headers: asOwner({ ...bearer(token), Origin: origin }), body: JSON.stringify({ action: 'media.next' }) });
      assert.equal(res.status, 200);
      assert.equal(res.headers['access-control-allow-origin'], origin);
      assert.equal(host.requests.length, 1);
      const bad = await request(env.port, { method: 'POST', url: '/api/action', headers: asOwner({ ...bearer(token), Origin: 'https://b.taily.ts.net' }), body: JSON.stringify({ action: 'media.next' }) });
      assert.equal(bad.status, 403);
      assert.equal(host.requests.length, 1, 'origem de outra tailnet não chega ao host');
    } finally {
      host.stop();
    }
  } finally {
    cleanup(env);
  }
});

test('sentinela: nada do corpo, do valor nem do token em ponte.log, estado.json ou na pasta do celular', async () => {
  const t = await setup(() => ({ ok: true, resultado: PC }));
  try {
    await t.act({ action: 'sound.volume', value: 73 });
    await t.act({ action: 'game.on', confirm: true });
    await t.act({ action: 'MARCA-SENTINELA-ACAO', value: 'MARCA-SENTINELA-VALOR' });
    await call(t.env, t.token, 'GET', '/api/pc');
    await sleep(60);
    const log = fs.readFileSync(t.env.paths.log, 'utf8');
    assert.ok(!log.includes('SENTINELA'), 'texto vindo do celular nunca vai ao log');
    assert.ok(!log.includes(t.token), 'token fora do log');
    assert.ok(!/\b73\b/.test(log.split('\n').filter((l) => l.includes('ação do celular')).join('\n')), 'valor do volume fora do log');
    const state = fs.readFileSync(t.env.paths.state, 'utf8');
    assert.ok(!state.includes(t.token) && !state.includes('SENTINELA'));
  } finally {
    t.done();
  }
});

// ---------- apps e energia (parte 5) ----------

const ID_A = 'aaaaaaaaaaaa';
const ID_B = 'bbbbbbbbbbbb';
const ID_C = 'cccccccccccc';
/** Resposta do apps.list do host (campos em português) */
const APPS_RAW = { fixados: [ID_B, ID_A, 'ffffffffffff', ID_B, 42], apps: [{ id: ID_A, nome: '  Bloco\u0000 de   Notas ' }, { id: ID_B, nome: 'Calculadora' }, { id: 'ZZZZZZZZZZZZ', nome: 'Id ruim' }, { id: ID_A, nome: 'Repetido' }, { id: ID_C, nome: '   ' }, { id: ID_C, nome: 'x'.repeat(100), extra: 'SENTINELA' }, 'texto', null] };
const RUNNING_RAW = { apps: [{ id: ID_A, nome: 'Bloco de Notas', janelas: 2, fechando: false, forcar: true }, { id: ID_B, nome: 'Calculadora', janelas: 1, fechando: true, forcar: true }, { id: ID_C, nome: 'Outro', janelas: 0, fechando: true, forcar: false }, { id: 'curto', nome: 'Ruim', janelas: 1 }] };
/** Resposta do running.list de um host desta versão (onde, processos, ramMb, estado e soFechar) */
const RUNNING_NEW_RAW = {
  apps: [
    { id: ID_A, nome: 'Bloco de Notas', janelas: 2, fechando: false, forcar: false, onde: 'janela', processos: 1, ramMb: 31, estado: null, soFechar: false },
    { id: ID_B, nome: 'WhatsApp', janelas: 0, fechando: true, forcar: true, onde: 'bandeja', processos: 4, ramMb: 190, estado: 'continua', soFechar: false },
    { id: ID_C, nome: 'Docker Desktop', janelas: 1, fechando: true, forcar: true, onde: 'janela', processos: 9, ramMb: 1200, estado: 'continua', soFechar: true },
    { id: 'dddddddddddd', nome: 'Atualizador', janelas: 0, fechando: false, forcar: false, onde: 'fundo', processos: 2, ramMb: 12, estado: null, soFechar: false },
    { id: 'eeeeeeeeeeee', nome: 'Voltou', janelas: 0, fechando: false, forcar: false, onde: 'fundo', processos: 1, ramMb: 4, estado: 'voltou', soFechar: false },
    { id: 'ffffffffffff', nome: 'Negado', janelas: 1, fechando: true, forcar: true, onde: 'janela', processos: 1, ramMb: 4, estado: 'negado', soFechar: false },
    { id: '111111111111', nome: 'Fechando', janelas: 1, fechando: true, forcar: false, onde: 'janela', processos: 1, ramMb: 4, estado: 'fechando', soFechar: false },
  ],
  protegidos: 12,
};

test('normalizeApps / normalizeRunning: id fora do padrão, repetido e sem nome saem; nome limpo e cortado; fixado só se estiver na lista', () => {
  assert.equal(normalizeApps(null), null);
  assert.equal(normalizeApps([]), null);
  assert.equal(normalizeApps({ fixados: [] }), null, 'sem lista de apps não é resposta de host');
  const apps = normalizeApps(APPS_RAW);
  assert.deepEqual(apps.apps.map((a) => a.id), [ID_A, ID_B, ID_C]);
  assert.equal(apps.apps[0].name, 'Bloco de Notas');
  assert.equal(apps.apps[2].name.length <= 60, true);
  assert.deepEqual(apps.pinned, [ID_B, ID_A], 'fixado fora da lista, repetido e não-texto saem; a ordem do host fica');
  assert.ok(!JSON.stringify(apps).includes('SENTINELA'), 'campo desconhecido não passa');
  // limites
  const many = { fixados: Array.from({ length: 40 }, (_, i) => i.toString(16).padStart(12, '0')), apps: Array.from({ length: 700 }, (_, i) => ({ id: i.toString(16).padStart(12, '0'), nome: `App ${i}` })) };
  const lim = normalizeApps(many);
  assert.equal(lim.apps.length, 500);
  assert.equal(lim.pinned.length, 24);

  assert.equal(normalizeRunning('x'), null);
  assert.equal(normalizeRunning({}), null);
  const run = normalizeRunning(RUNNING_RAW);
  // host sem os campos novos (versão antiga): campos de hoje iguais; os novos caem no padrão seguro; janelas 0 vale
  assert.deepEqual(run, {
    apps: [
      { id: ID_A, name: 'Bloco de Notas', windows: 2, closing: false, canForce: false, where: 'background', processes: 1, ramMb: null, state: null, closeOnly: false },
      { id: ID_B, name: 'Calculadora', windows: 1, closing: true, canForce: true, where: 'background', processes: 1, ramMb: null, state: null, closeOnly: false },
      { id: ID_C, name: 'Outro', windows: 0, closing: true, canForce: false, where: 'background', processes: 1, ramMb: null, state: null, closeOnly: false },
    ],
    hidden: 0,
  });
  const cap = normalizeRunning({ apps: Array.from({ length: 120 }, (_, i) => ({ id: i.toString(16).padStart(12, '0'), nome: `A${i}`, janelas: 1 })) });
  assert.equal(cap.apps.length, 80);
});

test('normalizeRunning: campos novos (onde, processos, RAM, estado, só fechar, protegidos) conferidos; fora da regra cai no padrão', () => {
  const run = normalizeRunning(RUNNING_NEW_RAW);
  assert.equal(run.hidden, 12);
  assert.deepEqual(run.apps.map((a) => [a.name, a.windows, a.where, a.processes, a.ramMb, a.state, a.closing, a.canForce, a.closeOnly]), [
    ['Bloco de Notas', 2, 'window', 1, 31, null, false, false, false],
    ['WhatsApp', 0, 'tray', 4, 190, 'stillOpen', true, true, false],
    ['Docker Desktop', 1, 'window', 9, 1200, 'stillOpen', true, false, true], // só fechar: nunca "pode forçar"
    ['Atualizador', 0, 'background', 2, 12, null, false, false, false],
    ['Voltou', 0, 'background', 1, 4, 'reopened', false, false, false],
    ['Negado', 1, 'window', 1, 4, 'denied', true, true, false],
    ['Fechando', 1, 'window', 1, 4, 'closing', true, false, false],
  ]);
  // valor fora da regra: cada campo cai no padrão, sem derrubar o item
  const bad = normalizeRunning({
    apps: [
      { id: ID_A, nome: 'Ruim', janelas: -1, onde: 'janela\n', processos: 0, ramMb: -5, estado: 'inventado', soFechar: 'sim', fechando: 'true', forcar: 1 },
      { id: ID_B, nome: 'Fração', janelas: 1.5, onde: 5, processos: 1000, ramMb: 1.5, estado: { x: 1 }, soFechar: null },
      { id: ID_C, nome: 'Enorme', janelas: 1000, onde: 'constructor', processos: '3', ramMb: 1000000, estado: 'toString' },
    ],
    protegidos: 5000,
  });
  assert.deepEqual(bad.apps.map((a) => [a.windows, a.where, a.processes, a.ramMb, a.state, a.closeOnly, a.closing, a.canForce]), [
    [1, 'background', 1, null, null, false, false, false],
    [1, 'background', 1, null, null, false, false, false],
    [1, 'background', 1, null, null, false, false, false],
  ]);
  assert.equal(bad.hidden, 0, 'protegidos fora de 0..999 cai em 0');
  assert.equal(normalizeRunning({ apps: [], protegidos: 999 }).hidden, 999);
  assert.equal(normalizeRunning({ apps: [], protegidos: 1.5 }).hidden, 0);
  assert.equal(normalizeRunning({ apps: [], protegidos: '3' }).hidden, 0);
  assert.equal(normalizeRunning({ apps: [] }).hidden, 0);
  // limites exatos
  const edge = normalizeRunning({ apps: [{ id: ID_A, nome: 'x', janelas: 999, processos: 999, ramMb: 999999 }, { id: ID_B, nome: 'y', janelas: 0, processos: 1, ramMb: 0 }] });
  assert.deepEqual(edge.apps.map((a) => [a.windows, a.processes, a.ramMb]), [[999, 999, 999999], [0, 1, 0]]);
  // nada além dos campos conhecidos passa (caminho, título, texto livre)
  const leak = normalizeRunning({ apps: [{ id: ID_A, nome: 'x', janelas: 1, caminho: 'C:\\segredo', titulo: 'SENTINELA', extra: { a: 1 } }], outro: 'SENTINELA' });
  assert.ok(!JSON.stringify(leak).includes('SENTINELA') && !JSON.stringify(leak).includes('segredo'));
  assert.deepEqual(Object.keys(leak), ['apps', 'hidden']);
  assert.deepEqual(Object.keys(leak.apps[0]), ['id', 'name', 'windows', 'closing', 'canForce', 'where', 'processes', 'ramMb', 'state', 'closeOnly']);
  // 80 itens: o 81º sai
  const eighty = normalizeRunning({ apps: Array.from({ length: 81 }, (_, i) => ({ id: i.toString(16).padStart(12, '0'), nome: `A${i}` })) });
  assert.equal(eighty.apps.length, 80);
});

test('GET /api/apps e /api/running: lista conferida, sempre 200, cache e um pedido só em chamadas juntas', async () => {
  let nApps = 0;
  let nRun = 0;
  const t = await setup((req) => {
    if (req.acao === 'apps.list') {
      nApps++;
      return { ok: true, resultado: APPS_RAW };
    }
    if (req.acao === 'running.list') {
      nRun++;
      return { ok: true, resultado: RUNNING_RAW };
    }
    return { ok: true };
  });
  try {
    const first = await call(t.env, t.token, 'GET', '/api/apps');
    assert.equal(first.status, 200);
    assert.deepEqual(first.json, { pinned: [ID_B, ID_A], apps: [{ id: ID_A, name: 'Bloco de Notas' }, { id: ID_B, name: 'Calculadora' }, { id: ID_C, name: 'x'.repeat(60) }], problem: null });
    assert.deepEqual(t.host.requests[0], { formato: 1, acao: 'apps.list', valor: null, origem: 'celular' });
    const run = await call(t.env, t.token, 'GET', '/api/running');
    assert.equal(run.status, 200);
    assert.equal(run.json.problem, null);
    assert.deepEqual(run.json.apps.map((a) => [a.id, a.windows, a.closing, a.canForce]), [[ID_A, 2, false, false], [ID_B, 1, true, true], [ID_C, 0, true, false]]);
    assert.equal(run.json.hidden, 0);
    assert.deepEqual(Object.keys(run.json).sort(), ['apps', 'hidden', 'problem']);
    // cache: nada novo para o host
    await call(t.env, t.token, 'GET', '/api/apps');
    await call(t.env, t.token, 'GET', '/api/running');
    assert.deepEqual([nApps, nRun], [1, 1]);
    // as listas ficam fora do limite de 8 ações e do Modo Jogo
    for (let i = 0; i < 8; i++) assert.equal((await t.act({ action: 'media.next' })).status, 200);
    assert.equal((await call(t.env, t.token, 'GET', '/api/apps')).status, 200);
    assert.equal((await call(t.env, t.token, 'GET', '/api/running')).status, 200);
    fs.writeFileSync(t.env.paths.gameFlag, '');
    assert.equal((await call(t.env, t.token, 'GET', '/api/apps')).status, 200);
  } finally {
    t.done();
  }
});

test('GET /api/apps e /api/running: três chamadas juntas = um pedido só; ação do celular limpa o cache das duas listas', async () => {
  let nApps = 0;
  let nRun = 0;
  const t = await setup(async (req) => {
    if (req.acao === 'apps.list') {
      nApps++;
      await sleep(60);
      return { ok: true, resultado: APPS_RAW };
    }
    if (req.acao === 'running.list') {
      nRun++;
      return { ok: true, resultado: RUNNING_RAW };
    }
    return { ok: true };
  });
  try {
    const trio = await Promise.all([1, 2, 3].map(() => call(t.env, t.token, 'GET', '/api/apps')));
    assert.deepEqual(trio.map((r) => r.status), [200, 200, 200]);
    assert.equal(nApps, 1);
    await call(t.env, t.token, 'GET', '/api/running');
    assert.equal((await t.act({ action: 'running.close', value: ID_A })).status, 200);
    await call(t.env, t.token, 'GET', '/api/apps');
    await call(t.env, t.token, 'GET', '/api/running');
    assert.deepEqual([nApps, nRun], [2, 2], 'a ação mudou o PC: a próxima leitura é nova');
  } finally {
    t.done();
  }
});

test('cache das listas: apps 30 s, abertos 2 s, e com problema o cache encurta para 2 s', async () => {
  const env = await boot({ actionWaitMs: 300 });
  try {
    let clock = 1_000_000;
    let mode = 'ok';
    const host = fakeApiHost(env, (req) => {
      if (mode === 'mudo') return null;
      if (mode === 'jogo') return { ok: false, erro: 'jogo' };
      return { ok: true, resultado: req.acao === 'apps.list' ? APPS_RAW : RUNNING_RAW };
    });
    const actions = createActions({ paths: env.paths, now: () => clock, isAlive: () => true, isGameMode: () => false, waitMs: 250, pollMs: 10 });
    try {
      assert.equal((await actions.appsList()).problem, null);
      assert.equal((await actions.runningList()).problem, null);
      assert.equal(host.requests.length, 2);
      clock += 1900;
      await actions.runningList();
      assert.equal(host.requests.length, 2, 'abertos: ainda dentro de 2 s');
      clock += 200;
      await actions.runningList();
      assert.equal(host.requests.length, 3, 'abertos: passou 2 s');
      clock += 29_000;
      await actions.appsList();
      assert.equal(host.requests.length, 4, 'apps: 31 s depois pede de novo');
      clock += 29_000;
      await actions.appsList();
      assert.equal(host.requests.length, 4, 'apps: dentro de 30 s');
      // relógio andou para trás: pede de novo em vez de confiar no cache
      clock -= 100_000;
      await actions.appsList();
      assert.equal(host.requests.length, 5);
      // problema: cache de 2 s, não de 30
      mode = 'jogo';
      clock += 40_000;
      assert.equal((await actions.appsList()).problem, 'jogo');
      const n = host.requests.length;
      clock += 1000;
      await actions.appsList();
      assert.equal(host.requests.length, n, 'dentro de 2 s não repete');
      mode = 'ok';
      clock += 1500;
      const back = await actions.appsList();
      assert.equal(back.problem, null, 'passou 2 s: a lista volta sem esperar 30 s');
      assert.equal(back.apps.length, 3);
    } finally {
      host.stop();
    }
  } finally {
    cleanup(env);
  }
});

test('GET /api/apps e /api/running: problemas do host viram problem (200) com lista vazia; texto do host nunca passa', async () => {
  let answer = { ok: false, erro: 'jogo' };
  const t = await setup(() => answer);
  try {
    const cases = [
      [{ ok: false, erro: 'jogo' }, 'jogo'],
      [{ ok: false, erro: 'modulo' }, 'modulo'],
      [{ ok: false, erro: 'desligada' }, 'desligada'],
      [{ ok: false, erro: 'falhou' }, 'host'],
      [{ ok: false, erro: 'texto-livre-do-host' }, 'host'],
      [{ ok: true, resultado: 'texto' }, 'host'],
      [{ ok: true, resultado: [1] }, 'host'],
      [{ ok: true, resultado: null }, 'host'],
      [{ ok: true, resultado: { apps: 'x' } }, 'host'],
    ];
    for (const [out, problem] of cases) {
      answer = out;
      // cada tipo tem o seu cache (2 s com problema): troca de rota a cada volta para não pegar o cache da anterior
      await sleep(0);
      const { env } = t;
      const fresh = createActions({ paths: env.paths, now: Date.now, isAlive: () => true, isGameMode: () => false, waitMs: 300, pollMs: 10 });
      const apps = await fresh.appsList();
      const running = await fresh.runningList();
      assert.deepEqual([apps.problem, apps.apps, apps.pinned], [problem, [], []], JSON.stringify(out));
      assert.deepEqual([running.problem, running.apps], [problem, []], JSON.stringify(out));
      assert.ok(!JSON.stringify([apps, running]).includes('livre'), 'texto do host não passa');
    }
    // pela rota: o mesmo formato, sempre 200
    answer = { ok: false, erro: 'jogo' };
    const res = await call(t.env, t.token, 'GET', '/api/apps');
    assert.deepEqual([res.status, res.json], [200, { pinned: [], apps: [], problem: 'jogo' }]);
    const res2 = await call(t.env, t.token, 'GET', '/api/running');
    assert.deepEqual([res2.status, res2.json], [200, { apps: [], hidden: 0, problem: 'jogo' }]);
  } finally {
    t.done();
  }
});

test('GET /api/apps e /api/running: notch fechado, API desligada e host mudo', async () => {
  const t = await setup(() => null);
  try {
    // host mudo (espera de 400 ms)
    const mudo = await call(t.env, t.token, 'GET', '/api/apps');
    assert.deepEqual([mudo.status, mudo.json.problem, mudo.json.apps], [200, 'sem-resposta', []]);
    // notch fechado: nem toca na pasta
    const before = t.host.requests.length;
    fs.rmSync(t.env.paths.heartbeat);
    await sleep(2100); // o cache com problema dura 2 s
    const closed = await call(t.env, t.token, 'GET', '/api/running');
    assert.deepEqual([closed.status, closed.json.problem], [200, 'fechado']);
    assert.equal(t.host.requests.length, before);
    // pasta da API ausente
    fs.writeFileSync(t.env.paths.heartbeat, '');
    t.host.stop();
    fs.rmSync(path.join(t.env.base, 'api'), { recursive: true, force: true });
    await sleep(2100);
    const off = await call(t.env, t.token, 'GET', '/api/apps');
    assert.deepEqual([off.status, off.json.problem], [200, 'desligada']);
  } finally {
    cleanup(t.env);
  }
});

test('GET /api/apps e /api/running: sem Bearer 401, outro método 405', async () => {
  const t = await setup();
  try {
    for (const url of ['/api/apps', '/api/running']) {
      assert.equal((await request(t.env.port, { method: 'GET', url, headers: asOwner() })).status, 401, url);
      assert.equal((await request(t.env.port, { method: 'GET', url, headers: asOwner(bearer('x'.repeat(43))) })).status, 401, url);
      for (const method of ['POST', 'PUT', 'DELETE']) {
        const res = await request(t.env.port, { method, url, headers: asOwner(bearer(t.token)), body: method === 'DELETE' ? undefined : '{}' });
        assert.equal(res.status, 405, `${method} ${url}`);
        assert.equal(res.headers.allow, 'GET');
      }
    }
    assert.equal(t.host.requests.length, 0);
  } finally {
    t.done();
  }
});

test('erros novos do host: ocupado e negado viram 409; resposta enorme do host = 502 host (ação) e problem host (lista)', async () => {
  let out = { ok: false, erro: 'ocupado' };
  const t = await setup(() => out);
  try {
    let res = await t.act({ action: 'pc.restart', confirm: true });
    assert.deepEqual([res.status, res.json], [409, { error: 'ocupado' }]);
    out = { ok: false, erro: 'negado' };
    res = await t.act({ action: 'running.kill', value: ID_A, confirm: true });
    assert.deepEqual([res.status, res.json], [409, { error: 'negado' }]);
    out = { ok: false, erro: 'limite' };
    res = await t.act({ action: 'pc.shutdown', confirm: true });
    assert.deepEqual([res.status, res.json], [429, { error: 'limite' }]);
    // o que o host recusa sem a ponte conhecer vira host
    out = { ok: false, erro: 'nada-a-ver' };
    res = await t.act({ action: 'pc.sleep', confirm: true });
    assert.deepEqual([res.status, res.json], [502, { error: 'host' }]);
    // resposta de mais de 256 KB não é de um host desta versão
    out = { ok: true, resultado: { apps: [{ id: ID_A, nome: 'a'.repeat(300 * 1024), janelas: 1 }] } };
    const big = await call(t.env, t.token, 'GET', '/api/running');
    assert.deepEqual([big.status, big.json.problem, big.json.apps], [200, 'host', []]);
    assert.deepEqual(fs.readdirSync(t.env.paths.apiAnswers), [], 'resposta enorme também é apagada');
    out = { ok: true, resultado: { x: 'a'.repeat(300 * 1024) } };
    res = await t.act({ action: 'pc.cancel' });
    assert.deepEqual([res.status, res.json], [502, { error: 'host' }]);
  } finally {
    t.done();
  }
});

test('GET /api/pc: contagem de energia pendente vem em inglês e conferida; lixo vira null', async () => {
  const until = new Date(Date.now() + 15e3).toISOString();
  let pend = { acao: 'shutdown', ate: until };
  const t = await setup(() => ({ ok: true, resultado: { ...PC, energiaPendente: pend } }), { stateCacheMs: 10 });
  try {
    let res = await call(t.env, t.token, 'GET', '/api/pc');
    assert.deepEqual(res.json.pc.pendingPower, { action: 'shutdown', until });
    for (const bad of [{ acao: 'format', ate: until }, { acao: 'sleep', ate: 'amanhã' }, { acao: 'restart' }, { acao: 'SHUTDOWN', ate: until }, 'shutdown', [], null]) {
      pend = bad;
      await sleep(30);
      res = await call(t.env, t.token, 'GET', '/api/pc');
      assert.equal(res.json.pc.pendingPower, null, JSON.stringify(bad));
    }
    pend = { acao: 'signout', ate: '2026-12-12T10:00:00.000Z', segredo: 'SENTINELA' };
    await sleep(30);
    res = await call(t.env, t.token, 'GET', '/api/pc');
    assert.deepEqual(res.json.pc.pendingPower, { action: 'signout', until: '2026-12-12T10:00:00.000Z' });
    assert.ok(!JSON.stringify(res.json).includes('SENTINELA'));
  } finally {
    t.done();
  }
});

test('pedido ao host: id do app e ação de energia chegam como valor/ação, e o log não guarda id, nome nem valor', async () => {
  const t = await setup((req) => (req.acao === 'apps.list' ? { ok: true, resultado: APPS_RAW } : { ok: true }));
  try {
    assert.equal((await t.act({ action: 'apps.launch', value: ID_A })).status, 200);
    assert.deepEqual(t.host.requests[0], { formato: 1, acao: 'apps.launch', valor: ID_A, origem: 'celular' });
    assert.equal((await t.act({ action: 'running.close', value: ID_B })).status, 200);
    assert.equal((await t.act({ action: 'running.kill', value: ID_C, confirm: true })).status, 200);
    assert.deepEqual(t.host.requests[2], { formato: 1, acao: 'running.kill', valor: ID_C, origem: 'celular' });
    assert.equal((await t.act({ action: 'pc.shutdown', confirm: true })).status, 200);
    assert.deepEqual(t.host.requests[3], { formato: 1, acao: 'pc.shutdown', valor: null, origem: 'celular' }, 'o host não recebe confirm');
    assert.equal((await t.act({ action: 'pc.cancel' })).status, 200);
    // recusas de valor ruim nunca chegam ao host
    const n = t.host.requests.length;
    for (const value of ['MARCA-SENTINELA-VALOR', '0123456789AB', '0123456789ab\n', 12345678901234]) assert.equal((await t.act({ action: 'running.close', value })).status, 400);
    assert.equal(t.host.requests.length, n);
    await call(t.env, t.token, 'GET', '/api/apps');
    const log = fs.readFileSync(t.env.paths.log, 'utf8');
    for (const secret of [ID_A, ID_B, ID_C, 'Bloco de Notas', 'Calculadora', 'SENTINELA']) assert.ok(!log.includes(secret), `${secret} fora do log`);
    assert.match(log, /ação do celular: apps\.launch ok/);
    assert.match(log, /ação do celular: running\.kill ok/);
    assert.match(log, /ação do celular: pc\.shutdown ok/);
    assert.match(log, /ação do celular: pc\.cancel ok/);
  } finally {
    t.done();
  }
});

// ---------- Ícones dos abertos (GET /api/running/icon, ação running.icon do host) ----------
const { normalizeIcon, ICON_MAX_BYTES, ICON_CACHE_MAX, ICON_IN_FLIGHT_MAX, RUNNING_IDS_VALID_MS } = require('../actions');
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** PNG de mentira: a assinatura e `extra` bytes (a ponte só confere assinatura e tamanho) */
const pngOf = (extra = 40, fill = 7) => Buffer.concat([PNG_SIG, Buffer.alloc(extra, fill)]);
const iconAnswer = (buf) => ({ ok: true, resultado: { png: buf.toString('base64') } });
const hex12 = (i) => i.toString(16).padStart(12, '0');
/** Lista de abertos do host com `n` apps (ids hex12(0..n-1)) */
const runningOf = (n) => ({ apps: Array.from({ length: n }, (_, i) => ({ id: hex12(i), nome: `App ${i}`, janelas: 1, onde: 'janela', processos: 1, ramMb: 10 })), protegidos: 0 });

test('normalizeIcon: só PNG de até 24 KB em base64 limpo; o resto vira null', () => {
  const good = pngOf(100);
  assert.deepEqual(normalizeIcon({ png: good.toString('base64') }), good);
  assert.deepEqual(normalizeIcon({ png: good.toString('base64'), caminho: 'C:\\segredo' }), good, 'campo extra é ignorado');
  const edge = pngOf(ICON_MAX_BYTES - PNG_SIG.length);
  assert.equal(edge.length, ICON_MAX_BYTES);
  assert.equal(normalizeIcon({ png: edge.toString('base64') }).length, ICON_MAX_BYTES, 'exatamente 24 KB vale');
  assert.equal(normalizeIcon({ png: pngOf(ICON_MAX_BYTES - PNG_SIG.length + 1).toString('base64') }), null, '24 KB + 1 byte não');
  assert.equal(normalizeIcon({ png: Buffer.alloc(200000, 1).toString('base64') }), null, 'enorme não');
  for (const bad of [null, undefined, 'png', [], {}, { png: '' }, { png: 5 }, { png: ['AAAA'] }, { png: 'não é base64!!' }, { png: `data:image/png;base64,${good.toString('base64')}` }, { png: good.toString('base64').slice(0, -1) }, { png: `${good.toString('base64')}\n` }, { png: Buffer.alloc(40, 1).toString('base64') }, { png: PNG_SIG.toString('base64') }, { png: Buffer.from('GIF89a-isto-nao-e-png-nem-de-longe').toString('base64') }]) {
    assert.equal(normalizeIcon(bad), null, JSON.stringify(bad));
  }
});

test('GET /api/running/icon: só id da última lista, PNG de verdade, host pedido uma vez por id, 400/404/405 e 401 sem token', async () => {
  const png = pngOf(300, 9);
  let iconCalls = 0;
  const t = await setup((req) => {
    if (req.acao === 'running.list') return { ok: true, resultado: RUNNING_NEW_RAW };
    if (req.acao === 'running.icon') {
      iconCalls++;
      return iconAnswer(png);
    }
    return { ok: true };
  });
  try {
    const icon = (id, headers) => request(t.env.port, { method: 'GET', url: `/api/running/icon?id=${id}`, headers: headers || asOwner(bearer(t.token)) });
    // nenhuma lista lida ainda: nenhum id vale
    let res = await icon(ID_A);
    assert.deepEqual([res.status, res.json], [404, { error: 'nao-achado' }]);
    assert.equal(t.host.requests.length, 0, 'sem lista, nada vai ao host');
    // a lista de abertos (a mesma rota da tela) é o que dá o direito ao ícone
    assert.equal((await call(t.env, t.token, 'GET', '/api/running')).status, 200);
    res = await icon(ID_A);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'image/png');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(res.headers['content-length'], String(png.length));
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.deepEqual(res.buffer, png, 'os bytes do PNG chegam inteiros');
    assert.deepEqual(t.host.requests.at(-1), { formato: 1, acao: 'running.icon', valor: ID_A, origem: 'celular' });
    // segunda vez: da memória da ponte (o host não é perguntado de novo)
    const again = await icon(ID_A);
    assert.deepEqual([again.status, again.buffer.equals(png), iconCalls], [200, true, 1]);
    // outro id da lista: outra pergunta
    assert.equal((await icon(ID_B)).status, 200);
    assert.equal(iconCalls, 2);
    // id que não está na lista que a ponte viu: 404 e o host nem é perguntado
    for (const other of ['123456789abc', 'abcdefabcdef']) {
      res = await icon(other);
      assert.deepEqual([res.status, res.json], [404, { error: 'nao-achado' }], other);
    }
    assert.equal(iconCalls, 2);
    // id fora do padrão (ou sem id, ou repetido de forma estranha) = 400
    for (const bad of ['', 'ABC', '0123456789AB', '0123456789a', '0123456789abc', '0123456789ab%0A', '0123456789ag', `${ID_A}&id=${ID_B}x`, '..%2F..%2Fx', '%00']) {
      res = await icon(bad);
      assert.deepEqual([res.status, res.json], [400, { error: 'valor' }], JSON.stringify(bad));
    }
    res = await request(t.env.port, { url: '/api/running/icon', headers: asOwner(bearer(t.token)) });
    assert.deepEqual([res.status, res.json], [400, { error: 'valor' }], 'sem id');
    assert.equal(iconCalls, 2, 'nenhuma recusa chegou ao host');
    // só GET
    for (const method of ['POST', 'PUT', 'DELETE']) {
      res = await request(t.env.port, { method, url: `/api/running/icon?id=${ID_A}`, headers: asOwner(bearer(t.token)), body: method === 'DELETE' ? undefined : '{}' });
      assert.equal(res.status, 405, method);
      assert.equal(res.headers.allow, 'GET');
    }
    // 401 sem token (nem para imagem), com token errado ou revogado; 403 sem o dono
    assert.equal((await icon(ID_A, asOwner())).status, 401);
    assert.equal((await icon(ID_A, asOwner(bearer('x'.repeat(43))))).status, 401);
    assert.equal((await icon(ID_A, bearer(t.token))).status, 403, 'sem o cabeçalho do dono');
    assert.equal((await icon(ID_A, { ...bearer(t.token), 'Tailscale-User-Login': 'outro@x.com' })).status, 403);
    assert.equal((await request(t.env.port, { url: `/api/running/icon?id=${ID_A}`, headers: asOwner(bearer(t.token)), host: 'evil.example.com' })).status, 403, 'Host fora da lista');
    assert.equal((await request(t.env.port, { url: `/api/running/icon?id=${ID_A}`, headers: asOwner({ ...bearer(t.token), Origin: 'https://evil.example.com' }) })).status, 403, 'Origin fora da tailnet');
    assert.equal(iconCalls, 2);
    // sem nada de id, nome ou valor no log
    const log = fs.readFileSync(t.env.paths.log, 'utf8');
    for (const secret of [ID_A, ID_B, 'Bloco de Notas', 'WhatsApp']) assert.ok(!log.includes(secret), `${secret} fora do log`);
  } finally {
    t.done();
  }
});

test('GET /api/running/icon: resposta ruim do host (grande, não-PNG, sem png) = 404 e nada fica guardado; erros do host viram status', async () => {
  let out = iconAnswer(pngOf(ICON_MAX_BYTES - PNG_SIG.length + 1));
  let calls = 0;
  const t = await setup((req) => {
    if (req.acao === 'running.list') return { ok: true, resultado: RUNNING_NEW_RAW };
    if (req.acao === 'running.icon') {
      calls++;
      return out;
    }
    return { ok: true };
  });
  try {
    await call(t.env, t.token, 'GET', '/api/running');
    const icon = (id = ID_A) => request(t.env.port, { url: `/api/running/icon?id=${id}`, headers: asOwner(bearer(t.token)) });
    const cases = [
      [iconAnswer(pngOf(ICON_MAX_BYTES - PNG_SIG.length + 1)), 404], // 24 KB + 1
      [{ ok: true, resultado: { png: Buffer.from('isto não é um PNG, é texto').toString('base64') } }, 404],
      [{ ok: true, resultado: { png: 'AAAA!!!' } }, 404],
      [{ ok: true, resultado: { png: 123 } }, 404],
      [{ ok: true, resultado: null }, 404],
      [{ ok: true, resultado: 'texto' }, 404],
      [{ ok: false, erro: 'falhou' }, 404],
      [{ ok: false, erro: 'texto-livre-do-host' }, 404],
      [{ ok: false, erro: 'jogo' }, 409],
    ];
    for (const [answer, status] of cases) {
      out = answer;
      const res = await icon();
      assert.equal(res.status, status, JSON.stringify(answer).slice(0, 80));
    }
    assert.equal(calls, cases.length, 'nenhuma falha foi guardada (cada pedido foi ao host)');
    out = iconAnswer(pngOf(ICON_MAX_BYTES - PNG_SIG.length)); // exatamente 24 KB
    assert.equal((await icon()).status, 200);
    out = null; // host mudo: o cache de ID_A já vale, outro id espera e dá 504
    assert.equal((await icon()).status, 200);
    assert.deepEqual([(await icon(ID_B)).status], [504]);
  } finally {
    t.done();
  }
});

test('GET /api/running/icon: Modo Jogo = 409 sem ir ao host (nem o guardado sai); a lista com problema tira o direito de todos os ids', async () => {
  let listOut = { ok: true, resultado: RUNNING_NEW_RAW };
  let calls = 0;
  const t = await setup((req) => {
    if (req.acao === 'running.list') return listOut;
    if (req.acao === 'running.icon') {
      calls++;
      return iconAnswer(pngOf(50));
    }
    return { ok: true };
  });
  try {
    const icon = (id = ID_A) => request(t.env.port, { url: `/api/running/icon?id=${id}`, headers: asOwner(bearer(t.token)) });
    await call(t.env, t.token, 'GET', '/api/running');
    assert.equal((await icon()).status, 200);
    fs.writeFileSync(t.env.paths.gameFlag, '');
    for (const id of [ID_A, ID_B]) {
      const res = await icon(id);
      assert.deepEqual([res.status, res.json], [409, { error: 'jogo' }], id);
    }
    assert.equal(calls, 1, 'no Modo Jogo nada foi ao host');
    fs.rmSync(t.env.paths.gameFlag);
    assert.equal((await icon()).status, 200);
    // o host passa a dizer "jogo" na lista: ninguém tem mais direito ao ícone
    listOut = { ok: false, erro: 'jogo' };
    await sleep(2100); // o cache da lista com problema dura 2 s, o da lista boa também
    const list = await call(t.env, t.token, 'GET', '/api/running');
    assert.equal(list.json.problem, 'jogo');
    const res = await icon();
    assert.deepEqual([res.status, res.json], [404, { error: 'nao-achado' }]);
    assert.equal(calls, 1);
  } finally {
    t.done();
  }
});

test('running.icon: o id vale 60 s depois da última lista; LRU de 100; pedidos juntos do mesmo id = uma pergunta só; no máximo 4 ao mesmo tempo', async () => {
  let clock = 1_800_000_000_000;
  let calls = [];
  const t = await setup(async (req) => {
    if (req.acao === 'running.list') return { ok: true, resultado: runningOf(110) };
    if (req.acao === 'running.icon') {
      calls.push(req.valor);
      return iconAnswer(pngOf(20, Number.parseInt(req.valor.slice(-2), 16) & 0xff));
    }
    return { ok: true };
  });
  try {
    const actions = createActions({ paths: t.env.paths, now: () => clock, isAlive: () => true, isGameMode: () => false, waitMs: 2000, pollMs: 10 });
    assert.deepEqual([(await actions.runningIcon(hex12(0))).status], [404], 'antes de qualquer lista');
    assert.equal((await actions.runningList()).apps.length, 80, 'a lista da ponte tem no máximo 80');
    // só os 80 primeiros têm direito (o resto passou do limite da lista)
    assert.equal((await actions.runningIcon(hex12(90))).status, 404);
    assert.equal((await actions.runningIcon(hex12(0))).status, 200);
    assert.deepEqual(calls, [hex12(0)]);
    // a validade: 60 s depois da lista
    clock += RUNNING_IDS_VALID_MS;
    assert.equal((await actions.runningIcon(hex12(0))).status, 200, 'no limite ainda vale');
    clock += 1;
    assert.equal((await actions.runningIcon(hex12(0))).status, 404, 'passou de 60 s: sem lista nova não há ícone (nem o guardado)');
    assert.equal((await actions.runningIcon(hex12(1))).status, 404);
    await actions.runningList(); // lista nova (o cache da lista já passou)
    assert.equal((await actions.runningIcon(hex12(0))).status, 200);
    assert.equal(calls.length, 1, 'o ícone guardado volta a valer sem ir ao host');
    // relógio que anda para trás: nada vale
    clock -= 10 * 60 * 1000;
    assert.equal((await actions.runningIcon(hex12(0))).status, 404);
  } finally {
    t.done();
  }
});

test('running.icon: o 101º ícone tira o mais antigo (LRU); usar um ícone o rejuvenesce', async () => {
  // a lista da ponte tem no máximo 80 ids; para passar de 100 ícones a lista troca de ids entre as rodadas (a ponte guarda os ícones, não a lista)
  let clock = 1_800_000_000_000;
  const calls = [];
  let batch = 0;
  const t = await setup((req) => {
    if (req.acao === 'running.list') {
      const ids = Array.from({ length: 80 }, (_, i) => ({ id: hex12(batch * 80 + i), nome: `App ${batch * 80 + i}`, janelas: 1, onde: 'janela', processos: 1, ramMb: 1 }));
      return { ok: true, resultado: { apps: ids, protegidos: 0 } };
    }
    if (req.acao === 'running.icon') {
      calls.push(req.valor);
      return iconAnswer(pngOf(10));
    }
    return { ok: true };
  });
  try {
    const actions = createActions({ paths: t.env.paths, now: () => clock, isAlive: () => true, isGameMode: () => false, waitMs: 2000, pollMs: 10 });
    /** Troca a lista do host (lote 0 = ids 0..79, lote 1 = ids 80..159) e a lê de novo (o relógio passa o cache de 2 s da lista) */
    const listBatch = async (n) => {
      batch = n;
      clock += 3000;
      return actions.runningList();
    };
    assert.equal(ICON_CACHE_MAX, 100);
    await listBatch(0);
    for (let i = 0; i < 80; i++) assert.equal((await actions.runningIcon(hex12(i))).status, 200);
    assert.equal(calls.length, 80);
    await listBatch(1);
    for (let i = 80; i < 100; i++) assert.equal((await actions.runningIcon(hex12(i))).status, 200); // 100 guardados: 0..99
    assert.equal(calls.length, 100);
    await listBatch(0);
    assert.equal((await actions.runningIcon(hex12(0))).status, 200); // usar o 0 o põe no fim da fila: o mais antigo passa a ser o 1
    assert.equal(calls.length, 100, 'o 0 estava guardado');
    await listBatch(1);
    assert.equal((await actions.runningIcon(hex12(100))).status, 200); // o 101º guardado: sai o 1
    assert.equal(calls.length, 101);
    assert.equal((await actions.runningIcon(hex12(80))).status, 200);
    assert.equal(calls.length, 101, 'o 80 continua guardado');
    await listBatch(0);
    assert.equal((await actions.runningIcon(hex12(0))).status, 200);
    assert.equal(calls.length, 101, 'o 0 foi rejuvenescido e ficou');
    assert.equal((await actions.runningIcon(hex12(1))).status, 200);
    assert.equal(calls.length, 102, 'o 1 era o mais antigo e saiu: o host foi perguntado de novo');
    assert.equal(calls.at(-1), hex12(1));
  } finally {
    t.done();
  }
});

test('running.icon: pedidos juntos do mesmo id = uma pergunta só; mais de 4 ao mesmo tempo = 429', async () => {
  const calls = [];
  const t = await setup(async (req) => {
    if (req.acao === 'running.list') return { ok: true, resultado: runningOf(10) };
    if (req.acao === 'running.icon') {
      calls.push(req.valor);
      await sleep(250);
      return iconAnswer(pngOf(10));
    }
    return { ok: true };
  });
  try {
    const actions = createActions({ paths: t.env.paths, now: Date.now, isAlive: () => true, isGameMode: () => false, waitMs: 3000, pollMs: 10 });
    await actions.runningList();
    const same = await Promise.all([actions.runningIcon(hex12(0)), actions.runningIcon(hex12(0)), actions.runningIcon(hex12(0))]);
    assert.deepEqual(same.map((r) => r.status), [200, 200, 200]);
    assert.deepEqual(calls, [hex12(0)], 'três pedidos juntos viraram uma pergunta');
    calls.length = 0;
    assert.equal(ICON_IN_FLIGHT_MAX, 4);
    const many = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => actions.runningIcon(hex12(i))));
    assert.deepEqual(many.map((r) => r.status).sort(), [200, 200, 200, 200, 429, 429]);
    // passado o aperto, os que sobraram passam
    const rest = await Promise.all(many.map((r, i) => (r.status === 429 ? actions.runningIcon(hex12(i + 1)) : Promise.resolve(r))));
    assert.ok(rest.every((r) => r.status === 200));
  } finally {
    t.done();
  }
});

// ---------- Atalhos (shortcuts.ps1) ----------
const { normalizeShortcuts, normalizeShortcutState } = require('../actions');
const SHORTCUTS_RAW = {
  atalhos: [
    { id: 'trab0001', nome: ' Modo   trabalho ', icone: 'briefcase', confirmar: false },
    { id: 'jogo0002', nome: 'Modo jogo completo', icone: 'gamepad', confirmar: true },
    { id: 'jogo0002', nome: 'repetido', icone: 'zap', confirmar: false },
    { id: 'ABC', nome: 'id ruim', icone: 'zap', confirmar: false },
    { id: 'semnome0', nome: '   ', icone: 'zap', confirmar: false },
    { id: 'icone003', nome: 'ícone fora', icone: 'skull', confirmar: false },
    'lixo',
  ],
};

test('normalizeShortcuts: id ruim, repetido, sem nome e ícone fora da lista saem; nome limpo; confirmar só com true', () => {
  assert.deepEqual(normalizeShortcuts(SHORTCUTS_RAW), { items: [{ id: 'trab0001', name: 'Modo trabalho', icon: 'briefcase', confirm: false }, { id: 'jogo0002', name: 'Modo jogo completo', icon: 'gamepad', confirm: true }] });
  assert.equal(normalizeShortcuts(null), null);
  assert.equal(normalizeShortcuts({ atalhos: 'x' }), null);
  assert.equal(normalizeShortcuts({ atalhos: Array.from({ length: 20 }, (_, i) => ({ id: `aaaaaa${String(i).padStart(2, '0')}`, nome: 'x', icone: 'zap' })) }).items.length, 12);
});

test('normalizeShortcutState: só id de 8, passo dentro do total, erro da lista; o resto vira null', () => {
  assert.deepEqual(normalizeShortcutState({ id: 'trab0001', passo: 2, total: 4, erro: null, fim: false }), { id: 'trab0001', step: 2, total: 4, error: null, done: false });
  assert.deepEqual(normalizeShortcutState({ id: 'trab0001', passo: 4, total: 4, erro: 'jogo', fim: true }), { id: 'trab0001', step: 4, total: 4, error: 'jogo', done: true });
  assert.equal(normalizeShortcutState({ id: 'trab0001', passo: 2, total: 4, erro: 'texto livre', fim: 'sim' }).error, null);
  assert.equal(normalizeShortcutState({ id: 'trab0001', passo: 2, total: 4, erro: 'texto livre', fim: 'sim' }).done, false);
  for (const bad of [null, [], { id: 'ruim', passo: 1, total: 1 }, { id: 'trab0001', passo: 5, total: 4 }, { id: 'trab0001', passo: 0, total: 4 }, { id: 'trab0001', passo: 1, total: 9 }]) assert.equal(normalizeShortcutState(bad), null, JSON.stringify(bad));
});

test('shortcut.run: valor é o id de 8 letras/números (pattern); outra coisa = 400 valor', () => {
  for (const value of ['abcd1234', 'ABCD1234', 'abcd123', 'abcd12345', 'abcd-123', 1234, null, '0123456789ab']) {
    const r = validateAction({ action: 'shortcut.run', value });
    assert.equal(r.ok, value === 'abcd1234', String(value));
    if (!r.ok) assert.equal(r.error, 'valor');
  }
  assert.deepEqual(ACTIONS.get('shortcut.run').game, true);
  assert.equal(ACTIONS.get('shortcut.run').confirm, undefined, 'a confirmação vem da lista em cache, não da tabela');
});

test('GET /api/shortcuts: lista conferida, sempre 200, cache de 30 s; texto do host nunca passa', async () => {
  let n = 0;
  const t = await setup((req) => {
    if (req.acao === 'shortcuts.list') {
      n++;
      return { ok: true, resultado: SHORTCUTS_RAW };
    }
    return { ok: true };
  });
  try {
    const first = await call(t.env, t.token, 'GET', '/api/shortcuts');
    assert.equal(first.status, 200);
    assert.deepEqual(first.json, { items: [{ id: 'trab0001', name: 'Modo trabalho', icon: 'briefcase', confirm: false }, { id: 'jogo0002', name: 'Modo jogo completo', icon: 'gamepad', confirm: true }], problem: null });
    await call(t.env, t.token, 'GET', '/api/shortcuts');
    assert.equal(n, 1);
    assert.equal((await call(t.env, t.token, 'POST', '/api/shortcuts')).status, 405);
    fs.writeFileSync(t.env.paths.gameFlag, ''); // Modo Jogo: a lista continua vindo
    assert.equal((await call(t.env, t.token, 'GET', '/api/shortcuts')).status, 200);
  } finally {
    t.done();
  }
});

test('GET /api/shortcuts: sem Bearer 401; host que erra vira problem com lista vazia', async () => {
  const t = await setup((req) => (req.acao === 'shortcuts.list' ? { ok: false, erro: 'modulo' } : { ok: true }));
  try {
    assert.equal((await request(t.env.port, { method: 'GET', url: '/api/shortcuts', headers: asOwner({}) })).status, 401);
    const r = await call(t.env, t.token, 'GET', '/api/shortcuts');
    assert.deepEqual([r.status, r.json], [200, { items: [], problem: 'modulo' }]);
  } finally {
    t.done();
  }
});

test('shortcut.run: confirmação pela lista em cache (game.on e windows.lock), id fora da lista = 409 falhou, só o id vai ao host', async () => {
  const t = await setup((req) => (req.acao === 'shortcuts.list' ? { ok: true, resultado: SHORTCUTS_RAW } : { ok: true }));
  try {
    // atalho comum passa sem confirm
    assert.deepEqual([(await t.act({ action: 'shortcut.run', value: 'trab0001' })).status], [200]);
    // atalho com game.on: sem confirm = 400 confirmacao e nada vai ao host; com confirm = 200
    const before = t.host.requests.length;
    const refused = await t.act({ action: 'shortcut.run', value: 'jogo0002' });
    assert.deepEqual([refused.status, refused.json], [400, { error: 'confirmacao' }]);
    assert.equal(t.host.requests.length, before);
    assert.equal((await t.act({ action: 'shortcut.run', value: 'jogo0002', confirm: false })).status, 400);
    assert.equal((await t.act({ action: 'shortcut.run', value: 'jogo0002', confirm: true })).status, 200);
    // id que não está na lista do PC: 409 falhou, sem pedido
    const mark = t.host.requests.length;
    const unknown = await t.act({ action: 'shortcut.run', value: 'nao00000' });
    assert.deepEqual([unknown.status, unknown.json], [409, { error: 'falhou' }]);
    assert.equal(t.host.requests.length, mark);
    // o que chegou ao host: ação e id, nada mais
    const runs = t.host.requests.filter((r) => r.acao === 'shortcut.run');
    assert.deepEqual(runs.map((r) => [r.acao, r.valor, r.origem]), [['shortcut.run', 'trab0001', 'celular'], ['shortcut.run', 'jogo0002', 'celular']]);
  } finally {
    t.done();
  }
});

test('shortcut.run: erros do host (ocupado, jogo, falhou) viram 409; no Modo Jogo o pedido vai ao host decidir; log sem id nem nome', async () => {
  let answer = { ok: true };
  const t = await setup((req) => (req.acao === 'shortcuts.list' ? { ok: true, resultado: SHORTCUTS_RAW } : answer));
  try {
    for (const erro of ['ocupado', 'jogo', 'falhou']) {
      answer = { ok: false, erro };
      const r = await t.act({ action: 'shortcut.run', value: 'trab0001' });
      assert.deepEqual([r.status, r.json], [409, { error: erro }], erro);
    }
    fs.writeFileSync(t.env.paths.gameFlag, '');
    answer = { ok: true };
    assert.equal((await t.act({ action: 'shortcut.run', value: 'trab0001' })).status, 200);
    const log = fs.readFileSync(t.env.paths.log, 'utf8');
    assert.ok(log.includes('shortcut.run'));
    assert.ok(!log.includes('trab0001') && !log.includes('Modo trabalho'));
  } finally {
    t.done();
  }
});

test('GET /api/pc: atalho em andamento vem conferido em shortcut', async () => {
  const t = await setup((req) => (req.acao === 'state.get' ? { ok: true, resultado: { ...PC, atalho: { id: 'trab0001', passo: 2, total: 4, erro: null, fim: false } } } : { ok: true }));
  try {
    const r = await call(t.env, t.token, 'GET', '/api/pc');
    assert.deepEqual(r.json.pc.shortcut, { id: 'trab0001', step: 2, total: 4, error: null, done: false });
  } finally {
    t.done();
  }
});
