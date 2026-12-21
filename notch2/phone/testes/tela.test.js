// Celular › Ver a tela do PC (parte 6): rotas /api/screen/*, sessão presa a um aparelho, autorização pelo host (tela.ativa), capturador falso
// (fixtures/capturador-falso.js, o mesmo protocolo do tela.ps1), um quadro por consulta (200/204/409), piso de 300 ms, ociosidade, prazo, cortes e
// nada de imagem no disco nem no log. Ponte de verdade numa porta aleatória de 127.0.0.1, pasta temporária, Tailscale falso e HOST FALSO
// (grava o tela.ativa como o screen-share.ps1). Sem rede, sem notch, sem captura de tela.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { boot, asOwner, bearer, pairDevice, call, fakeApiHost, sleep, cleanup } = require('./ajuda');
const { normalizePcState } = require('../actions');
const { parseInput, KEYS, SIMPLE_KEYS, COMBO_KEYS } = require('../screen');
const { CSP_BASE } = require('../cors');

const FAKE = path.join(__dirname, 'fixtures', 'capturador-falso.js');
const SERVER_TEXT = fs.readFileSync(path.join(__dirname, '..', 'screen.js'), 'utf8');

/** Capturador falso no lugar do powershell.exe */
const spawnFake = ({ session, dataDir }) => spawn(process.execPath, [FAKE, '-Sessao', session, '-Dados', dataDir], { stdio: ['pipe', 'pipe', 'ignore'] });
/** Capturador falso com quadro devagar (FALSO_ATRASO_MS): o quadro e o controle não podem se misturar */
const spawnSlowFake = ({ session, dataDir }) => spawn(process.execPath, [FAKE, '-Sessao', session, '-Dados', dataDir], { env: { ...process.env, FALSO_ATRASO_MS: '150' }, stdio: ['pipe', 'pipe', 'ignore'] });

const isUp = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function waitFor(cond, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return true;
    await sleep(25);
  }
  return Boolean(await cond());
}

/** GET com o corpo em bytes (o `request` da ajuda lê texto) */
function raw(env, token, { method = 'GET', url, body, headers = {} }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: env.port, method, path: url, headers: { Host: `127.0.0.1:${env.port}`, ...asOwner(token ? bearer(token) : {}), ...(payload ? { 'Content-Type': 'application/json' } : {}), ...headers }, setHost: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try {
          json = JSON.parse(buf.toString('utf8'));
        } catch {
          // JPEG ou vazio
        }
        resolve({ status: res.statusCode, headers: res.headers, buf, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** Host falso: faz o que o screen-share.ps1 faz com o tela.ativa e responde como a API local */
function screenHost(env, state = {}) {
  const file = path.join(env.paths.dir, 'tela.ativa');
  state.screens = state.screens ?? 2;
  state.sessionMs = state.sessionMs ?? 300000;
  const write = (session, screen, until) => {
    fs.mkdirSync(env.paths.dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ v: 1, sessao: session, tela: screen, inicio: new Date().toISOString(), ate: new Date(until).toISOString(), controle: Boolean(state.control) }));
  };
  return async (req) => {
    state.log = state.log || [];
    state.log.push(req);
    if (state.refuse && req.acao !== 'screen.stop') return { ok: false, erro: state.refuse };
    if (state.silent) return null; // não responde: a ponte tem que desistir
    if (req.acao === 'screen.start') {
      state.session = state.badSession ?? crypto.randomBytes(8).toString('hex');
      state.until = Date.now() + state.sessionMs;
      state.screen = req.valor;
      state.control = false; // toda sessão começa só vendo
      write(state.session, req.valor, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: req.valor, controle: false } };
    }
    if (req.acao === 'screen.control') {
      if (!state.session) return { ok: false, erro: 'falhou' };
      if (req.valor === 1 && state.controlOff) return { ok: false, erro: 'controle' }; // o ajuste "controlar a tela" está desligado
      state.control = req.valor === 1;
      write(state.session, state.screen, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: state.screen, controle: state.control } };
    }
    if (req.acao === 'screen.renew') {
      if (!state.session) return { ok: false, erro: 'falhou' };
      state.until = Date.now() + state.sessionMs; // mesma sessão, prazo novo
      write(state.session, state.screen, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: state.screen, controle: Boolean(state.control) } };
    }
    if (req.acao === 'screen.switch') {
      if (!state.session) return { ok: false, erro: 'falhou' };
      state.screen = req.valor;
      write(state.session, req.valor, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: req.valor, controle: Boolean(state.control) } };
    }
    if (req.acao === 'screen.stop') {
      state.session = null;
      fs.rmSync(file, { force: true });
      return { ok: true };
    }
    return { ok: true };
  };
}

/** Sobe a ponte com host falso, capturador falso e um aparelho pareado */
async function setup({ screenOptions = {}, host = {}, boots = {} } = {}) {
  const env = await boot({ actionWaitMs: 600, stateCacheMs: 40, screenOptions: { spawnCapturer: spawnFake, ...screenOptions }, ...boots });
  const dev = await pairDevice(env);
  const state = host;
  const api = fakeApiHost(env, screenHost(env, state));
  const t = {
    env,
    state,
    token: dev.token,
    deviceId: dev.deviceId,
    api,
    start: (body = {}) => raw(env, dev.token, { method: 'POST', url: '/api/screen/start', body }),
    sw: (body) => raw(env, dev.token, { method: 'POST', url: '/api/screen/switch', body }),
    renew: () => raw(env, dev.token, { method: 'POST', url: '/api/screen/renew', body: {} }),
    stop: () => raw(env, dev.token, { method: 'POST', url: '/api/screen/stop', body: {} }),
    frame: () => raw(env, dev.token, { url: '/api/screen/frame' }),
    control: (on) => raw(env, dev.token, { method: 'POST', url: '/api/screen/control', body: { on } }),
    input: (body) => raw(env, dev.token, { method: 'POST', url: '/api/screen/input', body }),
    mode: (m) => fs.writeFileSync(path.join(env.base, 'falso-modo.txt'), m),
    ctlMode: (m) => fs.writeFileSync(path.join(env.base, 'falso-controle.txt'), m),
    /** o que o capturador recebeu como controle (uma linha por pedido) */
    inputs: () => {
      try {
        return fs.readFileSync(path.join(env.base, 'falso-pedidos.log'), 'utf8').split('\n').filter((l) => l.startsWith('controle ')).map((l) => l.slice(9));
      } catch {
        return [];
      }
    },
    pids: () => {
      try {
        return [...fs.readFileSync(path.join(env.base, 'falso-pedidos.log'), 'utf8').matchAll(/aberto sessao=(\w+) pid=(\d+)/g)].map((m) => ({ session: m[1], pid: Number(m[2]) }));
      } catch {
        return [];
      }
    },
    requests: () => {
      try {
        return fs.readFileSync(path.join(env.base, 'falso-pedidos.log'), 'utf8').split('\n').filter((l) => l.startsWith('pedido ')).map((l) => l.slice(7));
      } catch {
        return [];
      }
    },
    hostCalls: () => (state.log || []).map((r) => `${r.acao}${r.valor === null || r.valor === undefined ? '' : `=${r.valor}`}`),
    logText: () => fs.readFileSync(env.paths.log, 'utf8'),
    done: () => {
      api.stop();
      for (const p of t.pids()) {
        try {
          process.kill(p.pid);
        } catch {
          // já saiu
        }
      }
      cleanup(env);
    },
  };
  return t;
}

const JPEG_OK = (buf) => buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9;

