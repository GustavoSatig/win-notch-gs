// Celular › Touchpad e teclado: rotas /api/input/*, sessão presa a um aparelho, autorização pelo host (entrada.ativa), injetor falso
// (fixtures/injetor-falso.js, o mesmo protocolo do entrada.ps1), validação de cada evento, junção de movimentos, ociosidade, prazo, cortes e nada do que se digita
// no log. Ponte de verdade numa porta aleatória de 127.0.0.1, pasta temporária, Tailscale falso e HOST FALSO (grava o entrada.ativa como o input-share.ps1).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { boot, asOwner, bearer, pairDevice, fakeApiHost, sleep, cleanup } = require('./ajuda');
const { parseEvents, KEYS } = require('../input');
const { normalizePcState } = require('../actions');

const FAKE = path.join(__dirname, 'fixtures', 'injetor-falso.js');
const spawnFake = ({ session, dataDir }) => spawn(process.execPath, [FAKE, '-Sessao', session, '-Dados', dataDir], { stdio: ['pipe', 'pipe', 'ignore'] });

async function waitFor(cond, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return true;
    await sleep(25);
  }
  return Boolean(await cond());
}

function raw(env, token, { method = 'GET', url, body }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: env.port, method, path: url, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(token ? bearer(token) : {}), ...(payload ? { 'Content-Type': 'application/json' } : {}) }, setHost: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          // 204
        }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** Host falso: faz o que o input-share.ps1 faz com o entrada.ativa e responde como a API local */
function inputHost(env, state = {}) {
  const file = path.join(env.paths.dir, 'entrada.ativa');
  state.sessionMs = state.sessionMs ?? 600000;
  return async (req) => {
    state.log = state.log || [];
    state.log.push(req);
    if (state.refuse && req.acao !== 'input.stop') return { ok: false, erro: state.refuse };
    if (req.acao === 'input.start') {
      state.session = crypto.randomBytes(8).toString('hex');
      state.until = Date.now() + state.sessionMs;
      fs.mkdirSync(env.paths.dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ v: 1, sessao: state.session, inicio: new Date().toISOString(), ate: new Date(state.until).toISOString(), modo: 'touchpad' }));
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString() } };
    }
    if (req.acao === 'input.stop') {
      state.session = null;
      fs.rmSync(file, { force: true });
      return { ok: true };
    }
    return { ok: true };
  };
}

async function setup({ inputOptions = {}, host = {}, boots = {} } = {}) {
  const env = await boot({ actionWaitMs: 600, stateCacheMs: 40, inputOptions: { spawnInjector: spawnFake, ...inputOptions }, ...boots });
  const dev = await pairDevice(env);
  const state = host;
  const api = fakeApiHost(env, inputHost(env, state));
  const logFile = path.join(env.base, 'falso-toque.log');
  return {
    env,
    state,
    api,
    token: dev.token,
    start: () => raw(env, dev.token, { method: 'POST', url: '/api/input/start', body: {} }),
    stop: () => raw(env, dev.token, { method: 'POST', url: '/api/input/stop', body: {} }),
    send: (body) => raw(env, dev.token, { method: 'POST', url: '/api/input', body }),
    mode: (m) => fs.writeFileSync(path.join(env.base, 'falso-toque.txt'), m),
    cmds: () => {
      try {
        return fs.readFileSync(logFile, 'utf8').split('\n').filter((l) => l.startsWith('cmd ')).map((l) => l.slice(4));
      } catch {
        return [];
      }
    },
    opened: () => {
      try {
        return fs.readFileSync(logFile, 'utf8').split('\n').filter((l) => l.startsWith('aberto')).length;
      } catch {
        return 0;
      }
    },
    bridgeLog: () => {
      try {
        return fs.readFileSync(env.paths.log, 'utf8');
      } catch {
        return '';
      }
    },
    close: async () => {
      api.stop?.();
      await env.bridge.stop?.();
      cleanup(env);
    },
  };
}

