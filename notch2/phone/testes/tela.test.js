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
const { CSP_BASE } = require('../cors');

const FAKE = path.join(__dirname, 'fixtures', 'capturador-falso.js');
const SERVER_TEXT = fs.readFileSync(path.join(__dirname, '..', 'screen.js'), 'utf8');

/** Capturador falso no lugar do powershell.exe */
const spawnFake = ({ session, dataDir }) => spawn(process.execPath, [FAKE, '-Sessao', session, '-Dados', dataDir], { stdio: ['pipe', 'pipe', 'ignore'] });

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
    fs.writeFileSync(file, JSON.stringify({ v: 1, sessao: session, tela: screen, inicio: new Date().toISOString(), ate: new Date(until).toISOString() }));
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
      write(state.session, req.valor, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: req.valor } };
    }
    if (req.acao === 'screen.switch') {
      if (!state.session) return { ok: false, erro: 'falhou' };
      state.screen = req.valor;
      write(state.session, req.valor, state.until);
      return { ok: true, resultado: { sessao: state.session, ate: new Date(state.until).toISOString(), telas: state.screens, tela: req.valor } };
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
    stop: () => raw(env, dev.token, { method: 'POST', url: '/api/screen/stop', body: {} }),
    frame: () => raw(env, dev.token, { url: '/api/screen/frame' }),
    mode: (m) => fs.writeFileSync(path.join(env.base, 'falso-modo.txt'), m),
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
    for (const [method, url] of [['POST', '/api/screen/start'], ['POST', '/api/screen/switch'], ['POST', '/api/screen/stop'], ['GET', '/api/screen/frame']]) {
      const noBearer = await raw(t.env, null, { method, url, body: method === 'POST' ? {} : undefined });
      assert.equal(noBearer.status, 401, `${method} ${url} sem Bearer`);
      const noOwner = await raw(t.env, null, { method, url, headers: { Authorization: `Bearer ${t.token}`, 'Tailscale-User-Login': 'outro@example.com' } });
      assert.equal(noOwner.status, 403, `${method} ${url} sem dono`);
    }
    assert.equal((await raw(t.env, t.token, { method: 'POST', url: '/api/screen/frame', body: {} })).status, 405);
    assert.equal((await raw(t.env, t.token, { method: 'GET', url: '/api/screen/start' })).status, 405);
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
    assert.deepEqual(Object.keys(r.json).sort(), ['screen', 'screens', 'until']);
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
    for (const [method, url, body] of [['POST', '/api/screen/start', {}], ['POST', '/api/screen/switch', { screen: 1 }], ['POST', '/api/screen/stop', {}], ['GET', '/api/screen/frame']]) {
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
    assert.deepEqual(r.json, { until: first.json.until, screens: 2, screen: 1 });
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

test('estado do PC ganha screen { enabled, count } (ajuste verTela e quantas telas), conferido campo a campo', () => {
  const base = { cpu: 1, ram: 2, volume: 3 };
  assert.deepEqual(normalizePcState({ ...base, verTela: true, telas: 2 }).screen, { enabled: true, count: 2 });
  assert.deepEqual(normalizePcState(base).screen, { enabled: false, count: 1 }, 'host antigo: desligado e 1 tela');
  assert.deepEqual(normalizePcState({ ...base, verTela: 'sim', telas: 99 }).screen, { enabled: false, count: 1 });
  assert.deepEqual(normalizePcState({ ...base, verTela: true, telas: 1.5 }).screen, { enabled: true, count: 1 });
  assert.deepEqual(normalizePcState({ ...base, verTela: true, telas: 4 }).screen, { enabled: true, count: 4 });
});

test('a ponte abre o capturador de verdade como o plano manda (powershell 5.1, janela escondida, stderr descartado, pai = a ponte) e nada vai ao disco', () => {
  assert.match(SERVER_TEXT, /WindowsPowerShell[\s\S]{0,40}v1\.0[\s\S]{0,20}powershell\.exe/);
  assert.match(SERVER_TEXT, /'-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File'/);
  assert.match(SERVER_TEXT, /windowsHide: true/);
  assert.match(SERVER_TEXT, /stdio: \['pipe', 'pipe', 'ignore'\]/);
  assert.match(SERVER_TEXT, /'-Pai', String\(process\.pid\)/);
  assert.ok(!/writeFile|createWriteStream|appendFile|\.jpg|\.png|\.bmp/.test(SERVER_TEXT), 'screen.js não grava arquivo nem fala de imagem em disco');
});