test('sem Bearer = 401; sem dono = 403; método errado = 405; em todas as rotas da tela', async () => {
  const t = await setup();
  try {
    for (const [method, url] of [['POST', '/api/screen/start'], ['POST', '/api/screen/switch'], ['POST', '/api/screen/control'], ['POST', '/api/screen/renew'], ['POST', '/api/screen/input'], ['POST', '/api/screen/stop'], ['GET', '/api/screen/frame']]) {
      const noBearer = await raw(t.env, null, { method, url, body: method === 'POST' ? {} : undefined });
      assert.equal(noBearer.status, 401, `${method} ${url} sem Bearer`);
      const noOwner = await raw(t.env, null, { method, url, headers: { Authorization: `Bearer ${t.token}`, 'Tailscale-User-Login': 'outro@example.com' } });
      assert.equal(noOwner.status, 403, `${method} ${url} sem dono`);
    }
    assert.equal((await raw(t.env, t.token, { method: 'POST', url: '/api/screen/frame', body: {} })).status, 405);
    assert.equal((await raw(t.env, t.token, { method: 'GET', url: '/api/screen/start' })).status, 405);
    assert.equal((await raw(t.env, t.token, { method: 'GET', url: '/api/screen/control' })).status, 405);
    assert.equal((await raw(t.env, t.token, { method: 'GET', url: '/api/screen/input' })).status, 405);
    assert.equal((await raw(t.env, t.token, { method: 'GET', url: '/api/screen/outra' })).status, 404);
    assert.deepEqual(t.pids(), [], 'nada autorizado = nenhum capturador aberto');
    assert.deepEqual(t.hostCalls(), [], 'e nada foi pedido ao host');
  } finally {
    t.done();
  }
});

test('start: pede screen.start ao host (valor 0 por padrão), abre o capturador com a sessão do host e devolve prazo, telas e tela', async () => {
  const t = await setup();
  try {
    const r = await t.start();
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.json).sort(), ['control', 'screen', 'screens', 'until']);
    assert.equal(r.json.control, false, 'toda sessão começa só vendo');
    assert.equal(r.json.screen, 0);
    assert.equal(r.json.screens, 2);
    assert.ok(Math.abs(r.json.until - (Date.now() + 300000)) < 5000, 'prazo de 5 min vindo do host');
    assert.deepEqual(t.hostCalls(), ['screen.start=0']);
    assert.deepEqual(t.api.requests[0], { formato: 1, acao: 'screen.start', valor: 0, origem: 'celular' });
    assert.equal(t.api.requests.length, 1);
    assert.ok(await waitFor(() => t.pids().length === 1), 'capturador aberto');
    assert.equal(t.pids()[0].session, t.state.session, 'com a sessão que o host gravou no tela.ativa');
    // tela escolhida
    const second = await t.start({ screen: 1 });
    assert.equal(second.json.screen, 1);
    assert.equal(t.api.requests[1].valor, 1);
    // valores ruins
    for (const bad of [{ screen: -1 }, { screen: 4 }, { screen: 1.5 }, { screen: '1' }, { screen: null }, { screen: [] }, []]) {
      const r2 = await t.start(bad);
      assert.equal(r2.status, 400, JSON.stringify(bad));
      assert.deepEqual(r2.json, { error: 'valor' });
    }
    assert.equal(t.api.requests.length, 2, 'valor ruim nem chega ao host');
  } finally {
    t.done();
  }
});

test('frame: um JPEG por consulta com no-store, igual = 204, bloqueado = 409, erro = 502, e o pedido ao capturador leva tela, lado 1280 e qualidade 55', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start({ screen: 1 });
    const a = await t.frame();
    assert.equal(a.status, 200);
    assert.equal(a.headers['content-type'], 'image/jpeg');
    assert.equal(a.headers['cache-control'], 'no-store');
    assert.equal(Number(a.headers['content-length']), a.buf.length);
    assert.ok(JPEG_OK(a.buf), 'começa com FFD8 e termina com FFD9');
    const b = await t.frame();
    assert.notDeepEqual(a.buf, b.buf, 'quadros diferentes');
    assert.deepEqual(t.requests().slice(0, 2), ['f 1 1280 55', 'f 1 1280 55']);

    t.mode('igual');
    const same = await t.frame();
    assert.equal(same.status, 204);
    assert.equal(same.buf.length, 0);
    t.mode('bloqueado');
    const lock = await t.frame();
    assert.equal(lock.status, 409);
    assert.deepEqual(lock.json, { error: 'bloqueada' });
    assert.ok(await t.pids().length, 'PC bloqueado não encerra a sessão');
    t.mode('erro');
    const bad = await t.frame();
    assert.equal(bad.status, 502);
    assert.deepEqual(bad.json, { error: 'captura' });
    t.mode('jpeg');
    assert.equal((await t.frame()).status, 200, 'e a sessão continua depois do erro');
  } finally {
    t.done();
  }
});

test('frame sem sessão = 409 parada; quadro nenhum fica no disco nem no log; log sem bytes, sessão nem valores', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    assert.deepEqual((await t.frame()).json, { error: 'parada' });
    await t.start();
    const frames = [];
    for (let i = 0; i < 4; i++) frames.push((await t.frame()).buf);
    await t.stop();
    // nenhuma imagem em lugar nenhum da pasta de dados
    const all = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else all.push(full);
      }
    };
    walk(t.env.base);
    assert.deepEqual(all.filter((f) => /\.(jpe?g|png|bmp|gif|webp)$/i.test(f)), [], 'nenhuma imagem no disco');
    for (const f of all.filter((n) => !n.endsWith('falso-pedidos.log') && !n.endsWith('falso-modo.txt'))) {
      const bytes = fs.readFileSync(f);
      for (const frame of frames) assert.ok(!bytes.includes(frame.subarray(0, 24)), `${path.basename(f)} não guarda pedaço de quadro`);
    }
    const log = t.logText();
    assert.match(log, /tela: aberta/);
    assert.match(log, /tela: encerrada \(celular\)/);
    assert.ok(!/quadro-|ffd8|\bsessao\b/i.test(log), 'log sem bytes de imagem');
    assert.ok(!log.includes(t.state.session || 'x'.repeat(16)), 'log sem a sessão');
    assert.ok(!log.includes(t.token), 'log sem token');
  } finally {
    t.done();
  }
});

test('piso de 300 ms entre capturas e um quadro em andamento por vez', async () => {
  const t = await setup(); // floorMs padrão: 300
  try {
    await t.start();
    const first = await t.frame();
    assert.equal(first.status, 200);
    const t0 = Date.now();
    const second = await t.frame();
    const spent = Date.now() - t0;
    assert.equal(second.status, 200);
    assert.ok(spent >= 250, `o 2º quadro esperou o piso (levou ${spent} ms)`);
    // dois pedidos juntos: um passa, o outro vê "ocupado"
    const [x, y] = await Promise.all([t.frame(), t.frame()]);
    assert.deepEqual([x.status, y.status].sort(), [200, 429]);
    assert.deepEqual([x, y].find((r) => r.status === 429).json, { error: 'ocupado' });
  } finally {
    t.done();
  }
});

test('um aparelho por vez: outro recebe ocupada em start, switch, stop e frame; o mesmo aparelho pode abrir sessão nova', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    const other = await pairDevice(t.env, 'Outro');
    const asOther = (opts) => raw(t.env, other.token, opts);
    const first = await t.start();
    assert.equal(first.status, 200);
    const firstSession = t.state.session;
    for (const [method, url, body] of [['POST', '/api/screen/start', {}], ['POST', '/api/screen/switch', { screen: 1 }], ['POST', '/api/screen/control', { on: true }], ['POST', '/api/screen/input', { kind: 'key', key: 'tab' }], ['POST', '/api/screen/stop', {}], ['GET', '/api/screen/frame']]) {
      const r = await asOther({ method, url, body });
      assert.equal(r.status, 409, `${method} ${url}`);
      assert.deepEqual(r.json, { error: 'ocupada' });
    }
    assert.equal(t.api.requests.length, 1, 'o outro aparelho não chegou ao host');
    assert.equal((await t.frame()).status, 200, 'e a sessão do dono segue');
    // "Continuar vendo": o mesmo aparelho abre outra; a anterior sai
    const again = await t.start();
    assert.equal(again.status, 200);
    assert.notEqual(t.state.session, firstSession, 'sessão nova com aviso novo');
    assert.ok(await waitFor(() => t.pids().length === 2));
    const [old, fresh] = t.pids();
    assert.ok(await waitFor(() => !isUp(old.pid)), 'o capturador antigo foi encerrado');
    assert.ok(isUp(fresh.pid));
    // depois de parar, o outro aparelho pode abrir
    await t.stop();
    assert.equal((await asOther({ method: 'POST', url: '/api/screen/start', body: {} })).status, 200);
  } finally {
    t.done();
  }
});