test('parseEvents: cada evento é conferido e movimentos seguidos se somam', () => {
  const ok = parseEvents({ seq: 3, events: [{ k: 'm', x: 5, y: -2 }, { k: 'm', x: 5, y: 2 }, { k: 'c', b: 'l' }, { k: 'w', v: -120 }, { k: 'h', v: 60 }, { k: 'd', b: 'l' }, { k: 'u', b: 'l' }, { k: 'key', n: 'enter' }, { k: 't', s: 'oi\nvc' }] });
  assert.deepEqual(ok.lines.slice(0, 5), ['m 10 0', 'c l', 'w -120', 'h 60', 'd l']);
  assert.equal(ok.lines[5], 'u l');
  assert.equal(ok.lines[6], 'k enter');
  assert.equal(Buffer.from(ok.lines[7].slice(2), 'base64').toString('utf8'), 'oi\nvc');
  // soma que passa de 400 vira passos de até 400
  assert.deepEqual(parseEvents({ events: Array.from({ length: 5 }, () => ({ k: 'm', x: 300, y: 0 })) }).lines, ['m 400 0', 'm 400 0', 'm 400 0', 'm 300 0']);
  // movimento que se anula não gera linha; o resto do lote continua
  assert.deepEqual(parseEvents({ events: [{ k: 'm', x: 5, y: 5 }, { k: 'm', x: -5, y: -5 }, { k: 'c', b: 'r' }] }).lines, ['c r']);
  const bad = [
    null, [], 'x', {}, { events: [] }, { events: 'x' },
    { seq: -1, events: [{ k: 'c', b: 'l' }] }, { seq: 1.5, events: [{ k: 'c', b: 'l' }] },
    { events: Array.from({ length: 65 }, () => ({ k: 'c', b: 'l' })) },
    { events: [{ k: 'm', x: 401, y: 0 }] }, { events: [{ k: 'm', x: 1.5, y: 0 }] }, { events: [{ k: 'm', x: '1', y: 0 }] }, { events: [{ k: 'm', y: 0 }] },
    { events: [{ k: 'c', b: 'x' }] }, { events: [{ k: 'c' }] }, { events: [{ k: 'd', b: 'r' }] }, { events: [{ k: 'u' }] },
    { events: [{ k: 'w', v: 0 }] }, { events: [{ k: 'w', v: 1201 }] }, { events: [{ k: 'h', v: 'a' }] },
    { events: [{ k: 'key', n: 'win' }] }, { events: [{ k: 'key', n: 'ctrl+alt+del' }] }, { events: [{ k: 'key' }] },
    { events: [{ k: 't', s: '' }] }, { events: [{ k: 't', s: 'a'.repeat(201) }] }, { events: [{ k: 't', s: 'a\u0007b' }] }, { events: [{ k: 't', s: 'a\u2028b' }] }, { events: [{ k: 't', s: '\ud800' }] }, { events: [{ k: 't', s: 5 }] },
    { events: [{ k: 'x' }] }, { events: [null] }, { events: [[]] },
  ];
  for (const b of bad) assert.equal(parseEvents(b), null, JSON.stringify(b));
  assert.ok(!KEYS.includes('win') && KEYS.includes('alt+f4'));
  // \t e \n valem; o resto é recusado
  assert.ok(parseEvents({ events: [{ k: 't', s: 'a\tb\nc' }] }));
});

test('estado do PC ganha touchpad (o ajuste), só booleano true', () => {
  const base = { cpu: 1, ram: 1, volume: 1 };
  assert.equal(normalizePcState({ ...base, touchpad: true }).touchpad, true);
  for (const bad of [undefined, 'sim', 1, null, {}]) assert.equal(normalizePcState({ ...base, touchpad: bad }).touchpad, false, JSON.stringify(bad));
});

