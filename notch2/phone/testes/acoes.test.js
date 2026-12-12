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
  // tudo que o host aceita e a ponte não é decisão consciente: notch.*, ping, state.get e as duas listas (rotas próprias: GET /api/apps e /api/running)
  const left = [...host.keys()].filter((id) => !ACTIONS.has(id)).sort();
  assert.deepEqual(left, ['apps.list', 'input.start', 'input.stop', 'notch.open', 'notch.reopen', 'ping', 'running.list', 'screen.control', 'screen.start', 'screen.stop', 'screen.switch', 'state.get']);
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
    if (ACTIONS.get(id).pattern) body.value = '0123456789ab';
    if (ACTIONS.get(id).confirm) body.confirm = true;
    assert.deepEqual(validateAction(body), { ok: true, action: id, value: id === 'sound.volume' ? 40 : ACTIONS.get(id).pattern ? '0123456789ab' : null }, id);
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
    assert.ok(!/40|Bearer|token/i.test(log.split('\n').filter((l) => l.includes('ação do celular')).join('\n')), 'valor e token fora do log');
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
      if (ACTIONS.get(a).pattern) body.value = '0123456789ab';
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
      pc: { cpu: 12, ram: 48, battery: { pct: 81, plugged: true, charging: true }, volume: 35, muted: false, micMuted: false, powerMode: 'balanced', avell: { mode: 'Balance', busy: false }, gameBusy: false, pendingPower: null, screen: { enabled: false, count: 1, control: false }, touchpad: false },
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

test('normalizePcState: fora da faixa vira null, campo desconhecido não passa, texto do host nunca vai adiante', () => {
  assert.equal(normalizePcState(null), null);
  assert.equal(normalizePcState('x'), null);
  assert.equal(normalizePcState([]), null);
  const n = normalizePcState({ ...PC, cpu: 101, ram: -1, volume: 35.5, mudo: 'sim', microfoneMudo: null, energia: 'turbo', avell: { modo: 'Hack', ocupado: 'sim' }, bateria: { pct: 200 }, segredo: 'SENTINELA', jogoOcupado: 1 });
  assert.deepEqual(n, { cpu: null, ram: null, battery: null, volume: null, muted: null, micMuted: null, powerMode: null, avell: { mode: null, busy: false }, gameBusy: false, pendingPower: null, screen: { enabled: false, count: 1, control: false }, touchpad: false });
  assert.ok(!JSON.stringify(n).includes('SENTINELA'));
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
  assert.deepEqual(run.apps, [
    { id: ID_A, name: 'Bloco de Notas', windows: 2, closing: false, canForce: false },
    { id: ID_B, name: 'Calculadora', windows: 1, closing: true, canForce: true },
    { id: ID_C, name: 'Outro', windows: 1, closing: true, canForce: false },
  ]);
  const cap = normalizeRunning({ apps: Array.from({ length: 80 }, (_, i) => ({ id: i.toString(16).padStart(12, '0'), nome: `A${i}`, janelas: 1 })) });
  assert.equal(cap.apps.length, 40);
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
    assert.deepEqual(run.json.apps.map((a) => [a.id, a.windows, a.closing, a.canForce]), [[ID_A, 2, false, false], [ID_B, 1, true, true], [ID_C, 1, true, false]]);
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
    assert.deepEqual([res2.status, res2.json], [200, { apps: [], problem: 'jogo' }]);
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