test('switch: pede screen.switch ao host, mantém o prazo, o capturador passa a pedir a tela nova; sem sessão = parada', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    assert.deepEqual((await t.sw({ screen: 1 })).json, { error: 'parada' });
    const first = await t.start();
    const r = await t.sw({ screen: 1 });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { until: first.json.until, screens: 2, screen: 1, control: false });
    assert.equal(t.api.requests[1].acao, 'screen.switch');
    await t.frame();
    assert.equal(t.requests().pop(), 'f 1 1280 55');
    for (const bad of [{}, { screen: 9 }, { screen: '1' }, null, []]) assert.equal((await t.sw(bad)).status, 400, JSON.stringify(bad));
    // tela que o host não conhece
    t.state.screens = 1;
    t.state.refuse = 'falhou';
    const refused = await t.sw({ screen: 1 });
    assert.equal(refused.status, 409);
    assert.deepEqual(refused.json, { error: 'falhou' });
  } finally {
    t.done();
  }
});

test('renew: sem sessão = parada; com sessão pede screen.renew, estende o prazo sem fechar nem reabrir o capturador, mantém tela e controle; o host recusa = status traduzido', async () => {
  const t = await setup({ host: { sessionMs: 1500 }, screenOptions: { floorMs: 0 } });
  try {
    assert.deepEqual((await t.renew()).json, { error: 'parada' });
    assert.deepEqual(t.hostCalls(), [], 'sem sessão nada vai ao host');
    const first = await t.start({ screen: 1 });
    assert.ok(await waitFor(() => t.pids().length === 1), 'capturador aberto');
    const pid = t.pids()[0].pid;
    await t.control(true);
    t.state.sessionMs = 300000;
    const r = await t.renew();
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.json).sort(), ['control', 'screen', 'screens', 'until']);
    assert.ok(r.json.until > first.json.until + 100000, 'prazo novo');
    assert.equal(r.json.screen, 1);
    assert.equal(r.json.control, true);
    assert.deepEqual(t.api.requests.pop(), { formato: 1, acao: 'screen.renew', valor: null, origem: 'celular' });
    // passado o prazo antigo a sessão continua: o mesmo capturador, a mesma imagem
    await new Promise((resolve) => setTimeout(resolve, 1700));
    assert.ok(isUp(pid), 'o capturador é o mesmo e continua');
    assert.equal(t.pids().length, 1, 'nenhum capturador novo');
    assert.equal((await t.frame()).status, 200);
    assert.doesNotMatch(t.logText(), /tela: encerrada/);
    assert.match(t.logText(), /tela tela: renovada|tela: renovada/);
    // recusas do host
    for (const [erro, status, error] of [['limite', 429, 'limite'], ['jogo', 409, 'jogo'], ['modulo', 409, 'tela-desligada']]) {
      t.state.refuse = erro;
      const refused = await t.renew();
      assert.equal(refused.status, status, erro);
      assert.deepEqual(refused.json, { error });
    }
    t.state.refuse = null;
    assert.equal((await t.frame()).status, 200, 'recusar a renovação não derruba a sessão');
  } finally {
    t.done();
  }
});

test('stop: avisa o host (screen.stop), mata o capturador e a seguinte consulta vê parada; parar de novo também é 200', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    assert.ok(await waitFor(() => t.pids().length === 1));
    const pid = t.pids()[0].pid;
    const r = await t.stop();
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true });
    assert.ok(t.hostCalls().includes('screen.stop'));
    assert.ok(await waitFor(() => !isUp(pid)), 'capturador encerrado');
    assert.deepEqual((await t.frame()).json, { error: 'parada' });
    assert.equal((await t.stop()).status, 200);
  } finally {
    t.done();
  }
});

test('o host recusa: cada motivo vira o status certo e o capturador nem abre', async () => {
  const cases = [
    ['modulo', 409, 'tela-desligada'],
    ['jogo', 409, 'jogo'],
    ['falhou', 409, 'falhou'],
    ['desligada', 409, 'desligada'],
    ['limite', 429, 'limite'],
    ['velho', 504, 'velho'],
    ['estranho', 502, 'host'],
  ];
  const t = await setup();
  try {
    for (const [hostError, status, error] of cases) {
      t.state.refuse = hostError;
      const r = await t.start();
      assert.equal(r.status, status, hostError);
      assert.deepEqual(r.json, { error }, hostError);
    }
    assert.deepEqual(t.pids(), [], 'recusado = nenhum capturador');
    // o host não responde: a ponte desiste
    t.state.refuse = null;
    t.state.silent = true;
    const r = await t.start();
    assert.equal(r.status, 504);
    assert.deepEqual(r.json, { error: 'sem-resposta' });
  } finally {
    t.done();
  }
});

test('resposta do host fora do formato: 502 host, o host é mandado parar e nenhum capturador abre', async () => {
  const t = await setup({ host: { badSession: '../../x' } });
  try {
    const r = await t.start();
    assert.equal(r.status, 502);
    assert.deepEqual(r.json, { error: 'host' });
    assert.deepEqual(t.pids(), []);
    assert.ok(await waitFor(() => t.hostCalls().includes('screen.stop')), 'o host foi mandado parar');
  } finally {
    t.done();
  }
});

test('notch fechado = fechado; Modo Jogo = jogo sem nem perguntar ao host', async () => {
  const t = await setup();
  try {
    fs.writeFileSync(path.join(t.env.base, 'modo-jogo.ativo'), '');
    const game = await t.start();
    assert.equal(game.status, 409);
    assert.deepEqual(game.json, { error: 'jogo' });
    assert.equal(t.api.requests.length, 0);
    fs.rmSync(path.join(t.env.base, 'modo-jogo.ativo'));
    fs.rmSync(t.env.paths.heartbeat);
    const closed = await t.start();
    assert.equal(closed.status, 409);
    assert.deepEqual(closed.json, { error: 'fechado' });
    assert.equal(t.api.requests.length, 0);
  } finally {
    t.done();
  }
});

test('o host corta (tela.ativa apagado, Modo Jogo, STOP do capturador): a consulta seguinte é parada e o capturador morre', async () => {
  // 1. tela.ativa apagado
  let t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    assert.equal((await t.frame()).status, 200);
    const pid = t.pids()[0].pid;
    fs.rmSync(path.join(t.env.paths.dir, 'tela.ativa'));
    assert.deepEqual((await t.frame()).json, { error: 'parada' });
    assert.ok(await waitFor(() => !isUp(pid)), 'capturador morto');
    assert.match(t.logText(), /tela: encerrada \(cortada no PC\)/);
    assert.deepEqual((await t.frame()).json, { error: 'parada' });
  } finally {
    t.done();
  }
  // 2. Modo Jogo ligado no meio
  t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    fs.writeFileSync(path.join(t.env.base, 'modo-jogo.ativo'), '');
    assert.deepEqual((await t.frame()).json, { error: 'parada' });
  } finally {
    t.done();
  }
  // 3. o capturador diz STOP (vencido ou apagado do ponto de vista dele)
  t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    t.mode('parar');
    assert.deepEqual((await t.frame()).json, { error: 'parada' });
    assert.match(t.logText(), /tela: encerrada \(capturador parou\)/);
    assert.deepEqual((await t.frame()).json, { error: 'parada' });
  } finally {
    t.done();
  }
});