test('começar, mandar eventos na ordem, parar; o texto digitado nunca vai ao log', async () => {
  const t = await setup();
  try {
    const s = await t.start();
    assert.equal(s.status, 200);
    assert.ok(s.json.until > Date.now());
    assert.ok(await waitFor(() => t.opened() === 1));
    assert.ok(fs.existsSync(path.join(t.env.paths.dir, 'entrada.ativa')));
    const SEGREDO = 'minha-senha-123';
    const r = await t.send({ seq: 1, events: [{ k: 'm', x: 10, y: 4 }, { k: 'c', b: 'l' }, { k: 't', s: SEGREDO }, { k: 'key', n: 'enter' }] });
    assert.equal(r.status, 204);
    const cmds = t.cmds();
    assert.deepEqual([cmds[0], cmds[1], cmds[3]], ['m 10 4', 'c l', 'k enter']);
    assert.equal(Buffer.from(cmds[2].slice(2), 'base64').toString(), SEGREDO);
    const log = t.bridgeLog();
    assert.ok(!log.includes(SEGREDO) && !log.includes(Buffer.from(SEGREDO).toString('base64')), 'texto digitado fora do log');
    assert.match(log, /toque: aberta/);
    assert.equal((await t.stop()).status, 200);
    assert.ok(!fs.existsSync(path.join(t.env.paths.dir, 'entrada.ativa')));
    assert.match(t.bridgeLog(), /toque: encerrada \(celular\)/);
    assert.equal((await t.send({ events: [{ k: 'c', b: 'l' }] })).status, 409, 'sem sessão = parada');
  } finally {
    await t.close();
  }
});