test('a ponte percebe sozinha o tela.ativa apagado e o prazo (tick), sem esperar o celular', async () => {
  const t = await setup({ host: { sessionMs: 900 }, screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    assert.ok(await waitFor(() => t.pids().length === 1), 'capturador aberto');
    const pid = t.pids()[0].pid;
    assert.equal((await t.frame()).status, 200);
    assert.ok(await waitFor(() => !isUp(pid), 3000), 'passado o prazo o capturador sai sozinho');
    assert.match(t.logText(), /tela: encerrada \(prazo\)/);
    assert.deepEqual((await t.frame()).json, { error: 'parada' });
  } finally {
    t.done();
  }
  const t2 = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t2.start();
    assert.ok(await waitFor(() => t2.pids().length === 1), 'capturador aberto');
    const pid = t2.pids()[0].pid;
    fs.rmSync(path.join(t2.env.paths.dir, 'tela.ativa'));
    assert.ok(await waitFor(() => !isUp(pid), 3000), 'sem tela.ativa o capturador sai (o tick da ponte o mata)');
    assert.match(t2.logText(), /tela: encerrada \(cortada no PC\)/);
  } finally {
    t2.done();
  }
});

test('ociosidade: sem pedir quadro a sessão acaba, o host é mandado parar e o capturador sai', async () => {
  const t = await setup({ screenOptions: { floorMs: 0, idleMs: 300 } });
  try {
    await t.start();
    assert.equal((await t.frame()).status, 200);
    const pid = t.pids()[0].pid;
    assert.ok(await waitFor(() => !isUp(pid), 3000));
    assert.ok(await waitFor(() => t.hostCalls().includes('screen.stop')), 'o host recebeu screen.stop (o aviso do notch some)');
    assert.match(t.logText(), /tela: encerrada \(ocioso\)/);
    assert.deepEqual((await t.frame()).json, { error: 'parada' });
    assert.equal(fs.existsSync(path.join(t.env.paths.dir, 'tela.ativa')), false, 'o host (falso) apagou o arquivo');
  } finally {
    t.done();
  }
});

test('quem pede quadro dentro do prazo de ociosidade mantém a sessão viva', async () => {
  const t = await setup({ screenOptions: { floorMs: 0, idleMs: 400 } });
  try {
    await t.start();
    for (let i = 0; i < 6; i++) {
      assert.equal((await t.frame()).status, 200);
      await sleep(120);
    }
    assert.ok(t.state.session, 'host não foi mandado parar');
    assert.ok(!t.hostCalls().includes('screen.stop'));
  } finally {
    t.done();
  }
});

test('capturador mudo = 502 e é morto; o próximo pedido abre outro; caindo sempre, a sessão acaba depois de 3 aberturas', async () => {
  const t = await setup({ screenOptions: { floorMs: 0, frameTimeoutMs: 250 } });
  try {
    await t.start();
    t.mode('mudo');
    const silent = await t.frame();
    assert.equal(silent.status, 502);
    assert.deepEqual(silent.json, { error: 'captura' });
    assert.ok(await waitFor(() => !isUp(t.pids()[0].pid)), 'o mudo foi morto');
    t.mode('jpeg');
    assert.equal((await t.frame()).status, 200, 'abriu outro e voltou');
    assert.equal(t.pids().length, 2);
    // cai a cada pedido: 3 reaberturas e acabou
    t.mode('cair');
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await t.frame()).status);
    assert.ok(statuses.every((s) => s === 502 || s === 409), statuses.join(','));
    assert.ok(await waitFor(() => t.hostCalls().includes('screen.stop')), 'o host foi mandado parar');
    assert.match(t.logText(), /tela: encerrada \(capturador caiu\)/);
    assert.ok(t.pids().length <= 1 + 1 + 3, `no máximo ${t.pids().length} aberturas`);
  } finally {
    t.done();
  }
});

test('a ponte saindo mata o capturador', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    assert.ok(await waitFor(() => t.pids().length === 1));
    const pid = t.pids()[0].pid;
    t.env.bridge.stop();
    assert.ok(await waitFor(() => !isUp(pid)), 'capturador encerrado junto com a ponte');
  } finally {
    t.done();
  }
});

test('CSP libera blob: nas imagens (o quadro vira URL local na PWA) e continua só com a própria origem', async () => {
  assert.match(CSP_BASE, /img-src 'self' data: blob:;/);
  assert.ok(!/img-src[^;]*\*/.test(CSP_BASE) && !/img-src[^;]*https?:/.test(CSP_BASE), 'nada de imagem de servidor de fora');
  const t = await setup();
  try {
    const r = await raw(t.env, t.token, { url: '/api/health' });
    assert.match(String(r.headers['content-security-policy']), /img-src 'self' data: blob:/);
  } finally {
    t.done();
  }
});

test('estado do PC ganha screen { enabled, count, control } (ajustes verTela e controlarTela e quantas telas), conferido campo a campo', () => {
  const base = { cpu: 1, ram: 2, volume: 3 };
  assert.deepEqual(normalizePcState({ ...base, verTela: true, telas: 2 }).screen, { enabled: true, count: 2, control: false });
  assert.deepEqual(normalizePcState(base).screen, { enabled: false, count: 1, control: false }, 'host antigo: desligado e 1 tela');
  assert.deepEqual(normalizePcState({ ...base, verTela: 'sim', telas: 99 }).screen, { enabled: false, count: 1, control: false });
  assert.deepEqual(normalizePcState({ ...base, verTela: true, telas: 1.5 }).screen, { enabled: true, count: 1, control: false });
  assert.deepEqual(normalizePcState({ ...base, verTela: true, telas: 4 }).screen, { enabled: true, count: 4, control: false });
  // controlar: só o booleano true e só com o "ver a tela" também ligado
  assert.equal(normalizePcState({ ...base, verTela: true, controlarTela: true }).screen.control, true);
  assert.equal(normalizePcState({ ...base, verTela: false, controlarTela: true }).screen.control, false, 'sem ver a tela não controla');
  for (const bad of ['sim', 1, null, {}, []]) assert.equal(normalizePcState({ ...base, verTela: true, controlarTela: bad }).screen.control, false, JSON.stringify(bad));
});

test('a ponte abre o capturador de verdade como o plano manda (powershell 5.1, janela escondida, stderr descartado, pai = a ponte) e nada vai ao disco', () => {
  assert.match(SERVER_TEXT, /WindowsPowerShell[\s\S]{0,40}v1\.0[\s\S]{0,20}powershell\.exe/);
  assert.match(SERVER_TEXT, /'-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File'/);
  assert.match(SERVER_TEXT, /windowsHide: true/);
  assert.match(SERVER_TEXT, /stdio: \['pipe', 'pipe', 'ignore'\]/);
  assert.match(SERVER_TEXT, /'-Pai', String\(process\.pid\)/);
  assert.ok(!/writeFile|createWriteStream|appendFile|\.jpg|\.png|\.bmp/.test(SERVER_TEXT), 'screen.js não grava arquivo nem fala de imagem em disco');
});

// ---------- Controlar a tela do PC (mouse e teclado) ----------

test('parseInput: formato de cada tipo, coordenadas 0 a 1 viram 0 a 10000, lista fixa de teclas, texto sem caractere de controle', () => {
  assert.deepEqual(parseInput({ kind: 'move', x: 0.5, y: 0.25 }), { lines: ['m 5000 2500'], weight: 1 });
  assert.deepEqual(parseInput({ kind: 'move', x: 0, y: 1 }), { lines: ['m 0 10000'], weight: 1 });
  assert.deepEqual(parseInput({ kind: 'click' }), { lines: ['c l'], weight: 1 });
  assert.deepEqual(parseInput({ kind: 'click', button: 'right' }), { lines: ['c r'], weight: 1 });
  assert.deepEqual(parseInput({ kind: 'click', x: 0.1, y: 0.2 }), { lines: ['m 1000 2000', 'c l'], weight: 2 }, 'com ponto: move antes e conta 2 eventos');
  assert.deepEqual(parseInput({ kind: 'click', x: 1, y: 1, button: 'right' }), { lines: ['m 10000 10000', 'c r'], weight: 2 });
  assert.deepEqual(parseInput({ kind: 'scroll', dy: -240 }), { lines: ['w -240'], weight: 1 });
  assert.deepEqual(parseInput({ kind: 'scroll', dy: 120, x: 0.5, y: 0.5 }), { lines: ['m 5000 5000', 'w 120'], weight: 2 });
  assert.deepEqual(parseInput({ kind: 'text', text: 'olá' }), { lines: [`t ${Buffer.from('olá').toString('base64')}`], weight: 1 });
  for (const key of KEYS) assert.deepEqual(parseInput({ kind: 'key', key }), { lines: [`k ${key}`], weight: 1 }, key);
  assert.deepEqual(KEYS, ['enter', 'backspace', 'tab', 'esc', 'up', 'down', 'left', 'right', 'win', 'delete', 'home', 'end', 'pageup', 'pagedown', 'space', 'f5', 'f11', 'shift+tab', 'alt+tab', 'alt+f4', 'ctrl+a', 'ctrl+c', 'ctrl+v', 'ctrl+x', 'ctrl+z', 'ctrl+y', 'ctrl+f', 'ctrl+s', 'ctrl+w', 'ctrl+t', 'ctrl+l']);
  assert.deepEqual(parseInput({ kind: 'key', key: 'backspace', repeat: 7 }), { lines: ['k backspace 7'], weight: 7 });
  // campo a mais é ignorado e nunca repassado
  assert.deepEqual(parseInput({ kind: 'key', key: 'tab', extra: 'rm -rf', repeat: 1 }), { lines: ['k tab'], weight: 1 });

  const bad = [
    null, undefined, 'x', 7, [], {}, { kind: 'drag' }, { kind: 'MOVE', x: 0, y: 0 }, { kind: ['move'], x: 0, y: 0 },
    // coordenadas
    { kind: 'move' }, { kind: 'move', x: 0.5 }, { kind: 'move', y: 0.5 }, { kind: 'move', x: -0.01, y: 0 }, { kind: 'move', x: 0, y: 1.01 },
    { kind: 'move', x: '0.5', y: 0.5 }, { kind: 'move', x: NaN, y: 0 }, { kind: 'move', x: Infinity, y: 0 }, { kind: 'move', x: null, y: 0 }, { kind: 'move', x: [0.5], y: 0.5 },
    { kind: 'click', x: 0.5 }, { kind: 'click', x: 2, y: 0.5 }, { kind: 'click', button: 'middle' }, { kind: 'click', button: 'LEFT' }, { kind: 'click', button: 1 },
    // rolar
    { kind: 'scroll' }, { kind: 'scroll', dy: 0 }, { kind: 'scroll', dy: 1201 }, { kind: 'scroll', dy: -1201 }, { kind: 'scroll', dy: 1.5 }, { kind: 'scroll', dy: '10' }, { kind: 'scroll', dy: NaN },
    // teclas: só a lista fixa
    { kind: 'key' }, { kind: 'key', key: 'ctrl' }, { kind: 'key', key: 'Enter' }, { kind: 'key', key: 'f4' }, { kind: 'key', key: 'win+d' }, { kind: 'key', key: 'ctrl+alt+delete' }, { kind: 'key', key: 'ctrl+alt+del' }, { kind: 'key', key: 'win+l' }, { kind: 'key', key: 'ctrl+shift+a' }, { kind: 'key', key: 'alt+f5' }, { kind: 'key', key: 'Ctrl+C' }, { kind: 'key', key: 'ctrl+c', repeat: 2 }, { kind: 'key', key: 'alt+tab', repeat: 1 }, { kind: 'key', key: ['tab'] }, { kind: 'key', key: 'tab', x: 0.5, y: 0.5 },
    { kind: 'key', key: 'tab', repeat: 0 }, { kind: 'key', key: 'tab', repeat: 31 }, { kind: 'key', key: 'tab', repeat: 1.5 }, { kind: 'key', key: 'tab', repeat: '2' },
    // texto
    { kind: 'text' }, { kind: 'text', text: '' }, { kind: 'text', text: 5 }, { kind: 'text', text: 'a\nb' }, { kind: 'text', text: 'a\tb' }, { kind: 'text', text: 'a\r' }, { kind: 'text', text: '\u0000' },
    { kind: 'text', text: 'a\u001bb' }, { kind: 'text', text: 'a\u007fb' }, { kind: 'text', text: 'a\u0085b' }, { kind: 'text', text: 'a\u009fb' }, { kind: 'text', text: 'a\u2028b' }, { kind: 'text', text: 'a\u2029b' },
    { kind: 'text', text: 'a\ud800b' }, { kind: 'text', text: '\udc00' }, { kind: 'text', text: 'x'.repeat(501) }, { kind: 'text', text: '😀'.repeat(501) }, { kind: 'text', text: 'oi', x: 0.5, y: 0.5 },
  ];
  for (const b of bad) assert.equal(parseInput(b), null, JSON.stringify(b));
  // limites que passam
  assert.ok(parseInput({ kind: 'text', text: 'x'.repeat(500) }), '500 caracteres');
  assert.ok(parseInput({ kind: 'text', text: '😀'.repeat(500) }), '500 emojis (1000 unidades UTF-16)');
  assert.ok(parseInput({ kind: 'text', text: 'ação 日本語 😀 ünï ‍‍' }), 'acento, CJK, emoji e juntador de largura zero');
  assert.ok(parseInput({ kind: 'scroll', dy: 1200 }) && parseInput({ kind: 'scroll', dy: -1200 }));
  assert.ok(parseInput({ kind: 'key', key: 'tab', repeat: 30 }));
});

test('controle: começa desligado; control liga e desliga pelo host (screen.control 1 e 0); sem sessão = parada; valor ruim = 400', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    assert.deepEqual((await t.control(true)).json, { error: 'parada' }, 'sem sessão');
    assert.deepEqual((await t.input({ kind: 'key', key: 'tab' })).json, { error: 'parada' }, 'input sem sessão');
    const started = await t.start();
    assert.equal(started.json.control, false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(t.env.paths.dir, 'tela.ativa'), 'utf8')).controle, false);
    for (const bad of [undefined, {}, { on: 1 }, { on: 'true' }, { on: null }, [], 'on']) {
      const r = await raw(t.env, t.token, { method: 'POST', url: '/api/screen/control', body: bad });
      assert.equal(r.status, 400, JSON.stringify(bad));
      assert.ok(['valor', 'json'].includes(r.json.error), JSON.stringify(r.json)); // 'json' = corpo que nem é um objeto JSON
    }
    assert.deepEqual(t.hostCalls(), ['screen.start=0'], 'valor ruim nem chega ao host');
    // ligar
    const on = await t.control(true);
    assert.equal(on.status, 200);
    assert.deepEqual(on.json, { until: started.json.until, screens: 2, screen: 0, control: true });
    assert.equal(t.api.requests.at(-1).acao, 'screen.control');
    assert.equal(t.api.requests.at(-1).valor, 1);
    assert.equal(t.api.requests.at(-1).origem, 'celular');
    assert.equal(JSON.parse(fs.readFileSync(path.join(t.env.paths.dir, 'tela.ativa'), 'utf8')).controle, true, 'o host regravou o tela.ativa');
    // trocar de tela mantém o controle e o prazo
    const sw = await t.sw({ screen: 1 });
    assert.deepEqual(sw.json, { until: started.json.until, screens: 2, screen: 1, control: true });
    // desligar
    const off = await t.control(false);
    assert.deepEqual(off.json, { until: started.json.until, screens: 2, screen: 1, control: false });
    assert.equal(t.api.requests.at(-1).valor, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(t.env.paths.dir, 'tela.ativa'), 'utf8')).controle, false);
    // nova sessão ("Continuar vendo") volta só vendo, mesmo se a anterior controlava
    await t.control(true);
    const again = await t.start();
    assert.equal(again.json.control, false);
    assert.equal((await t.input({ kind: 'key', key: 'tab' })).status, 409);
  } finally {
    t.done();
  }
});