test('formato ruim = 400 e nada chega ao injetor; sem aparelho pareado = 401', async () => {
  const t = await setup();
  try {
    await t.start();
    for (const body of [{}, { events: [] }, { events: [{ k: 'key', n: 'win' }] }, { events: [{ k: 'm', x: 999, y: 0 }] }]) {
      const r = await t.send(body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.equal(r.json.error, 'valor');
    }
    assert.deepEqual(t.cmds(), []);
    const anon = await raw(t.env, null, { method: 'POST', url: '/api/input', body: { events: [{ k: 'c', b: 'l' }] } });
    assert.equal(anon.status, 401);
    const get = await raw(t.env, t.token, { url: '/api/input' });
    assert.equal(get.status, 405);
  } finally {
    await t.close();
  }
});

test('recusas do host viram o erro certo e o injetor nem abre', async () => {
  const cases = [['modulo', 409, 'toque-desligado'], ['jogo', 409, 'jogo'], ['falhou', 409, 'falhou'], ['limite', 429, 'limite']];
  for (const [erro, status, error] of cases) {
    const t = await setup({ host: { refuse: erro } });
    try {
      const r = await t.start();
      assert.deepEqual([r.status, r.json.error], [status, error], erro);
      assert.equal(t.opened(), 0);
    } finally {
      await t.close();
    }
  }
});

test('o injetor recusa de novo: anti-cheat, pedido, ritmo, PC bloqueado; mouse ou teclado do PC encerram', async () => {
  const t = await setup();
  try {
    await t.start();
    const ev = { events: [{ k: 'c', b: 'l' }] };
    t.mode('nega-anticheat');
    let r = await t.send(ev);
    assert.deepEqual([r.status, r.json.error], [409, 'jogo']);
    t.mode('nega-pedido');
    r = await t.send(ev);
    assert.deepEqual([r.status, r.json.error], [400, 'valor']);
    t.mode('limite');
    r = await t.send(ev);
    assert.deepEqual([r.status, r.json.error], [429, 'ritmo']);
    t.mode('travado');
    r = await t.send(ev);
    assert.deepEqual([r.status, r.json.error], [409, 'bloqueada']);
    t.mode('ok');
    assert.equal((await t.send(ev)).status, 204, 'a sessão continua depois dessas recusas');
    t.mode('fisico');
    r = await t.send(ev);
    assert.deepEqual([r.status, r.json.error], [409, 'fisico']);
    assert.match(t.bridgeLog(), /toque: encerrada \(mouse ou teclado do PC\)/);
    assert.equal((await t.send(ev)).json.error, 'parada');
  } finally {
    await t.close();
  }
});

test('um aparelho por vez: o segundo recebe ocupada', async () => {
  const t = await setup();
  try {
    await t.start();
    const other = await pairDevice(t.env, 'Outro');
    const r = await raw(t.env, other.token, { method: 'POST', url: '/api/input/start', body: {} });
    assert.deepEqual([r.status, r.json.error], [409, 'ocupada']);
    const s = await raw(t.env, other.token, { method: 'POST', url: '/api/input', body: { events: [{ k: 'c', b: 'l' }] } });
    assert.deepEqual([s.status, s.json.error], [409, 'ocupada']);
    assert.equal(t.opened(), 1);
  } finally {
    await t.close();
  }
});

test('entrada.ativa apagado no PC (Parar, jogo, mouse) encerra no próximo comando e no tick', async () => {
  const t = await setup();
  try {
    await t.start();
    fs.rmSync(path.join(t.env.paths.dir, 'entrada.ativa'), { force: true });
    const r = await t.send({ events: [{ k: 'c', b: 'l' }] });
    assert.deepEqual([r.status, r.json.error], [409, 'parada']);
    assert.match(t.bridgeLog(), /toque: encerrada \(cortada no PC\)/);
    assert.deepEqual(t.cmds(), []);
  } finally {
    await t.close();
  }
});

test('ociosidade e prazo encerram a sessão', async () => {
  const t = await setup({ inputOptions: { idleMs: 250 } });
  try {
    await t.start();
    assert.equal((await t.send({ events: [{ k: 'c', b: 'l' }] })).status, 204);
    assert.ok(await waitFor(() => /toque: encerrada \(ocioso\)/.test(t.bridgeLog()), 3000));
    assert.ok(await waitFor(() => t.state.session === null), 'o host foi avisado (input.stop)');
    assert.equal((await t.send({ events: [{ k: 'c', b: 'l' }] })).json.error, 'parada');
  } finally {
    await t.close();
  }
  const u = await setup({ host: { sessionMs: 300 } });
  try {
    await u.start();
    await sleep(450);
    const r = await u.send({ events: [{ k: 'c', b: 'l' }] });
    assert.deepEqual([r.status, r.json.error], [409, 'parada']);
    assert.match(u.bridgeLog(), /toque: encerrada \(prazo\)/);
  } finally {
    await u.close();
  }
});

test('injetor que não responde ou cai: 502 e a sessão fecha', async () => {
  const t = await setup({ inputOptions: { inputTimeoutMs: 300 } });
  try {
    await t.start();
    t.mode('mudo');
    const r = await t.send({ events: [{ k: 'c', b: 'l' }] });
    assert.deepEqual([r.status, r.json.error], [502, 'captura']);
    assert.match(t.bridgeLog(), /toque: encerrada \(injetor sem resposta\)/);
  } finally {
    await t.close();
  }
});

test('ritmo da ponte: mais de 250 eventos em 1 s = 429 sem gravar', async () => {
  // relógio parado na mão do teste: com o relógio de verdade, a máquina ocupada espalhava os 6 lotes por mais de 1 s e a conta mudava
  let clock = Date.now();
  const t = await setup({ inputOptions: { now: () => clock } });
  try {
    await t.start();
    const lote = { events: Array.from({ length: 64 }, (_, i) => ({ k: 'c', b: i % 2 ? 'l' : 'r' })) };
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await t.send(lote)).status);
    assert.deepEqual(statuses, [204, 204, 204, 429, 429, 429], '3 lotes de 64 = 192 cabem; o 4º (256) não');
    clock += 1000;
    assert.equal((await t.send(lote)).status, 204, '1 s depois volta a aceitar: os recusados não contaram');
  } finally {
    await t.close();
  }
});

test('o injetor de verdade é aberto com a sessão, o pai e a pasta de dados', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'input.js'), 'utf8');
  assert.ok(text.includes("'entrada.ps1'") && text.includes('spawnPowerShell'));
  assert.ok(!/console\.|\.write\(.*text/.test(text.replace(/\/\/.*$/gm, '')), 'nada de console nem de log com texto');
});