test('controle: o host recusa (ajuste desligado, Modo Jogo, sem resposta) e a ponte traduz; desligar nunca fica preso', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 }, host: { controlOff: true } });
  try {
    await t.start();
    const r = await t.control(true);
    assert.equal(r.status, 409);
    assert.deepEqual(r.json, { error: 'controle-desligado' });
    assert.equal((await t.input({ kind: 'key', key: 'tab' })).status, 409, 'continua sem controle');
    assert.deepEqual(t.inputs(), [], 'nada chegou ao capturador');
    t.state.controlOff = false;
    t.state.refuse = 'jogo';
    assert.deepEqual((await t.control(true)).json, { error: 'jogo' });
    t.state.refuse = 'inventado';
    assert.equal((await t.control(true)).status, 502, 'erro que a ponte não conhece = 502 host');
    t.state.refuse = null;
    t.state.silent = true;
    assert.equal((await t.control(true)).status, 504, 'host mudo');
    t.state.silent = false;
    assert.equal((await t.control(true)).status, 200);
    // se o host recusar o "desligar" a ponte para de repassar do mesmo jeito
    t.state.refuse = 'falhou';
    assert.equal((await t.control(false)).status, 409);
    t.state.refuse = null;
    assert.deepEqual((await t.input({ kind: 'key', key: 'tab' })).json, { error: 'controle-desligado' });
  } finally {
    t.done();
  }
});

test('input: cada tipo vira a linha certa no capturador (m, c, w, t, k), na ordem; só com o controle ligado', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    // desligado: nada vai ao capturador
    for (const body of [{ kind: 'move', x: 0.5, y: 0.5 }, { kind: 'click' }, { kind: 'scroll', dy: 120 }, { kind: 'text', text: 'oi' }, { kind: 'key', key: 'enter' }]) {
      const r = await t.input(body);
      assert.equal(r.status, 409, JSON.stringify(body));
      assert.deepEqual(r.json, { error: 'controle-desligado' });
    }
    assert.deepEqual(t.inputs(), []);
    await t.control(true);
    await t.frame(); // o capturador já está de pé
    const sequence = [
      [{ kind: 'move', x: 0.5, y: 0.25 }, 'm 5000 2500'],
      [{ kind: 'click', x: 0.1, y: 0.9 }, ['m 1000 9000', 'c l']],
      [{ kind: 'click', x: 0.2, y: 0.3, button: 'right' }, ['m 2000 3000', 'c r']],
      [{ kind: 'click' }, 'c l'],
      [{ kind: 'scroll', dy: -360 }, 'w -360'],
      [{ kind: 'scroll', dy: 120, x: 0.5, y: 0.5 }, ['m 5000 5000', 'w 120']],
      [{ kind: 'key', key: 'enter' }, 'k enter'],
      [{ kind: 'key', key: 'win' }, 'k win'],
      [{ kind: 'text', text: 'Olá, mundo! 😀' }, `t ${Buffer.from('Olá, mundo! 😀').toString('base64')}`],
    ];
    const expected = [];
    for (const [body, lines] of sequence) {
      const r = await t.input(body);
      assert.equal(r.status, 200, JSON.stringify(body));
      assert.deepEqual(r.json, { ok: true });
      expected.push(...[].concat(lines));
      await sleep(40); // fora do limite de 30 por segundo não importa: cabem todos (12 eventos)
    }
    assert.deepEqual(t.inputs(), expected);
    // o texto chegou inteiro e em UTF-8
    const typed = Buffer.from(t.inputs().at(-1).slice(2), 'base64').toString('utf8');
    assert.equal(typed, 'Olá, mundo! 😀');
  } finally {
    t.done();
  }
});

test('input: formato ruim = 400 valor sem chegar ao capturador; corpo grande = 413; texto de 500 caracteres passa', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    await t.control(true);
    for (const bad of [{ kind: 'drag' }, { kind: 'key', key: 'ctrl' }, { kind: 'text', text: 'a\nb' }, { kind: 'text', text: 'x'.repeat(501) }, { kind: 'move', x: 2, y: 0 }, { kind: 'scroll', dy: 5000 }, [], 'tab']) {
      const r = await t.input(bad);
      assert.equal(r.status, 400, JSON.stringify(bad).slice(0, 60));
      assert.deepEqual(r.json, { error: 'valor' });
    }
    assert.deepEqual(t.inputs(), []);
    assert.equal((await t.input({ kind: 'text', text: 'é'.repeat(500) })).status, 200, '500 caracteres de 2 bytes');
    assert.equal(t.inputs().length, 1);
    const huge = await raw(t.env, t.token, { method: 'POST', url: '/api/screen/input', body: { kind: 'text', text: 'x'.repeat(6000) } });
    assert.equal(huge.status, 413);
  } finally {
    t.done();
  }
});

test('input: no máximo 30 eventos por segundo (tecla repetida conta uma vez cada); recusar não grava; passa de novo depois de 1 s', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    await t.control(true);
    assert.equal((await t.input({ kind: 'key', key: 'backspace', repeat: 30 })).status, 200, '30 de uma vez cabem');
    const over = await t.input({ kind: 'key', key: 'tab' });
    assert.equal(over.status, 429);
    assert.deepEqual(over.json, { error: 'ritmo' });
    assert.equal((await t.input({ kind: 'click', x: 0.5, y: 0.5 })).status, 429, 'clique com ponto conta 2');
    assert.equal(t.inputs().length, 1, 'o que passou do limite nem chegou ao capturador');
    await sleep(1100);
    assert.equal((await t.input({ kind: 'key', key: 'tab' })).status, 200);
    assert.equal((await t.input({ kind: 'click', x: 0.5, y: 0.5 })).status, 200);
    // 15 cliques com ponto (30 eventos) cabem; o 16º não
    await sleep(1100);
    for (let i = 0; i < 15; i++) assert.equal((await t.input({ kind: 'click', x: 0.5, y: 0.5 })).status, 200, `clique ${i + 1}`);
    assert.equal((await t.input({ kind: 'click', x: 0.5, y: 0.5 })).status, 429);
  } finally {
    t.done();
  }
});

test('input: o capturador recusa e a ponte traduz (controle, anti-cheat, pausa por input local, limite, tela segura, pedido)', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    await t.control(true);
    await t.frame();
    const key = { kind: 'key', key: 'tab' };
    t.ctlMode('pausado');
    const paused = await t.input(key);
    assert.equal(paused.status, 409);
    assert.deepEqual(paused.json, { error: 'pausado', ms: 2400 });
    t.ctlMode('travado');
    assert.deepEqual((await t.input(key)).json, { error: 'bloqueada' });
    t.ctlMode('nega-anticheat');
    assert.deepEqual((await t.input(key)).json, { error: 'jogo' });
    t.ctlMode('limite');
    assert.deepEqual((await t.input(key)).json, { error: 'ritmo' });
    t.ctlMode('nega-pedido');
    assert.deepEqual((await t.input(key)).json, { error: 'valor' });
    t.ctlMode('nega-falhou');
    assert.deepEqual((await t.input(key)).json, { error: 'captura' });
    // o capturador diz que o controle acabou (tela.ativa sem controle): a ponte para de repassar
    t.ctlMode('nega-controle');
    assert.deepEqual((await t.input(key)).json, { error: 'controle-desligado' });
    const before = t.inputs().length;
    t.ctlMode('ok');
    assert.deepEqual((await t.input(key)).json, { error: 'controle-desligado' });
    assert.equal(t.inputs().length, before, 'depois do NEGA controle a ponte nem manda mais');
    assert.equal((await t.control(true)).status, 200, 'ligar de novo pelo host volta a valer');
    assert.equal((await t.input(key)).status, 200);
    // não cortou a visão
    assert.equal((await t.frame()).status, 200);
  } finally {
    t.done();
  }
});

test('input: capturador que sai por conta própria (Esc no PC) encerra a sessão e avisa o host quando o tela.ativa ainda existe', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    await t.control(true);
    await t.frame();
    t.ctlMode('parar'); // o falso responde STOP e sai com o tela.ativa ainda lá (o host não cortou)
    const r = await t.input({ kind: 'key', key: 'tab' });
    assert.equal(r.status, 409);
    assert.deepEqual(r.json, { error: 'parada' });
    assert.ok(await waitFor(() => t.hostCalls().includes('screen.stop')), 'a ponte mandou o host parar também');
    assert.equal((await t.frame()).json.error, 'parada');
    assert.match(t.logText(), /tela: encerrada \(capturador parou\)/);
  } finally {
    t.done();
  }
});

test('input: Esc físico apaga o tela.ativa antes do STOP — a ponte só encerra (o host já cortou), sem pedir de novo', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    await t.control(true);
    await t.frame();
    t.ctlMode('parar');
    fs.rmSync(path.join(t.env.paths.dir, 'tela.ativa'), { force: true });
    const calls = t.hostCalls().length;
    const r = await t.input({ kind: 'key', key: 'tab' });
    assert.equal(r.status, 409);
    assert.deepEqual(r.json, { error: 'parada' });
    await sleep(150);
    assert.equal(t.hostCalls().length, calls, 'sem arquivo, o host já sabe: nada a pedir');
  } finally {
    t.done();
  }
});

test('input: sessão cortada no PC (tela.ativa apagado), prazo vencido e Modo Jogo = parada; capturador mudo = 502 e é morto', async () => {
  const t = await setup({ screenOptions: { floorMs: 0, inputTimeoutMs: 400 } });
  try {
    await t.start();
    await t.control(true);
    await t.frame();
    // capturador mudo
    t.ctlMode('mudo');
    const [first] = t.pids();
    const mute = await t.input({ kind: 'key', key: 'tab' });
    assert.equal(mute.status, 502);
    assert.deepEqual(mute.json, { error: 'captura' });
    assert.ok(await waitFor(() => !isUp(first.pid)), 'o capturador mudo foi morto');
    t.ctlMode('ok');
    // tela.ativa apagado (Parar no notch, jogo, anti-cheat...)
    fs.rmSync(path.join(t.env.paths.dir, 'tela.ativa'), { force: true });
    assert.deepEqual((await t.input({ kind: 'key', key: 'tab' })).json, { error: 'parada' });
    assert.deepEqual((await t.input({ kind: 'key', key: 'tab' })).json, { error: 'parada' }, 'e a sessão acabou');
  } finally {
    t.done();
  }
});

test('input: Modo Jogo (modo-jogo.ativo) corta a sessão na próxima chamada, sem mandar nada ao capturador', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    await t.control(true);
    await t.frame();
    fs.writeFileSync(path.join(t.env.base, 'modo-jogo.ativo'), '');
    const before = t.inputs().length;
    const r = await t.input({ kind: 'key', key: 'tab' });
    assert.equal(r.status, 409);
    assert.deepEqual(r.json, { error: 'parada' });
    assert.equal(t.inputs().length, before);
  } finally {
    t.done();
  }
});

test('input: quadro e controle ao mesmo tempo não se misturam (respostas em filas separadas)', async () => {
  const t = await setup({ screenOptions: { floorMs: 0, spawnCapturer: spawnSlowFake } });
  try {
    await t.start();
    await t.control(true);
    // o quadro leva 150 ms no capturador; o controle chega no meio e espera a vez dele
    const frame = t.frame();
    await sleep(30);
    const key = t.input({ kind: 'key', key: 'tab' });
    const click = t.input({ kind: 'click', x: 0.5, y: 0.5 });
    const [f, k, c] = await Promise.all([frame, key, click]);
    assert.equal(f.status, 200);
    assert.ok(JPEG_OK(f.buf), 'o quadro é um JPEG inteiro, não uma resposta de controle');
    assert.equal(k.status, 200);
    assert.deepEqual(k.json, { ok: true });
    assert.equal(c.status, 200);
    assert.deepEqual(t.inputs(), ['k tab', 'm 5000 5000', 'c l']);
  } finally {
    t.done();
  }
});

test('texto digitado nunca vai ao log da ponte nem ao disco; o log do controle só tem o motivo da recusa (uma vez a cada 10 s)', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    const secret = 'senha-super-secreta-ÇÃO-😀-4711';
    await t.start();
    await t.control(true);
    await t.frame();
    assert.equal((await t.input({ kind: 'text', text: secret })).status, 200);
    assert.equal((await t.input({ kind: 'key', key: 'enter' })).status, 200);
    // recusas em enxurrada: uma linha por motivo
    t.ctlMode('pausado');
    for (let i = 0; i < 5; i++) await t.input({ kind: 'key', key: 'tab' });
    t.ctlMode('ok');
    assert.equal((await t.input({ kind: 'text', text: 'a\nb' })).status, 400);
    const log = t.logText();
    assert.ok(!log.includes(secret), 'texto puro no log');
    assert.ok(!log.includes(Buffer.from(secret).toString('base64')), 'texto em base64 no log');
    assert.ok(!/senha-super|4711/.test(log), 'pedaço do texto no log');
    assert.equal((log.match(/controle recusado \(pausado\)/g) || []).length, 1, 'uma linha só para a enxurrada de "pausado"');
    assert.match(log, /controle recusado \(valor\)/);
    assert.ok(!/tela do celular: input ok/.test(log), 'sucesso não entra no log (são até 30 por segundo)');
    assert.ok(!log.includes(t.token), 'sem token');
    // nem a ponte grava o texto em arquivo nenhum da pasta de dados (o capturador FALSO registra a linha, mas isso é do teste)
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    const holders = walk(t.env.base).filter((f) => !f.endsWith('falso-pedidos.log') && fs.readFileSync(f).toString('latin1').includes(Buffer.from(secret).toString('base64')));
    assert.deepEqual(holders, [], 'nenhum arquivo da ponte tem o texto');
  } finally {
    t.done();
  }
});

test('texto, teclas e coordenadas só passam pelo screen.js: sem gravar arquivo e sem console.log com o corpo', () => {
  const body = SERVER_TEXT.slice(SERVER_TEXT.indexOf('function parseInput'));
  assert.ok(!/console\.|writeFile|appendFile|createWriteStream/.test(body), 'screen.js não escreve em lugar nenhum');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const from = server.indexOf("if (part === 'input')");
  const route = server.slice(from, server.indexOf("return send(res, 404, { error: 'nao-achado' })", from));
  assert.ok(route.includes('screen.input(device, parsed.data)'));
  assert.ok(!/log\([^)]*parsed/.test(route) && !/log\([^)]*data/.test(route), 'a rota nunca põe o corpo no log');
});

// ---------- Controle em lote e teclas novas (CX5) ----------

test('parseInput em lote: linhas em ordem, groups por comando, peso somado, 1 a 32 comandos, sem lote dentro de lote', () => {
  const batch = parseInput({
    events: [
      { kind: 'move', x: 0.5, y: 0.5 },
      { kind: 'click', x: 0.1, y: 0.2, button: 'right' },
      { kind: 'key', key: 'ctrl+c' },
      { kind: 'key', key: 'backspace', repeat: 3 },
      { kind: 'scroll', dy: -120 },
    ],
  });
  assert.deepEqual(batch, { lines: ['m 5000 5000', 'm 1000 2000', 'c r', 'k ctrl+c', 'k backspace 3', 'w -120'], weight: 8, groups: [1, 2, 1, 1, 1] });
  assert.deepEqual(parseInput({ events: [{ kind: 'key', key: 'alt+tab' }] }), { lines: ['k alt+tab'], weight: 1, groups: [1] });
  // um comando sozinho continua com o formato de antes (sem groups)
  assert.deepEqual(parseInput({ kind: 'key', key: 'ctrl+v' }), { lines: ['k ctrl+v'], weight: 1 });
  assert.ok(parseInput({ events: Array.from({ length: 30 }, () => ({ kind: 'click' })) }), '30 comandos de peso 1 cabem (peso 30)');
  assert.equal(parseInput({ events: Array.from({ length: 31 }, () => ({ kind: 'click' })) }), null, '31 de peso 1 passam do peso 30: nunca caberiam nos 30 por segundo');
  assert.equal(parseInput({ events: Array.from({ length: 32 }, () => ({ kind: 'click' })) }), null);
  const move = { kind: 'move', x: 0, y: 0 };
  const bad = [
    { events: [] }, { events: 'x' }, { events: {} }, { events: null }, { events: [null] }, { events: [[]] }, { events: ['move'] }, { events: [{}] },
    { events: Array.from({ length: 33 }, () => move) },
    { events: [move, { kind: 'drag' }] }, { events: [move, { kind: 'key', key: 'win+d' }] }, { events: [move, { kind: 'key', key: 'ctrl+c', repeat: 2 }] },
    { events: [{ events: [move] }] }, { events: [move], kind: 'move' }, { events: [move], kind: 'click' },
    // peso: passa de 30 nunca caberia no ritmo
    { events: [{ kind: 'key', key: 'tab', repeat: 30 }, move] }, { events: [{ kind: 'key', key: 'tab', repeat: 16 }, { kind: 'key', key: 'tab', repeat: 15 }] },
  ];
  for (const b of bad) assert.equal(parseInput(b), null, JSON.stringify(b).slice(0, 80));
  assert.ok(parseInput({ events: [{ kind: 'key', key: 'tab', repeat: 30 }] }), 'peso 30 exato passa');
  assert.ok(parseInput({ events: [{ kind: 'key', key: 'tab', repeat: 15 }, { kind: 'key', key: 'tab', repeat: 15 }] }), 'peso 30 em dois comandos passa');
});

test('as listas de teclas são iguais: screen.js (KEYS), tela.cs (TryKey e TryCombo) e a interface (SPECIAL_KEYS)', () => {
  const cs = fs.readFileSync(path.join(__dirname, '..', 'tela.cs'), 'utf8');
  const csKeys = (from, to) => {
    const i = cs.indexOf(from);
    const block = cs.slice(i, cs.indexOf(to, i));
    return [...block.matchAll(/case "([a-z0-9+]+)":/g)].map((m) => m[1]);
  };
  const csSimple = csKeys('static bool TryKey(', 'static bool TryCombo(');
  const csCombo = csKeys('static bool TryCombo(', 'static void ReleaseModifier(');
  const sorted = (list) => [...list].sort();
  assert.deepEqual(sorted(csSimple), sorted(SIMPLE_KEYS), 'tela.cs TryKey');
  assert.deepEqual(sorted(csCombo), sorted(COMBO_KEYS), 'tela.cs TryCombo');
  assert.deepEqual([...SIMPLE_KEYS, ...COMBO_KEYS], KEYS);
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'ui', 'src', 'phone', 'screen-logic.ts'), 'utf8');
  const decl = ui.slice(ui.indexOf('export const SPECIAL_KEYS'), ui.indexOf('as const', ui.indexOf('export const SPECIAL_KEYS')));
  assert.deepEqual(sorted([...decl.matchAll(/'([a-z0-9+]+)'/g)].map((m) => m[1])), sorted(KEYS), 'screen-logic.ts SPECIAL_KEYS');
  // sem Win+qualquer coisa, sem Ctrl+Alt+Del, e a combinação não repete
  for (const k of COMBO_KEYS) assert.ok(/^(ctrl|alt|shift)\+[a-z0-9]+$/.test(k) && !/win|del/.test(k), k);
  assert.match(cs, /p\.Length != 2 \|\| !TryCombo/, 'combinação não aceita repetição no capturador');
  // o modificador sai solto: um SendInput só com os quatro eventos e soltura no erro e na saída
  assert.match(cs, /ReleaseModifier\(mod\)/);
  assert.match(cs, /finally \{ if \(pendingMod != 0\)/);
});

test('input em lote: todos os comandos em ordem no capturador, 200 { ok, done }; os de antes seguem sem done', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    await t.control(true);
    await t.frame();
    const r = await t.input({ events: [{ kind: 'move', x: 0.25, y: 0.5 }, { kind: 'click', x: 0.5, y: 0.5 }, { kind: 'key', key: 'ctrl+c' }, { kind: 'scroll', dy: -120 }] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true, done: 4 });
    assert.deepEqual(t.inputs(), ['m 2500 5000', 'm 5000 5000', 'c l', 'k ctrl+c', 'w -120']);
    await sleep(1100);
    assert.deepEqual((await t.input({ kind: 'key', key: 'alt+tab' })).json, { ok: true }, 'comando sozinho: sem done');
    assert.equal(t.inputs().at(-1), 'k alt+tab');
  } finally {
    t.done();
  }
});

test('input em lote: para no primeiro que não for OKAY, o erro leva done e o resto nem chega ao capturador', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    await t.start();
    await t.control(true);
    await t.frame();
    const events = [{ kind: 'move', x: 0.1, y: 0.1 }, { kind: 'click', x: 0.2, y: 0.2 }, { kind: 'key', key: 'tab' }, { kind: 'key', key: 'enter' }];
    t.ctlMode('apos-2-pausado'); // linhas: m (1º comando), m (2º, sua 1ª linha) = OKAY; c = PAUS
    const before = t.inputs().length;
    const r = await t.input({ events });
    assert.equal(r.status, 409);
    assert.deepEqual(r.json, { error: 'pausado', ms: 2400, done: 1 }, 'o clique só fez o move: 1 comando completo');
    assert.deepEqual(t.inputs().slice(before), ['m 1000 1000', 'm 2000 2000', 'c l'], 'a tecla e o Enter não foram mandados');
    await sleep(1100);
    t.ctlMode('apos-0-nega-anticheat');
    assert.deepEqual((await t.input({ events: [{ kind: 'key', key: 'ctrl+v' }, { kind: 'key', key: 'tab' }] })).json, { error: 'jogo', done: 0 });
    await sleep(1100);
    t.ctlMode('apos-1-travado');
    assert.deepEqual((await t.input({ events: [{ kind: 'key', key: 'tab' }, { kind: 'key', key: 'alt+tab' }] })).json, { error: 'bloqueada', done: 1 });
    t.ctlMode('ok');
  } finally {
    t.done();
  }
});

test('input em lote: o peso soma nos 30 por segundo, a recusa antes de começar diz done 0 e não grava; corpo acima de 4 KB = 413', async () => {
  const t = await setup({ screenOptions: { floorMs: 0 } });
  try {
    assert.deepEqual((await t.input({ events: [{ kind: 'key', key: 'tab' }] })).json, { error: 'parada', done: 0 }, 'sem sessão');
    await t.start();
    assert.deepEqual((await t.input({ events: [{ kind: 'key', key: 'tab' }] })).json, { error: 'controle-desligado', done: 0 });
    await t.control(true);
    await t.frame();
    const clicks = (n) => ({ events: Array.from({ length: n }, () => ({ kind: 'click' })) });
    assert.equal((await t.input(clicks(20))).status, 200);
    const over = await t.input(clicks(11));
    assert.equal(over.status, 429);
    assert.deepEqual(over.json, { error: 'ritmo', done: 0 });
    assert.equal(t.inputs().length, 20, 'o lote recusado nem chegou ao capturador');
    assert.equal((await t.input(clicks(10))).status, 200, 'a recusa não gravou: os 10 restantes cabem');
    assert.equal((await t.input({ kind: 'key', key: 'tab' })).status, 429, 'agora a janela está cheia (30)');
    // formato ruim continua 400 sem done
    assert.deepEqual((await t.input({ events: [] })).json, { error: 'valor' });
    assert.deepEqual((await t.input({ events: Array.from({ length: 33 }, () => ({ kind: 'click' })) })).json, { error: 'valor' });
    await sleep(1100);
    const huge = await raw(t.env, t.token, { method: 'POST', url: '/api/screen/input', body: { events: Array.from({ length: 32 }, () => ({ kind: 'text', text: 'x'.repeat(200) })) } });
    assert.equal(huge.status, 413, 'corpo de lote acima de 4 KB');
  } finally {
    t.done();
  }
});
